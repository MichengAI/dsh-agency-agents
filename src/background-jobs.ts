import { randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync, renameSync, unlinkSync } from 'node:fs'

export type BackgroundJobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled' | 'interrupted'

export interface BackgroundJobSnapshot {
  id: string
  owner: string
  status: BackgroundJobStatus
  createdAt: number
  updatedAt: number
  result?: unknown
  error?: string
  durabilityError?: string
}

export interface BackgroundJobsOptions {
  file?: string
  maxActiveJobs?: number
  maxHistory?: number
}

export interface BackgroundJobRequest {
  owner: string
  key?: string
  fingerprint: string
  work: (signal: AbortSignal, publish: (partialResult: unknown) => void) => Promise<unknown>
}

export interface BackgroundJobs {
  start(input: BackgroundJobRequest): { jobId: string; status: BackgroundJobStatus }
  get(owner: string, id: string): BackgroundJobSnapshot
  cancel(owner: string, id: string): BackgroundJobSnapshot
  cancelOwner(owner: string): Promise<void>
  hasActiveOwner(owner: string): boolean
  withSlot<T>(signal: AbortSignal, fn: () => Promise<T>): Promise<T>
  shutdown(): Promise<void>
}

interface Entry {
  snapshot: BackgroundJobSnapshot
  fingerprint: string
  key?: string
}

interface SlotWaiter {
  signal: AbortSignal
  fn: () => Promise<unknown>
  resolve: (value: unknown) => void
  reject: (error: unknown) => void
  onAbort: () => void
}

const STATUSES = new Set<BackgroundJobStatus>(['queued', 'running', 'completed', 'failed', 'cancelled', 'interrupted'])
const SLOT_LIMIT = 4

function terminal(status: BackgroundJobStatus): boolean {
  return status !== 'queued' && status !== 'running'
}

function message(error: unknown): string {
  try {
    if (error instanceof Error) return error.message || error.name
    if (typeof error === 'string') return error
  } catch {}
  return 'Background job failed'
}

function boundedText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max
}

function resultCopy(value: unknown): unknown {
  if (value === undefined) return undefined
  try {
    const encoded = JSON.stringify(value, (_key, item: unknown) => {
      if (typeof item === 'bigint' || typeof item === 'function' || typeof item === 'symbol'
        || (typeof item === 'number' && !Number.isFinite(item))) {
        throw new TypeError('Result contains a non-JSON value')
      }
      return item
    })
    if (encoded === undefined) throw new TypeError('Result has no JSON representation')
    return JSON.parse(encoded) as unknown
  } catch {
    // Avoid including raw results or prompts in serialization errors.
    throw new Error('Background job result serialization failed')
  }
}

function snapshotCopy(snapshot: BackgroundJobSnapshot): BackgroundJobSnapshot {
  return { ...snapshot, ...('result' in snapshot ? { result: resultCopy(snapshot.result) } : {}) }
}

function abortError(): Error {
  const error = new Error('Background job slot was aborted')
  error.name = 'AbortError'
  return error
}

/** Host-owned work outlives the caller's PTC invocation; only JSON snapshots reach disk. */
export function createBackgroundJobs(options: BackgroundJobsOptions = {}): BackgroundJobs {
  const maxActiveJobs = options.maxActiveJobs ?? 4
  const maxHistory = options.maxHistory ?? 32
  if (!Number.isSafeInteger(maxActiveJobs) || maxActiveJobs < 1) throw new Error('Invalid maxActiveJobs')
  if (!Number.isSafeInteger(maxHistory) || maxHistory < 0) throw new Error('Invalid maxHistory')
  const file = options.file
  if (file !== undefined && !boundedText(file, 32767)) throw new Error('Invalid background job state file')

  let entries = new Map<string, Entry>()
  const controllers = new Map<string, AbortController>()
  const inFlight = new Map<string, Promise<void>>()
  const inFlightOwners = new Map<string, string>()
  const slotPromises = new Set<Promise<unknown>>()
  const waiters: SlotWaiter[] = []
  let activeSlots = 0
  let closed = false
  let shutdownPromise: Promise<void> | undefined

  function persist(state = entries): void {
    if (file === undefined) return
    let tmpFile: string | undefined
    try {
      const jobs = [...state.values()].map(entry => ({
        ...entry.snapshot,
        fingerprint: entry.fingerprint,
        ...(entry.key === undefined ? {} : { key: entry.key }),
      }))
      tmpFile = file + '.' + randomUUID() + '.tmp'
      writeFileSync(tmpFile, JSON.stringify({ version: 1, jobs }), { encoding: 'utf8', flag: 'wx' })
      renameSync(tmpFile, file)
      tmpFile = undefined
    } catch (error) {
      throw new Error('Background job persistence failed: ' + message(error))
    } finally {
      if (tmpFile !== undefined) {
        try { unlinkSync(tmpFile) } catch {}
      }
    }
  }

  function markDurability(entry: Entry, error: unknown): void {
    entry.snapshot.durabilityError = message(error)
    if (entry.snapshot.status === 'completed') {
      entry.snapshot.status = 'failed'
      entry.snapshot.error = entry.snapshot.durabilityError
    }
  }

  function persistVisible(entry: Entry): void {
    try { persist() } catch (error) { markDurability(entry, error) }
  }

  function prune(state = entries): boolean {
    // Cancelled callbacks may still own resources until their promises settle.
    const history = [...state.entries()].filter(([id, entry]) => terminal(entry.snapshot.status)
      && !(entry.snapshot.status === 'cancelled' && controllers.has(id)))
    history.sort((a, b) => a[1].snapshot.updatedAt - b[1].snapshot.updatedAt)
    const excess = history.length - maxHistory
    for (let i = 0; i < excess; i++) state.delete(history[i]![0])
    return excess > 0
  }

  function restore(): void {
    if (file === undefined) return
    let text: string
    try { text = readFileSync(file, 'utf8') } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') return
      throw new Error('Background job state read failed: ' + message(error))
    }
    let changed = false
    try {
      const state = JSON.parse(text) as { version?: unknown; jobs?: unknown }
      if (!state || state.version !== 1 || !Array.isArray(state.jobs)) throw new Error('Invalid state schema')
      const keys = new Set<string>()
      for (const row of state.jobs) {
        if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error('Invalid state entry')
        const value = row as Record<string, unknown>
        if (!boundedText(value.id, 256) || !boundedText(value.owner, 256) || !boundedText(value.fingerprint, 4096)
          || !STATUSES.has(value.status as BackgroundJobStatus)
          || typeof value.createdAt !== 'number' || !Number.isFinite(value.createdAt) || value.createdAt < 0
          || typeof value.updatedAt !== 'number' || !Number.isFinite(value.updatedAt) || value.updatedAt < value.createdAt
          || (value.key !== undefined && !boundedText(value.key, 256))
          || (value.error !== undefined && typeof value.error !== 'string')
          || (value.durabilityError !== undefined && typeof value.durabilityError !== 'string')
          || entries.has(value.id)) throw new Error('Invalid state entry')
        const key = value.key as string | undefined
        if (key !== undefined) {
          const identity = JSON.stringify([value.owner, key])
          if (keys.has(identity)) throw new Error('Duplicate state key')
          keys.add(identity)
        }
        const snapshot: BackgroundJobSnapshot = {
          id: value.id,
          owner: value.owner,
          status: value.status as BackgroundJobStatus,
          createdAt: value.createdAt,
          updatedAt: value.updatedAt,
          ...('result' in value ? { result: resultCopy(value.result) } : {}),
          ...(value.error === undefined ? {} : { error: value.error as string }),
          ...(value.durabilityError === undefined ? {} : { durabilityError: value.durabilityError as string }),
        }
        if (!terminal(snapshot.status)) {
          snapshot.status = 'interrupted'
          snapshot.updatedAt = Math.max(Date.now(), snapshot.updatedAt)
          snapshot.error = 'Background job interrupted by host restart'
          changed = true
        }
        entries.set(snapshot.id, { snapshot, fingerprint: value.fingerprint, key })
      }
    } catch {
      // Never treat unreadable history as an empty registry and overwrite it.
      throw new Error('Invalid background job state')
    }
    if (prune()) changed = true
    if (changed) persist()
  }

  restore()

  function lookup(owner: string, id: string): Entry {
    const entry = entries.get(id)
    if (!entry || entry.snapshot.owner !== owner) throw new Error('Job not found')
    return entry
  }

  function updateTime(entry: Entry): void {
    entry.snapshot.updatedAt = Math.max(Date.now(), entry.snapshot.updatedAt)
  }

  function publish(entry: Entry, result: unknown): void {
    if (terminal(entry.snapshot.status)) return
    let next: BackgroundJobSnapshot
    try {
      next = { ...entry.snapshot, result: resultCopy(result), updatedAt: Math.max(Date.now(), entry.snapshot.updatedAt) }
      // JSON hooks may synchronously cancel the job; terminal transitions win.
      if (terminal(entry.snapshot.status)) return
      const candidate = new Map(entries)
      candidate.set(entry.snapshot.id, { ...entry, snapshot: next })
      persist(candidate)
    } catch (error) {
      // A JSON hook may cancel and then throw; that terminal snapshot remains immutable.
      if (!terminal(entry.snapshot.status)) markDurability(entry, error)
      throw error
    }
    entry.snapshot = next
  }

  function finish(entry: Entry, status: 'completed' | 'failed', result: unknown, error?: unknown): void {
    if (terminal(entry.snapshot.status)) return
    let hasResult = result !== undefined
    let copiedResult: unknown
    if (hasResult) {
      try { copiedResult = resultCopy(result) } catch (serializationError) {
        hasResult = false
        status = 'failed'
        error = serializationError
      }
    }
    if (terminal(entry.snapshot.status)) return
    if (hasResult) entry.snapshot.result = copiedResult
    if (status === 'completed' && entry.snapshot.durabilityError !== undefined) {
      status = 'failed'
      error = entry.snapshot.durabilityError
    }
    entry.snapshot.status = status
    if (status === 'failed') entry.snapshot.error = message(error)
    updateTime(entry)
    persistVisible(entry)
  }

  async function execute(entry: Entry, control: AbortController, work: BackgroundJobRequest['work']): Promise<void> {
    try {
      if (terminal(entry.snapshot.status)) return
      entry.snapshot.status = 'running'
      updateTime(entry)
      try { persist() } catch (error) {
        markDurability(entry, error)
        finish(entry, 'failed', undefined, error)
        return
      }
      try {
        const result = await work(control.signal, partial => publish(entry, partial))
        finish(entry, 'completed', result)
      } catch (error) {
        let partial: unknown
        try {
          if (error && typeof error === 'object' && 'result' in error) partial = (error as { result?: unknown }).result
        } catch {}
        finish(entry, 'failed', partial, error)
      }
    } finally {
      controllers.delete(entry.snapshot.id)
      const candidate = new Map(entries)
      if (prune(candidate)) {
        try {
          persist(candidate)
          entries = candidate
        } catch (error) {
          // Retain the durable terminal result and retry pruning on the next write.
          console.error('[agency-agents] background history maintenance failed:', error)
        }
      }
    }
  }

  function cancel(owner: string, id: string): BackgroundJobSnapshot {
    const entry = lookup(owner, id)
    if (terminal(entry.snapshot.status)) return snapshotCopy(entry.snapshot)
    entry.snapshot.status = 'cancelled'
    updateTime(entry)
    persistVisible(entry)
    controllers.get(id)?.abort()
    return snapshotCopy(entry.snapshot)
  }

  function drainSlots(): void {
    while (!closed && activeSlots < SLOT_LIMIT && waiters.length > 0) {
      const waiter = waiters.shift()!
      waiter.signal.removeEventListener('abort', waiter.onAbort)
      if (waiter.signal.aborted) { waiter.reject(abortError()); continue }
      activeSlots++
      // Resolve/reject the public promise only after the callback is accounted for.
      const run = Promise.resolve().then(async () => {
        try {
          if (closed || waiter.signal.aborted) throw abortError()
          waiter.resolve(await waiter.fn())
        } catch (error) { waiter.reject(error) } finally {
          activeSlots--
          drainSlots()
        }
      })
      void run.catch(error => waiter.reject(error))
    }
  }

  function withSlot<T>(signal: AbortSignal, fn: () => Promise<T>): Promise<T> {
    const promise = new Promise<T>((resolve, reject) => {
      if (closed) { reject(new Error('Background jobs manager is shut down')); return }
      if (signal.aborted) { reject(abortError()); return }
      const waiter: SlotWaiter = {
        signal, fn, resolve: value => resolve(value as T), reject,
        onAbort: () => {
          const index = waiters.indexOf(waiter)
          if (index < 0) return
          waiters.splice(index, 1)
          signal.removeEventListener('abort', waiter.onAbort)
          reject(abortError())
        },
      }
      signal.addEventListener('abort', waiter.onAbort, { once: true })
      waiters.push(waiter)
      drainSlots()
    })
    slotPromises.add(promise)
    // Consumers still observe rejection; a discarded caller promise is also handled.
    void promise.then(() => { slotPromises.delete(promise) }, () => { slotPromises.delete(promise) })
    return promise
  }

  return {
    start(input) {
      if (closed) throw new Error('Background jobs manager is shut down')
      if (!boundedText(input.owner, 256)) throw new Error('Invalid background job owner (1-256 characters)')
      if (input.key !== undefined && !boundedText(input.key, 256)) throw new Error('Invalid background job key (1-256 characters)')
      if (!boundedText(input.fingerprint, 4096)) throw new Error('Invalid background job fingerprint (1-4096 characters)')
      const work = input.work
      if (typeof work !== 'function') throw new Error('Invalid background job work')
      if (input.key !== undefined) {
        for (const entry of entries.values()) {
          if (entry.snapshot.owner !== input.owner || entry.key !== input.key) continue
          if (entry.fingerprint !== input.fingerprint) throw new Error('Background job idempotency key conflict')
          return { jobId: entry.snapshot.id, status: entry.snapshot.status }
        }
      }
      if (inFlight.size >= maxActiveJobs) throw new Error('Background job active capacity limit reached')
      const now = Date.now()
      const entry: Entry = {
        snapshot: { id: randomUUID(), owner: input.owner, status: 'queued', createdAt: now, updatedAt: now },
        fingerprint: input.fingerprint,
        key: input.key,
      }
      const candidate = new Map(entries)
      candidate.set(entry.snapshot.id, entry)
      prune(candidate)
      // No callback, controller, idempotency entry, or slot is retained if this fails.
      persist(candidate)
      entries = candidate
      const control = new AbortController()
      controllers.set(entry.snapshot.id, control)
      inFlightOwners.set(entry.snapshot.id, entry.snapshot.owner)
      const done = Promise.resolve().then(() => execute(entry, control, work))
        .catch(error => { finish(entry, 'failed', undefined, error) })
        .finally(() => { inFlight.delete(entry.snapshot.id); inFlightOwners.delete(entry.snapshot.id) })
      inFlight.set(entry.snapshot.id, done)
      return { jobId: entry.snapshot.id, status: 'queued' }
    },
    get(owner, id) { return snapshotCopy(lookup(owner, id).snapshot) },
    cancel,
    hasActiveOwner(owner) {
      for (const activeOwner of inFlightOwners.values()) if (activeOwner === owner) return true
      return false
    },
    cancelOwner(owner) {
      const pending: Promise<void>[] = []
      for (const [id, done] of inFlight) {
        const entry = entries.get(id)
        if (inFlightOwners.get(id) !== owner) continue
        if (entry && !terminal(entry.snapshot.status)) cancel(owner, id)
        pending.push(done)
      }
      return Promise.allSettled(pending).then(() => undefined)
    },
    withSlot,
    shutdown() {
      if (shutdownPromise !== undefined) return shutdownPromise
      closed = true
      for (const waiter of waiters.splice(0)) {
        waiter.signal.removeEventListener('abort', waiter.onAbort)
        waiter.reject(abortError())
      }
      for (const [id] of controllers) {
        const entry = entries.get(id)
        if (entry !== undefined && !terminal(entry.snapshot.status)) cancel(entry.snapshot.owner, id)
      }
      shutdownPromise = Promise.allSettled([...inFlight.values(), ...slotPromises]).then(() => undefined)
      return shutdownPromise
    },
  }
}
