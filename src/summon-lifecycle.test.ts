import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { apply, mapPool } from './index.js'
import { clearSubagentRegistryForTest } from './subagent-registry.js'

type RunResult = { output: Array<{ type: 'text'; text: string }>; stopReason: string }
type Run = { result: Promise<RunResult>; dispose(): Promise<void> }
type RegisteredTool = { name: string; execute(args: unknown, exec: unknown): Promise<unknown> }
const completed: RunResult = { output: [{ type: 'text', text: 'analysis' }], stopReason: 'completed' }

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

describe('summon lifecycle cancellation', () => {
  let root: string
  beforeEach(async () => {
    clearSubagentRegistryForTest()
    root = await mkdtemp(join(tmpdir(), 'agency-lifecycle-'))
    vi.stubEnv('DSH_HOME', root)
    await mkdir(join(root, 'engineering'))
    await writeFile(join(root, 'engineering', 'reviewer.md'), `---
name: Reviewer
description: Reviews evidence
---
Review the evidence.`)
  })
  afterEach(async () => { clearSubagentRegistryForTest(); vi.restoreAllMocks(); vi.unstubAllEnvs(); await rm(root, { recursive: true, force: true }) })

  function toolsFor(startActivation: () => Promise<Run>, extras: Record<string, unknown> = {}) {
    const tools = new Map<string, RegisteredTool>()
    const ctx = {
      tools: { register: (tool: RegisteredTool) => tools.set(tool.name, tool) },
      subagents: { getProvider: () => ({ capabilities: { depthLimit: true } }), startActivation },
      systemPrompt: { section: () => undefined },
      on: () => () => undefined,
      settings: { describe: () => [{ ns: 'agency-agents', revision: 0 }], get: (ns: string) => ns === 'agency-agents' ? { enabled: ['reviewer'] } : undefined },
      inject: (_deps: unknown, callback: (ctx: unknown) => void) => callback({ settings: { register: () => ({ get: () => ({ enabled: ['reviewer'] }), watch: () => () => {} }) }, effect: () => () => {} }),
      reflect: { provide: () => undefined },
      ...extras,
    } as unknown as Context
    apply(ctx, { root, provider: 'spawn', divisions: ['engineering'], enabled: { get: () => ['reviewer'] } } as Parameters<typeof apply>[1])
    return tools
  }

  it.each(['resolve', 'reject'] as const)('preserves parent cancellation during %s cleanup and disposes once', async (cleanup) => {
    const entered = deferred<void>()
    const finish = deferred<void>()
    const dispose = vi.fn(() => { entered.resolve(); return finish.promise })
    const tools = toolsFor(async () => ({ result: Promise.resolve(completed), dispose }))
    const controller = new AbortController()
    const reason = new Error('parent cancelled during cleanup')
    const execution = tools.get('summon_expert')!.execute({ expert: 'reviewer', task: 'Review evidence' }, { agent: {}, signal: controller.signal })
    const outcome = execution.then(value => ({ value }), error => ({ error }))
    await entered.promise
    controller.abort(reason)
    if (cleanup === 'reject') finish.reject(new Error('cleanup failed'))
    else finish.resolve()
    expect((await outcome as { error?: unknown }).error).toBe(reason)
    expect(dispose).toHaveBeenCalledTimes(1)
  })

  it.each([false, true])('keeps the original run error when cleanup also fails (signal=%s)', async (withSignal) => {
    const failed = deferred<RunResult>()
    const runError = new Error('original run failure')
    const cleanupError = new Error('secondary cleanup failure')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const dispose = vi.fn(async () => { throw cleanupError })
    const waiting = deferred<void>()
    const tools = toolsFor(async () => ({ get result() { waiting.resolve(); return failed.promise }, dispose }))
    const execution = tools.get('summon_expert')!.execute({ expert: 'reviewer', task: 'Review evidence' }, { agent: {}, ...(withSignal ? { signal: new AbortController().signal } : {}) })
    const outcome = execution.then(value => ({ value }), error => ({ error }))
    await waiting.promise
    failed.reject(runError)
    expect((await outcome as { error?: unknown }).error).toBe(runError)
    expect(dispose).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls.some(call => call.includes(cleanupError))).toBe(true)
  })

  it('preserves a settled run failure when cancellation arrives during cleanup', async () => {
    const entered = deferred<void>()
    const finish = deferred<void>()
    const failure = new Error('run failed before cancellation')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const tools = toolsFor(async () => ({ result: Promise.reject(failure), dispose: () => { entered.resolve(); return finish.promise } }))
    const controller = new AbortController()
    const execution = tools.get('summon_expert')!.execute({ expert: 'reviewer', task: 'Review evidence' }, { agent: {}, signal: controller.signal })
    const outcome = execution.then(value => ({ value }), error => ({ error }))
    await entered.promise
    controller.abort(new Error('later cancellation'))
    finish.reject(new Error('later cleanup failure'))
    expect((await outcome as { error?: unknown }).error).toBe(failure)
    expect(warn).toHaveBeenCalledOnce()
  })

  it.each([false, true])('reports cleanup failure after a successful run (signal=%s)', async (withSignal) => {
    const cleanupError = new Error('cleanup failure after success')
    const dispose = vi.fn(async () => { throw cleanupError })
    const tools = toolsFor(async () => ({ result: Promise.resolve(completed), dispose }))
    await expect(tools.get('summon_expert')!.execute({ expert: 'reviewer', task: 'Review evidence' }, { agent: {}, ...(withSignal ? { signal: new AbortController().signal } : {}) })).rejects.toBe(cleanupError)
    expect(dispose).toHaveBeenCalledTimes(1)
  })

  it('rejects a cancelled batch after every active cleanup finishes and starts no queued experts', async () => {
    const controller = new AbortController()
    const reason = new Error('cancel batch')
    const started = deferred<void>()
    const cleanups = Array.from({ length: 4 }, () => deferred<void>())
    const disposed: number[] = []
    let starts = 0
    const tools = toolsFor(async () => {
      const index = starts++
      if (starts === 4) started.resolve()
      return { result: new Promise<RunResult>(() => {}), dispose: async () => { await cleanups[index]!.promise; disposed.push(index) } }
    })
    let settled = false
    const execution = tools.get('summon_experts')!.execute({ experts: Array.from({ length: 8 }, () => ({ expert: 'reviewer', task: 'Review evidence' })) }, { agent: {}, signal: controller.signal })
    const outcome = execution.then(value => { settled = true; return { value } }, error => { settled = true; return { error } })
    await started.promise
    controller.abort(reason)
    cleanups[0]!.resolve()
    await new Promise<void>(resolve => setImmediate(resolve))
    expect(settled).toBe(false)
    for (const gate of cleanups.slice(1)) gate.resolve()
    expect((await outcome as { error?: unknown }).error).toBe(reason)
    expect(starts).toBe(4)
    expect(disposed.sort()).toEqual([0, 1, 2, 3])
  })

  it('preserves cancellation without unhandled rejection when pre-aborted run.result getter throws', async () => {
    const controller = new AbortController()
    const reason = new Error('aborted before result access')
    const dispose = vi.fn(async () => undefined)
    const unhandled: unknown[] = []
    const onUnhandled = (error: unknown) => { unhandled.push(error) }
    process.on('unhandledRejection', onUnhandled)
    try {
      const tools = toolsFor(async () => {
        controller.abort(reason)
        return {
          get result(): Promise<RunResult> { throw new Error('sync result getter error') },
          dispose,
        }
      })
      await expect(
        tools.get('summon_expert')!.execute({ expert: 'reviewer', task: 'Review evidence' }, { agent: {}, signal: controller.signal }),
      ).rejects.toBe(reason)
      await new Promise<void>(resolve => setImmediate(resolve))
      expect(unhandled).toEqual([])
      expect(dispose).toHaveBeenCalledTimes(1)
    } finally {
      process.off('unhandledRejection', onUnhandled)
    }
  })

  it('falls back to an Error when a custom signal aborts with an undefined reason', async () => {
    const listeners = new Set<() => void>()
    const signal = {
      aborted: false,
      reason: undefined as unknown,
      addEventListener: (_type: string, listener: () => void) => { listeners.add(listener) },
      removeEventListener: (_type: string, listener: () => void) => { listeners.delete(listener) },
      throwIfAborted() {
        if (this.aborted) throw this.reason ?? new Error('Aborted')
      },
    }
    const dispose = vi.fn(async () => undefined)
    const waiting = deferred<void>()
    const tools = toolsFor(async () => ({
      get result() { waiting.resolve(); return new Promise<RunResult>(() => {}) },
      dispose,
    }))
    const execution = tools.get('summon_expert')!.execute({ expert: 'reviewer', task: 'Review evidence' }, { agent: {}, signal: signal as unknown as AbortSignal })
    const outcome = execution.then(value => ({ value }), error => ({ error }))
    await waiting.promise
    signal.aborted = true
    for (const listener of [...listeners]) listener()
    const error = (await outcome as { error?: unknown }).error
    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toBe('Aborted')
    expect(dispose).toHaveBeenCalledTimes(1)
  })

  it('does not call startActivation when already aborted before summon_expert starts', async () => {
    const controller = new AbortController()
    const reason = new Error('aborted before summon')
    controller.abort(reason)
    const startActivation = vi.fn(async () => ({ result: Promise.resolve(completed), dispose: async () => undefined }))
    const tools = toolsFor(startActivation)
    await expect(
      tools.get('summon_expert')!.execute({ expert: 'reviewer', task: 'Review evidence' }, { agent: {}, signal: controller.signal }),
    ).rejects.toBe(reason)
    expect(startActivation).not.toHaveBeenCalled()
  })

  it('does not call startActivation when aborted during preflight before launch', async () => {
    const controller = new AbortController()
    const reason = new Error('aborted during preflight')
    const startActivation = vi.fn(async () => ({ result: Promise.resolve(completed), dispose: async () => undefined }))
    const tools = toolsFor(startActivation, {
      get: (name: string) => name === 'subagentModelSelection'
        ? {
            defaultRoute: () => {
              controller.abort(reason)
              return undefined
            },
          }
        : undefined,
    })
    await expect(
      tools.get('summon_expert')!.execute({ expert: 'reviewer', task: 'Review evidence' }, { agent: {}, signal: controller.signal }),
    ).rejects.toBe(reason)
    expect(startActivation).not.toHaveBeenCalled()
  })
})

describe('mapPool cancellation', () => {
  const cancellablePool = mapPool

  it('starts no work for an already cancelled pool and keeps the exact reason', async () => {
    const controller = new AbortController()
    const reason = { code: 'already-cancelled' }
    controller.abort(reason)
    const mapper = vi.fn(async (item: number) => item)
    await expect(cancellablePool([1, 2], 2, mapper, controller.signal)).rejects.toBe(reason)
    expect(mapper).not.toHaveBeenCalled()
  })

  it('waits for all active work after cancellation and leaves queued items untouched', async () => {
    const controller = new AbortController()
    const reason = new Error('pool cancelled')
    const gates = [deferred<number>(), deferred<number>()]
    const started: number[] = []
    let settled = false
    const execution = cancellablePool([0, 1, 2, 3], 2, async (item) => { started.push(item); return await gates[item % 2]!.promise }, controller.signal)
    const outcome = execution.then(value => { settled = true; return { value } }, error => { settled = true; return { error } })
    controller.abort(reason)
    gates[0]!.reject(new Error('worker stopped'))
    await new Promise<void>(resolve => setImmediate(resolve))
    expect(settled).toBe(false)
    gates[1]!.resolve(1)
    expect((await outcome as { error?: unknown }).error).toBe(reason)
    expect(started).toEqual([0, 1])
  })
})

describe('mapPool worker failure', () => {
  it('drains other workers before reporting the first mapper failure', async () => {
    const first = deferred<number>()
    const second = deferred<number>()
    const failure = new Error('first worker failure')
    let settled = false
    const started: number[] = []
    const execution = mapPool([0, 1, 2], 2, async item => { started.push(item); return item === 0 ? await first.promise : item === 1 ? await second.promise : 2 })
    const outcome = execution.then(value => { settled = true; return { value } }, error => { settled = true; return { error } })
    first.reject(failure)
    await new Promise<void>(resolve => setImmediate(resolve))
    expect(settled).toBe(false)
    second.resolve(1)
    expect((await outcome as { error?: unknown }).error).toBe(failure)
    expect(started).toEqual([0, 1, 2])
  })
})
