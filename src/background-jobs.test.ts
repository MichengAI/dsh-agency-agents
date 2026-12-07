import { afterEach, describe, expect, it, vi } from 'vitest'
import * as fs from 'node:fs'
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { getEventListeners } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createBackgroundJobs } from './background-jobs.js'

vi.mock('node:fs', async importOriginal => {
  const actual = await importOriginal<typeof import('node:fs')>()
  return { ...actual, renameSync: vi.fn(actual.renameSync) }
})

const managers: ReturnType<typeof createBackgroundJobs>[] = []
const directories: string[] = []
const releases: (() => void)[] = []

function manager(options: Parameters<typeof createBackgroundJobs>[0] = {}) {
  const jobs = createBackgroundJobs(options)
  managers.push(jobs)
  return jobs
}

function deferred<T = unknown>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  releases.push(() => resolve(undefined as T))
  return { promise, resolve, reject }
}

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'agency-background-jobs-'))
  directories.push(dir)
  return { dir, file: join(dir, 'jobs.json') }
}

async function tick() { await new Promise<void>(resolve => setImmediate(resolve)) }

function input(work: (signal: AbortSignal, publish: (result: unknown) => void) => Promise<unknown>, fingerprint = 'one') {
  return { owner: 'session-a', fingerprint, work }
}

afterEach(async () => {
  releases.splice(0).forEach(release => release())
  await Promise.allSettled(managers.splice(0).map(jobs => jobs.shutdown()))
  for (const dir of directories.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('background jobs admission and isolation', () => {
  it.each([false, true])('review-regression: cancellation snapshot survives a throwing JSON hook with persistence=%s', async durable => {
    const options = durable ? { file: fixture().file } : {}
    const jobs = manager(options)
    const gate = deferred()
    let atCancellation: ReturnType<typeof jobs.get> | undefined
    const receipt = jobs.start(input(async (_signal, publish) => {
      try {
        publish({ toJSON() {
          atCancellation = jobs.cancel('session-a', receipt.jobId)
          throw new Error('JSON hook threw after cancellation')
        } })
      } catch { /* The worker may observe the publication error; terminal state must stay stable. */ }
      return gate.promise
    }))
    await tick()
    expect(atCancellation?.status).toBe('cancelled')
    expect(jobs.get('session-a', receipt.jobId)).toEqual(atCancellation)
    if ('file' in options) {
      const disk = JSON.parse(readFileSync(options.file!, 'utf8')).jobs.find((entry: any) => entry.id === receipt.jobId)
      expect(disk.durabilityError).toBeUndefined()
    }
  })

  it('returns a durable queued receipt synchronously and starts work only in a microtask', async () => {
    const { file } = fixture()
    const jobs = manager({ file })
    const gate = deferred<number>()
    let invoked = false
    let referencedId: string | undefined
    const receipt = jobs.start(input(async () => { invoked = true; referencedId = receipt.jobId; return gate.promise }))
    expect(receipt).toEqual({ jobId: expect.any(String), status: 'queued' })
    expect(invoked).toBe(false)
    expect(JSON.parse(readFileSync(file, 'utf8')).jobs[0]).toMatchObject({ id: receipt.jobId, status: 'queued', fingerprint: 'one' })
    expect(readFileSync(file, 'utf8')).not.toContain('referencedId')
    await tick()
    expect(referencedId).toBe(receipt.jobId)
    expect(jobs.get('session-a', receipt.jobId).status).toBe('running')
    gate.resolve(7)
    await tick()
    expect(jobs.get('session-a', receipt.jobId)).toMatchObject({ status: 'completed', result: 7, owner: 'session-a', createdAt: expect.any(Number), updatedAt: expect.any(Number) })
  })

  it('stores asynchronous rejection as failed without an unhandled rejection', async () => {
    const jobs = manager()
    const receipt = jobs.start(input(async () => { throw new Error('worker rejected') }))
    await tick()
    expect(jobs.get('session-a', receipt.jobId)).toMatchObject({ status: 'failed', error: 'worker rejected' })
  })

  it('contains a synchronous work throw', async () => {
    const jobs = manager()
    const receipt = jobs.start(input(() => { throw new Error('sync failure') }))
    await tick()
    expect(jobs.get('session-a', receipt.jobId)).toMatchObject({ status: 'failed', error: 'sync failure' })
  })

  it('deduplicates an owner and key with the same fingerprint before checking capacity', async () => {
    const jobs = manager({ maxActiveJobs: 1 })
    const gate = deferred()
    let calls = 0
    const first = jobs.start({ ...input(async () => { calls++; return gate.promise }), key: 'request' })
    const second = jobs.start({ ...input(async () => { calls++; return 2 }), key: 'request' })
    expect(second).toEqual(first)
    await tick()
    expect(calls).toBe(1)
    gate.resolve(1)
    await tick()
    expect(jobs.start({ ...input(async () => 3), key: 'request' })).toEqual({ jobId: first.jobId, status: 'completed' })
  })

  it('rejects a conflicting fingerprint for an existing owner and key', () => {
    const jobs = manager()
    jobs.start({ ...input(async () => 1), key: 'request' })
    expect(() => jobs.start({ ...input(async () => 2, 'different'), key: 'request' })).toThrow(/conflict/i)
  })

  it('uses the exact owner and key pair without separator collisions', async () => {
    const jobs = manager()
    const a = jobs.start({ ...input(async () => 1), owner: 'a:b', key: 'c' })
    const b = jobs.start({ ...input(async () => 2), owner: 'a', key: 'b:c' })
    const c = jobs.start({ ...input(async () => 3), owner: 'session-b', key: 'c' })
    expect(new Set([a.jobId, b.jobId, c.jobId]).size).toBe(3)
    expect(() => jobs.get('session-b', a.jobId)).toThrow('Job not found')
    expect(() => jobs.cancel('session-b', a.jobId)).toThrow('Job not found')
    expect(() => jobs.get('session-b', 'missing')).toThrow('Job not found')
    expect(() => jobs.cancel('session-b', 'missing')).toThrow('Job not found')
    await tick()
    expect(jobs.get('a:b', a.jobId).result).toBe(1)
  })

  it('runs the admitted callback even if the caller mutates its request after acceptance', async () => {
    const jobs = manager()
    const request = input(async () => 'admitted')
    const receipt = jobs.start(request)
    request.work = async () => 'replacement'
    await tick()
    expect(jobs.get('session-a', receipt.jobId)).toMatchObject({ status: 'completed', result: 'admitted' })
  })

  it('does not deduplicate requests without a key', () => {
    const jobs = manager()
    const a = jobs.start(input(async () => 1))
    const b = jobs.start(input(async () => 1))
    expect(a.jobId).not.toBe(b.jobId)
  })

  it.each(['', '   ', 'x'.repeat(257)])('rejects an invalid owner (%s)', owner => {
    const jobs = manager()
    expect(() => jobs.start({ ...input(async () => 1), owner })).toThrow(/owner/i)
  })

  it.each(['', ' '.repeat(2), 'x'.repeat(257)])('rejects an invalid key (%s)', key => {
    const jobs = manager()
    expect(() => jobs.start({ ...input(async () => 1), key })).toThrow(/key/i)
  })

  it.each(['', 'x'.repeat(4097)])('rejects an invalid fingerprint', fingerprint => {
    const jobs = manager()
    expect(() => jobs.start(input(async () => 1, fingerprint))).toThrow(/fingerprint/i)
  })

  it('enforces the default four active jobs across owners, including work cancelled but not settled', async () => {
    const jobs = manager()
    const gates = Array.from({ length: 4 }, () => deferred())
    const receipts = gates.map((gate, i) => jobs.start({ ...input(async () => gate.promise, String(i)), owner: String(i) }))
    await tick()
    expect(() => jobs.start(input(async () => 5))).toThrow(/active|capacity|limit/i)
    jobs.cancel('0', receipts[0]!.jobId)
    expect(() => jobs.start(input(async () => 5))).toThrow(/active|capacity|limit/i)
    gates[0]!.resolve(0)
    await tick()
    expect(jobs.start(input(async () => 5)).status).toBe('queued')
  })

  it.each([{ maxActiveJobs: 0 }, { maxActiveJobs: 1.5 }, { maxHistory: -1 }, { maxHistory: NaN }])('rejects invalid manager limits', options => {
    expect(() => createBackgroundJobs(options)).toThrow(/maxActiveJobs|maxHistory/i)
  })
})

describe('partial results and terminal states', () => {
  it('publishes a deep snapshot and durably exposes partial results while running', async () => {
    const { file } = fixture()
    const jobs = manager({ file })
    const gate = deferred()
    const partial = { experts: [{ answer: 'one' }] }
    let publish!: (value: unknown) => void
    const receipt = jobs.start(input(async (_signal, update) => { publish = update; return gate.promise }))
    await tick()
    publish(partial)
    partial.experts[0]!.answer = 'changed'
    const snapshot = jobs.get('session-a', receipt.jobId)
    expect(snapshot).toMatchObject({ status: 'running', result: { experts: [{ answer: 'one' }] } })
    ;(snapshot.result as typeof partial).experts[0]!.answer = 'outside mutation'
    expect(JSON.parse(readFileSync(file, 'utf8')).jobs[0].result).toEqual({ experts: [{ answer: 'one' }] })
    expect(jobs.get('session-a', receipt.jobId).result).toEqual({ experts: [{ answer: 'one' }] })
    gate.resolve(undefined)
    await tick()
    expect(jobs.get('session-a', receipt.jobId)).toMatchObject({ status: 'completed', result: { experts: [{ answer: 'one' }] } })
  })

  it('keeps published partial results when work fails', async () => {
    const jobs = manager()
    const receipt = jobs.start(input(async (_signal, publish) => { publish({ first: 'answer' }); throw new Error('second failed') }))
    await tick()
    expect(jobs.get('session-a', receipt.jobId)).toMatchObject({ status: 'failed', result: { first: 'answer' }, error: 'second failed' })
  })

  it('preserves a serializable partial result attached to a rejection', async () => {
    const jobs = manager()
    const receipt = jobs.start(input(async () => { throw Object.assign(new Error('partial failure'), { result: { first: 1 } }) }))
    await tick()
    expect(jobs.get('session-a', receipt.jobId)).toMatchObject({ status: 'failed', result: { first: 1 }, error: 'partial failure' })
  })

  it('cancels before the work microtask without invoking work', async () => {
    const jobs = manager()
    let calls = 0
    const receipt = jobs.start(input(async () => { calls++; return 1 }))
    const first = jobs.cancel('session-a', receipt.jobId)
    expect(first.status).toBe('cancelled')
    expect(jobs.cancel('session-a', receipt.jobId)).toEqual(first)
    await tick()
    expect(calls).toBe(0)
  })

  it('makes double cancellation idempotent and ignores late publish and success', async () => {
    const jobs = manager()
    const gate = deferred()
    let signal!: AbortSignal
    let publish!: (value: unknown) => void
    const receipt = jobs.start(input(async (abort, update) => { signal = abort; publish = update; publish({ first: 1 }); return gate.promise }))
    await tick()
    const cancelled = jobs.cancel('session-a', receipt.jobId)
    expect(signal.aborted).toBe(true)
    expect(cancelled).toMatchObject({ status: 'cancelled', result: { first: 1 } })
    expect(jobs.cancel('session-a', receipt.jobId)).toEqual(cancelled)
    publish({ late: 'ignored' })
    gate.resolve({ late: 'success' })
    await tick()
    expect(jobs.get('session-a', receipt.jobId)).toEqual(cancelled)
  })

  it('does not let late rejection overwrite cancellation', async () => {
    const jobs = manager()
    const gate = deferred()
    const receipt = jobs.start(input(async () => gate.promise))
    await tick()
    const cancelled = jobs.cancel('session-a', receipt.jobId)
    gate.reject(new Error('late rejected'))
    await tick()
    expect(jobs.get('session-a', receipt.jobId)).toEqual(cancelled)
  })

  it('preserves cancellation triggered while serializing a late final result', async () => {
    const jobs = manager()
    let cancelled: ReturnType<typeof jobs.cancel> | undefined
    const receipt = jobs.start(input(async () => ({ toJSON() { cancelled = jobs.cancel('session-a', receipt.jobId); return { late: true } } })))
    await tick()
    expect(cancelled?.status).toBe('cancelled')
    expect(jobs.get('session-a', receipt.jobId)).toEqual(cancelled)
  })

  it('preserves cancellation triggered while serializing a partial publication', async () => {
    const jobs = manager()
    let cancelled: ReturnType<typeof jobs.cancel> | undefined
    const receipt = jobs.start(input(async (_signal, publish) => {
      publish({ toJSON() { cancelled = jobs.cancel('session-a', receipt.jobId); return { late: true } } })
    }))
    await tick()
    expect(cancelled?.status).toBe('cancelled')
    expect(jobs.get('session-a', receipt.jobId)).toEqual(cancelled)
  })

  it('leaves completed jobs unchanged when cancelled', async () => {
    const jobs = manager()
    const receipt = jobs.start(input(async () => 42))
    await tick()
    const completed = jobs.get('session-a', receipt.jobId)
    expect(jobs.cancel('session-a', receipt.jobId)).toEqual(completed)
  })

  it.each([() => 1n, () => { const value: unknown[] = []; value.push(value); return value }, () => () => 1])('turns unserializable results into a visible failed job', async makeResult => {
    const jobs = manager()
    const receipt = jobs.start(input(async () => makeResult()))
    await tick()
    expect(jobs.get('session-a', receipt.jobId)).toMatchObject({ status: 'failed', error: expect.stringMatching(/serializ/i) })
  })
})

describe('persistence, recovery, and bounded history', () => {
  it('recovers running work as interrupted, with partial results and the idempotency key intact', async () => {
    const { file } = fixture()
    const jobs = manager({ file })
    const gate = deferred()
    const receipt = jobs.start({ ...input(async (_signal, publish) => { publish({ first: 1 }); return gate.promise }), key: 'request' })
    await tick()
    const restored = manager({ file })
    const interrupted = restored.get('session-a', receipt.jobId)
    expect(interrupted).toMatchObject({ status: 'interrupted', result: { first: 1 }, error: expect.stringMatching(/interrupt/i) })
    expect(JSON.parse(readFileSync(file, 'utf8')).jobs[0].status).toBe('interrupted')
    expect(restored.start({ ...input(async () => 'must not replay'), key: 'request' })).toEqual({ jobId: receipt.jobId, status: 'interrupted' })
    expect(restored.cancel('session-a', receipt.jobId)).toEqual(interrupted)
  })

  it('recovers queued work as interrupted without executing it', async () => {
    const { file } = fixture()
    const jobs = manager({ file })
    let calls = 0
    const receipt = jobs.start(input(async () => { calls++; return 1 }))
    const restored = manager({ file })
    expect(restored.get('session-a', receipt.jobId).status).toBe('interrupted')
    jobs.cancel('session-a', receipt.jobId)
    await tick()
    expect(calls).toBe(0)
  })

  it('restores a completed result without rerunning work', async () => {
    const { file } = fixture()
    const jobs = manager({ file })
    const receipt = jobs.start(input(async () => ({ answer: 42 })))
    await tick()
    expect(manager({ file }).get('session-a', receipt.jobId)).toMatchObject({ status: 'completed', result: { answer: 42 } })
  })

  it('does not start or retain an idempotency key when admission persistence fails', async () => {
    const { dir } = fixture()
    const parent = join(dir, 'missing')
    const file = join(parent, 'jobs.json')
    const jobs = manager({ file })
    let calls = 0
    const request = { ...input(async () => { calls++; return 1 }), key: 'retry' }
    expect(() => jobs.start(request)).toThrow(/persist/i)
    await tick()
    expect(calls).toBe(0)
    mkdirSync(parent)
    const accepted = jobs.start(request)
    await tick()
    expect(jobs.get('session-a', accepted.jobId).result).toBe(1)
    expect(calls).toBe(1)
  })

  it('exposes terminal persistence failure and cleans temporary files without unhandled rejection', async () => {
    const { dir, file } = fixture()
    const jobs = manager({ file })
    const gate = deferred()
    const receipt = jobs.start(input(async () => gate.promise))
    await tick()
    unlinkSync(file)
    mkdirSync(file)
    gate.resolve({ answer: 42 })
    await tick()
    expect(jobs.get('session-a', receipt.jobId)).toMatchObject({ status: 'failed', result: { answer: 42 }, durabilityError: expect.stringMatching(/persist/i) })
    expect(readdirSync(dir)).toEqual(['jobs.json'])
  })

  it('throws failed partial publication, keeps the previous result, and exposes durabilityError', async () => {
    const { file } = fixture()
    const jobs = manager({ file })
    const gate = deferred()
    let publish!: (value: unknown) => void
    const receipt = jobs.start(input(async (_signal, update) => { publish = update; publish({ first: 1 }); return gate.promise }))
    await tick()
    unlinkSync(file)
    mkdirSync(file)
    expect(() => publish({ second: 2 })).toThrow(/persist/i)
    expect(jobs.get('session-a', receipt.jobId)).toMatchObject({ status: 'running', result: { first: 1 }, durabilityError: expect.stringMatching(/persist/i) })
    gate.resolve(undefined)
    await tick()
    expect(jobs.get('session-a', receipt.jobId).status).toBe('failed')
  })

  it('reports cancellation persistence failure without losing partial result or allowing late success', async () => {
    const { file } = fixture()
    const jobs = manager({ file })
    const gate = deferred()
    const receipt = jobs.start(input(async (_signal, publish) => { publish({ first: 1 }); return gate.promise }))
    await tick()
    unlinkSync(file)
    mkdirSync(file)
    const cancelled = jobs.cancel('session-a', receipt.jobId)
    expect(cancelled).toMatchObject({ status: 'cancelled', result: { first: 1 }, durabilityError: expect.stringMatching(/persist/i) })
    gate.resolve('late')
    await tick()
    expect(jobs.get('session-a', receipt.jobId)).toEqual(cancelled)
  })

  it.each(['{broken', JSON.stringify({ version: 999, jobs: [] }), JSON.stringify({ version: 1, jobs: [{ owner: 'a' }] })])('fails closed on damaged state without overwriting it', content => {
    const { file } = fixture()
    writeFileSync(file, content)
    expect(() => createBackgroundJobs({ file })).toThrow(/state|read/i)
    expect(readFileSync(file, 'utf8')).toBe(content)
  })

  it.each([1, undefined].flatMap(maxHistory => (['completed', 'cancelled'] as const).map(status => ({ maxHistory, status }))))('review regression: pruning failure preserves durable $status at history=$maxHistory', async ({ maxHistory, status }) => {
      const { file } = fixture()
      const options = { file, ...(maxHistory === undefined ? {} : { maxHistory }) }
      const jobs = manager(options)
      for (let index = 0; index < (maxHistory ?? 32); index++) {
        jobs.start(input(async () => index, String(index)))
        await tick()
      }
      const gate = deferred()
      const receipt = jobs.start(input(async () => gate.promise, 'current'))
      await tick()
      const originalRename = (await vi.importActual<typeof import('node:fs')>('node:fs')).renameSync
      let persisted: any
      if (status === 'cancelled') persisted = jobs.cancel('session-a', receipt.jobId)
      const warning = vi.spyOn(console, 'error').mockImplementation(() => undefined)
      const rename = vi.spyOn(fs, 'renameSync').mockImplementation((from, to) => {
        if (status === 'completed' && persisted === undefined) {
          originalRename(from, to)
          const { fingerprint: _fingerprint, key: _key, ...snapshot } = JSON.parse(readFileSync(file, 'utf8')).jobs.find((entry: any) => entry.id === receipt.jobId)
          persisted = snapshot
        } else throw new Error('PRUNING_ONLY_WRITE_FAILED')
      })
      try {
        gate.resolve('late result')
        await tick()
        expect(persisted?.status).toBe(status)
        expect(jobs.get('session-a', receipt.jobId)).toEqual(persisted)
        expect(warning).toHaveBeenCalledWith(expect.stringMatching(/history maintenance/i), expect.objectContaining({ message: expect.stringContaining('PRUNING_ONLY_WRITE_FAILED') }))
      } finally { rename.mockRestore(); warning.mockRestore() }
      const restored = manager(options)
      expect(restored.get('session-a', receipt.jobId)).toEqual(persisted)
  })

  it('prunes only old terminal history and preserves active work', async () => {
    const jobs = manager({ maxHistory: 2, maxActiveJobs: 2 })
    const gate = deferred()
    const active = jobs.start(input(async () => gate.promise, 'active'))
    const completed: string[] = []
    for (let i = 0; i < 4; i++) {
      completed.push(jobs.start(input(async () => i, String(i))).jobId)
      await tick()
    }
    expect(jobs.get('session-a', active.jobId).status).toBe('running')
    expect(() => jobs.get('session-a', completed[0]!)).toThrow('Job not found')
    expect(() => jobs.get('session-a', completed[1]!)).toThrow('Job not found')
    expect(jobs.get('session-a', completed[2]!).result).toBe(2)
    expect(jobs.get('session-a', completed[3]!).result).toBe(3)
  })

  it('keeps exactly the latest 32 terminal jobs by default', async () => {
    const jobs = manager()
    const ids: string[] = []
    for (let i = 0; i < 34; i++) { ids.push(jobs.start(input(async () => i)).jobId); await tick() }
    expect(() => jobs.get('session-a', ids[1]!)).toThrow('Job not found')
    expect(jobs.get('session-a', ids[2]!).result).toBe(2)
    expect(jobs.get('session-a', ids[33]!).result).toBe(33)
  })
})

describe('owner activity admission', () => {
  it('reports queued and running work only for its exact owner', async () => {
    const jobs = manager()
    const a = deferred()
    const b = deferred()
    expect(jobs.hasActiveOwner('session-a')).toBe(false)
    const first = jobs.start(input(async () => a.promise))
    expect(first.status).toBe('queued')
    expect(jobs.hasActiveOwner('session-a')).toBe(true)
    expect(jobs.hasActiveOwner('session-b')).toBe(false)
    expect(jobs.hasActiveOwner(' session-a ')).toBe(false)
    const second = jobs.start({ ...input(async () => b.promise), owner: 'session-b' })
    await tick()
    expect(jobs.get('session-a', first.jobId).status).toBe('running')
    expect(jobs.get('session-b', second.jobId).status).toBe('running')
    expect(jobs.hasActiveOwner('session-a')).toBe(true)
    expect(jobs.hasActiveOwner('session-b')).toBe(true)
    a.resolve('a finished')
    await tick()
    expect(jobs.hasActiveOwner('session-a')).toBe(false)
    expect(jobs.hasActiveOwner('session-b')).toBe(true)
    b.resolve('b finished')
    await tick()
    expect(jobs.hasActiveOwner('session-b')).toBe(false)
  })

  it('keeps an owner active until every admitted job has settled', async () => {
    const jobs = manager()
    const a = deferred()
    const b = deferred()
    jobs.start(input(async () => a.promise, 'first'))
    jobs.start(input(async () => b.promise, 'second'))
    await tick()
    a.resolve('first finished')
    await tick()
    expect(jobs.hasActiveOwner('session-a')).toBe(true)
    b.resolve('second finished')
    await tick()
    expect(jobs.hasActiveOwner('session-a')).toBe(false)
  })

  it('keeps cancelled queued work active until the owner drain completes', async () => {
    const jobs = manager()
    let calls = 0
    const receipt = jobs.start(input(async () => { calls++ }))
    jobs.cancel('session-a', receipt.jobId)
    expect(jobs.get('session-a', receipt.jobId).status).toBe('cancelled')
    expect(jobs.hasActiveOwner('session-a')).toBe(true)
    await jobs.cancelOwner('session-a')
    expect(calls).toBe(0)
    expect(jobs.hasActiveOwner('session-a')).toBe(false)
  })

  it.each(['resolve', 'reject'] as const)('keeps cancelled running work active until late %s settles', async outcome => {
    const jobs = manager()
    const gate = deferred()
    let publish!: (value: unknown) => void
    const receipt = jobs.start(input(async (_signal, update) => {
      publish = update
      publish({ admitted: true })
      return gate.promise
    }))
    await tick()
    const cancelled = jobs.cancel('session-a', receipt.jobId)
    expect(jobs.hasActiveOwner('session-a')).toBe(true)
    expect(jobs.hasActiveOwner('session-b')).toBe(false)
    publish({ late: true })
    if (outcome === 'resolve') gate.resolve('late success')
    else gate.reject(new Error('late failure'))
    await jobs.cancelOwner('session-a')
    expect(jobs.hasActiveOwner('session-a')).toBe(false)
    expect(jobs.get('session-a', receipt.jobId)).toEqual(cancelled)
    expect(jobs.get('session-a', receipt.jobId).result).toEqual({ admitted: true })
  })

  it('counts an admitted owner waiting for a slot before its callback starts', async () => {
    const jobs = manager()
    const gate = deferred()
    const occupying = Array.from({ length: 4 }, () => jobs.withSlot(new AbortController().signal, async () => gate.promise))
    await tick()
    let calls = 0
    const receipt = jobs.start({ ...input(signal => jobs.withSlot(signal, async () => { calls++ })), owner: 'session-b' })
    await tick()
    expect(jobs.get('session-b', receipt.jobId).status).toBe('running')
    expect(calls).toBe(0)
    expect(jobs.hasActiveOwner('session-b')).toBe(true)
    expect(jobs.hasActiveOwner('session-a')).toBe(false)
    await jobs.cancelOwner('session-b')
    expect(jobs.hasActiveOwner('session-b')).toBe(false)
    gate.resolve(undefined)
    await Promise.all(occupying)
    expect(calls).toBe(0)
  })

  it.each(['queued', 'running', 'interrupted', 'completed', 'failed', 'cancelled'] as const)('does not count restored %s history as live work or replay it', async status => {
    const { file } = fixture()
    writeFileSync(file, JSON.stringify({ version: 1, jobs: [{
      id: 'restored-job', owner: 'session-a', fingerprint: 'restored', key: 'restore-key',
      status, createdAt: 1, updatedAt: 1, result: { retained: true },
    }] }))
    const jobs = manager({ file })
    const expectedStatus = status === 'queued' || status === 'running' ? 'interrupted' : status
    expect(jobs.get('session-a', 'restored-job').status).toBe(expectedStatus)
    expect(jobs.hasActiveOwner('session-a')).toBe(false)
    let calls = 0
    expect(jobs.start({ ...input(async () => { calls++ }, 'restored'), key: 'restore-key' }))
      .toEqual({ jobId: 'restored-job', status: expectedStatus })
    await tick()
    expect(calls).toBe(0)
    expect(jobs.hasActiveOwner('session-a')).toBe(false)
  })

  it('does not count rejected admission and remains active until shutdown has drained', async () => {
    const jobs = manager({ maxActiveJobs: 1 })
    const gate = deferred()
    jobs.start(input(async () => gate.promise))
    await tick()
    expect(() => jobs.start({ ...input(async () => 'over capacity'), owner: 'rejected-owner' })).toThrow(/capacity/i)
    expect(jobs.hasActiveOwner('rejected-owner')).toBe(false)
    const shutdown = jobs.shutdown()
    expect(jobs.hasActiveOwner('session-a')).toBe(true)
    expect(() => jobs.start({ ...input(async () => 'late'), owner: 'late-owner' })).toThrow(/shut/i)
    expect(jobs.hasActiveOwner('late-owner')).toBe(false)
    gate.resolve('late result')
    await shutdown
    expect(jobs.hasActiveOwner('session-a')).toBe(false)
  })

  it('does not report work whose admission failed before persistence', () => {
    const { dir } = fixture()
    const jobs = manager({ file: join(dir, 'missing', 'jobs.json') })
    expect(() => jobs.start(input(async () => 'not admitted'))).toThrow(/persist/i)
    expect(jobs.hasActiveOwner('session-a')).toBe(false)
  })

  it('keeps owner activity through history eviction until the in-flight promise settles', async () => {
    const jobs = manager({ maxHistory: 0 })
    const gate = deferred()
    const observed = deferred<{ active: boolean; historyEvicted: boolean }>()
    const receipt = jobs.start(input(async () => gate.promise))
    await tick()
    gate.resolve({ toJSON() {
      queueMicrotask(() => {
        try {
          let historyEvicted = false
          try { jobs.get('session-a', receipt.jobId) } catch { historyEvicted = true }
          observed.resolve({ active: jobs.hasActiveOwner('session-a'), historyEvicted })
        } catch (error) { observed.reject(error) }
      })
      return 'finished'
    } })
    expect(await observed.promise).toEqual({ active: true, historyEvicted: true })
    await tick()
    expect(jobs.hasActiveOwner('session-a')).toBe(false)
  })
})

describe('owner lifecycle draining', () => {
  it('cancels and drains only the requested owner while other owners keep running', async () => {
    const jobs = manager()
    const gateA = deferred()
    const gateB = deferred()
    let signalA!: AbortSignal
    let signalB!: AbortSignal
    const a = jobs.start(input(async signal => { signalA = signal; return gateA.promise }))
    const b = jobs.start({ ...input(async signal => { signalB = signal; return gateB.promise }), owner: 'session-b' })
    await tick()
    let drained = false
    const draining = jobs.cancelOwner('session-a').then(() => { drained = true })
    await tick()
    expect(signalA.aborted).toBe(true)
    expect(signalB.aborted).toBe(false)
    expect(jobs.get('session-a', a.jobId).status).toBe('cancelled')
    expect(jobs.get('session-b', b.jobId).status).toBe('running')
    expect(drained).toBe(false)
    gateA.resolve('late a')
    await draining
    expect(drained).toBe(true)
    expect(jobs.get('session-b', b.jobId).status).toBe('running')
    await jobs.cancelOwner('session-a')
    await jobs.cancelOwner('missing-owner')
    gateB.resolve('b finished')
    await tick()
    expect(jobs.get('session-b', b.jobId)).toMatchObject({ status: 'completed', result: 'b finished' })
  })

  it('drains queued owner work without invoking its callback or closing the manager', async () => {
    const jobs = manager()
    let calls = 0
    const receipt = jobs.start(input(async () => { calls++ }))
    await jobs.cancelOwner('session-a')
    expect(calls).toBe(0)
    expect(jobs.get('session-a', receipt.jobId).status).toBe('cancelled')
    const next = jobs.start(input(async () => 42, 'next'))
    await tick()
    expect(jobs.get('session-a', next.jobId).result).toBe(42)
  })
})

describe('global FIFO slots and shutdown', () => {
  it('caps work at four slots globally across jobs and starts waiting callbacks in FIFO order', async () => {
    const jobs = manager()
    const gates = Array.from({ length: 6 }, () => deferred<number>())
    const controllers = gates.map(() => new AbortController())
    const order: number[] = []
    let active = 0
    let peak = 0
    const runs = gates.map((gate, i) => jobs.withSlot(controllers[i]!.signal, async () => {
      order.push(i); active++; peak = Math.max(peak, active)
      try { return await gate.promise } finally { active-- }
    }))
    await tick()
    expect(order).toEqual([0, 1, 2, 3])
    gates[1]!.resolve(11)
    await tick()
    expect(order).toEqual([0, 1, 2, 3, 4])
    gates[0]!.resolve(10)
    await tick()
    expect(order).toEqual([0, 1, 2, 3, 4, 5])
    gates.forEach((gate, i) => gate.resolve(10 + i))
    expect(await Promise.all(runs)).toEqual([10, 11, 12, 13, 14, 15])
    expect(peak).toBe(4)
    expect(controllers.map(control => getEventListeners(control.signal, 'abort').length)).toEqual([0, 0, 0, 0, 0, 0])
  })

  it('removes aborted FIFO waiters without calling them or leaking listeners', async () => {
    const jobs = manager()
    const gate = deferred()
    const running = Array.from({ length: 4 }, () => jobs.withSlot(new AbortController().signal, async () => gate.promise))
    const control = new AbortController()
    let invoked = false
    const cancelled = jobs.withSlot(control.signal, async () => { invoked = true })
    const rejected = expect(cancelled).rejects.toMatchObject({ name: 'AbortError' })
    await tick()
    expect(getEventListeners(control.signal, 'abort').length).toBe(1)
    control.abort()
    await rejected
    expect(getEventListeners(control.signal, 'abort').length).toBe(0)
    gate.resolve(undefined)
    await Promise.all(running)
    expect(invoked).toBe(false)
    expect(await jobs.withSlot(new AbortController().signal, async () => 'next')).toBe('next')
  })

  it('rejects an already aborted slot before calling its callback', async () => {
    const jobs = manager()
    const control = new AbortController()
    control.abort()
    let invoked = false
    await expect(jobs.withSlot(control.signal, async () => { invoked = true })).rejects.toMatchObject({ name: 'AbortError' })
    expect(invoked).toBe(false)
    expect(getEventListeners(control.signal, 'abort')).toEqual([])
  })

  it('releases a slot after callback failure and contains an ignored rejection', async () => {
    const jobs = manager()
    await expect(jobs.withSlot(new AbortController().signal, async () => { throw new Error('slot failed') })).rejects.toThrow('slot failed')
    jobs.withSlot(new AbortController().signal, async () => { throw new Error('ignored slot failure') })
    await tick()
    expect(await jobs.withSlot(new AbortController().signal, async () => 42)).toBe(42)
  })

  it('rejects new work, aborts jobs, and waits for all in-flight callbacks to settle on shutdown', async () => {
    const jobs = manager()
    const gate = deferred()
    let signal!: AbortSignal
    const receipt = jobs.start(input(async abort => { signal = abort; return gate.promise }))
    await tick()
    let drained = false
    const shutdown = jobs.shutdown().then(() => { drained = true })
    expect(signal.aborted).toBe(true)
    expect(jobs.get('session-a', receipt.jobId).status).toBe('cancelled')
    expect(() => jobs.start(input(async () => 1))).toThrow(/shut|closed/i)
    await expect(jobs.withSlot(new AbortController().signal, async () => 1)).rejects.toThrow(/shut|closed/i)
    await tick()
    expect(drained).toBe(false)
    gate.resolve('late')
    await shutdown
    expect(drained).toBe(true)
    expect(jobs.get('session-a', receipt.jobId).status).toBe('cancelled')
    await jobs.shutdown()
  })

  it('cancels queued work and slot waiters on shutdown and drains running slots without listener leaks', async () => {
    const jobs = manager()
    const gate = deferred()
    const running = Array.from({ length: 4 }, () => jobs.withSlot(new AbortController().signal, async () => gate.promise))
    await tick()
    const control = new AbortController()
    let calls = 0
    const queuedSlot = jobs.withSlot(control.signal, async () => { calls++ })
    const rejected = expect(queuedSlot).rejects.toMatchObject({ name: 'AbortError' })
    const receipt = jobs.start(input(async () => { calls++ }))
    let drained = false
    const shutdown = jobs.shutdown().then(() => { drained = true })
    await rejected
    await tick()
    expect(calls).toBe(0)
    expect(jobs.get('session-a', receipt.jobId).status).toBe('cancelled')
    expect(getEventListeners(control.signal, 'abort')).toEqual([])
    expect(drained).toBe(false)
    gate.resolve(undefined)
    await Promise.all([...running, shutdown])
    expect(drained).toBe(true)
  })
})
