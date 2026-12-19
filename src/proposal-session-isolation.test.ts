import type { Context } from '@deepseek-ai/cordis'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apply } from './index.js'
import AgencyAgentsRemote from './remote.js'
import { createProposalRegistry, type ProposalRegistry, type StoredProposal } from './creation-tools.js'
import { clearSubagentRegistryForTest } from './subagent-registry.js'

let isolatedHome = ''

beforeEach(async () => {
  clearSubagentRegistryForTest()
  isolatedHome = await mkdtemp(`${tmpdir()}/agency-proposal-`)
  vi.stubEnv('DSH_HOME', isolatedHome)
})

afterEach(async () => {
  clearSubagentRegistryForTest()
  vi.unstubAllEnvs()
  if (isolatedHome) await rm(isolatedHome, { recursive: true, force: true })
  isolatedHome = ''
})

type Kind = 'expert' | 'team'
type Question = { id: string; question: string; options: { label: string }[] }
type Answer = { id: string; selected: string[] }

function proposal(kind: Kind, name: string): StoredProposal {
  if (kind === 'expert') return {
    kind,
    data: { name, division: 'engineering', description: 'Session isolation fixture', prompt: 'Literal expert prompt. '.repeat(10), emoji: '🧩', avatar: 0 },
  }
  return {
    kind,
    data: {
      name, description: 'Session isolation fixture', tags: [], constraints: '', goal: 'Literal goal',
      deliveryRequirements: 'Literal requirements', examples: ['Literal example'],
      members: [{ expertSlug: 'one', duty: 'First duty', instructions: 'First task' }, { expertSlug: 'two', duty: 'Second duty', instructions: 'Second task' }],
      coordinatorMode: 'template', coordinatorTemplateId: 'general', coordinatorTemplateVersion: 1, coordinatorPrompt: '',
    },
  }
}

function editorFixture() {
  const ask = vi.fn<(request: { questions: Question[] }) => Promise<{ answers: Answer[] }>>()
  const services = new Map<string, unknown>([['userQuestions', { ask }]])
  const tools = new Map<string, { execute(args: unknown, exec?: unknown): Promise<unknown> }>()
  const ctx = {
    settings: { get: (key: string) => key === 'locale' ? { preference: 'en' } : undefined, describe: () => [{ ns: 'agency-agents', revision: 0 }] },
    effect: () => () => {}, on: () => () => {}, inject: () => {},
    reflect: { provide: (key: string, value: unknown) => services.set(key, value) },
    get: (key: string) => services.get(key),
    typert: { register: () => {} },
    tools: { register: (tool: { name: string; execute: NonNullable<ReturnType<typeof tools.get>>['execute'] }) => tools.set(tool.name, tool) },
    systemPrompt: { section: () => {} },
  } as unknown as Context
  apply(ctx, { root: '', provider: 'spawn', divisions: ['engineering'], enabled: { get: () => [] } } as never)
  return {
    ask,
    registry: services.get('agencyProposalRegistry') as ProposalRegistry,
    remote: new AgencyAgentsRemote(ctx),
    proposeExpert: (name: string, sessionId?: string) => tools.get('propose_custom_expert')!
      .execute(proposal('expert', name).data, sessionId === undefined ? {} : { agent: { session: { id: sessionId } } }),
    open: (kind: Kind, sessionId?: string) => tools.get(kind === 'expert' ? 'open_custom_expert_editor' : 'open_expert_team_editor')!
      .execute({}, sessionId === undefined ? {} : { agent: { session: { id: sessionId } } }),
  }
}

describe('proposal session isolation', () => {
  it('keeps A, B and omitted-session latest queries in distinct namespaces', () => {
    const registry = createProposalRegistry()
    const anonymous = registry.save(proposal('expert', 'Anonymous draft'))
    const a = registry.save(proposal('expert', 'A draft'), 'session-a')
    const b = registry.save(proposal('team', 'B draft'), 'session-b')

    expect(registry.getLatest(0)?.id).toBe(anonymous)
    expect(registry.getLatest(0, 'session-a')?.id).toBe(a)
    expect(registry.getLatest(0, 'session-b')?.id).toBe(b)
    expect(registry.getLatest(0, 'unknown-session')).toBeNull()

    expect(registry.confirmLatest('session-a')?.id).toBe(a)
    expect(registry.getLatestConfirmed(0)).toBeNull()
    expect(registry.getLatestConfirmed(0, 'session-b')).toBeNull()
    expect(registry.confirmLatest('session-b')?.id).toBe(b)
    expect(registry.confirmLatest()?.id).toBe(anonymous)
    expect(registry.getLatestConfirmed(0)?.id).toBe(anonymous)
    expect(registry.getLatestConfirmed(0, 'session-a')?.id).toBe(a)
    expect(registry.getLatestConfirmed(0, 'session-b')?.id).toBe(b)
  })

  it('does not use named proposals as an omitted-session fallback', () => {
    const registry = createProposalRegistry()
    const a = registry.save(proposal('expert', 'A draft'), 'session-a')
    registry.confirm(a, 'session-a')

    expect(registry.getLatest(0)).toBeNull()
    expect(registry.getLatestConfirmed(0)).toBeNull()
    expect(registry.confirmLatest()).toBeNull()
    expect(registry.getLatestConfirmed(0, 'session-a')?.id).toBe(a)
  })

  it('keeps anonymous replacements separate from named sessions without superseding anonymous history', () => {
    const registry = createProposalRegistry()
    const a = registry.save({ ...proposal('expert', 'A draft'), confirmed: true }, 'session-a')
    const b = registry.save({ ...proposal('expert', 'B draft'), confirmed: true }, 'session-b')
    const old = registry.save({ ...proposal('expert', 'Old anonymous draft'), confirmed: true })
    const replacement = registry.save(proposal('team', 'New anonymous draft'))

    expect(registry.getLatest(0)?.id).toBe(replacement)
    expect(registry.getLatestConfirmed(0)?.id).toBe(old)
    expect(registry.get(old)?.confirmed).toBe(true)
    expect(registry.getLatestConfirmed(0, 'session-a')?.id).toBe(a)
    expect(registry.getLatestConfirmed(0, 'session-b')?.id).toBe(b)

    expect(registry.confirmLatest()?.id).toBe(replacement)
    expect(registry.getLatestConfirmed(0)?.id).toBe(replacement)
    expect(registry.getLatestConfirmed(0, 'session-a')?.id).toBe(a)
    expect(registry.getLatestConfirmed(0, 'session-b')?.id).toBe(b)
  })

  it('rejects confirmation by a different session without changing any draft', () => {
    const registry = createProposalRegistry()
    const anonymous = registry.save(proposal('expert', 'Anonymous draft'))
    const a = registry.save(proposal('expert', 'A draft'), 'session-a')
    const b = registry.save(proposal('expert', 'B draft'), 'session-b')

    expect(registry.confirm(a, 'session-b')).toBe(false)
    expect(registry.confirm(b, 'session-a')).toBe(false)
    expect(registry.confirm(anonymous, 'session-a')).toBe(false)
    expect(registry.confirm(a, 'unknown-session')).toBe(false)
    expect(registry.getLatestConfirmed(0)).toBeNull()
    expect(registry.getLatestConfirmed(0, 'session-a')).toBeNull()
    expect(registry.getLatestConfirmed(0, 'session-b')).toBeNull()
  })

  it.each(['session-a', 'session-b'])('supersedes only %s and never revives its old confirmation', sessionId => {
    const registry = createProposalRegistry()
    const otherSession = sessionId === 'session-a' ? 'session-b' : 'session-a'
    const anonymous = registry.save({ ...proposal('expert', 'Anonymous draft'), confirmed: true })
    const other = registry.save({ ...proposal('expert', 'Other draft'), confirmed: true }, otherSession)
    const old = registry.save({ ...proposal('expert', 'Old draft'), confirmed: true }, sessionId)
    const replacement = registry.save(proposal('team', 'Replacement draft'), sessionId)

    expect(registry.get(old)).toBeUndefined()
    expect(registry.getLatest(0, sessionId)?.id).toBe(replacement)
    expect(registry.getLatestConfirmed(0, sessionId)).toBeNull()
    expect(registry.getLatestConfirmed(0, otherSession)?.id).toBe(other)
    expect(registry.getLatestConfirmed(0)?.id).toBe(anonymous)

    registry.delete(replacement)
    expect(registry.getLatest(0, sessionId)).toBeNull()
    expect(registry.getLatestConfirmed(0, sessionId)).toBeNull()
    expect(registry.getLatestConfirmed(0, otherSession)?.id).toBe(other)
    expect(registry.getLatestConfirmed(0)?.id).toBe(anonymous)
  })
})

describe('registered editors preserve proposal session isolation', () => {
  it('keeps anonymous tool drafts unconfirmed and invisible to latest remote reads after replacement', async () => {
    const f = editorFixture()
    await f.proposeExpert('A draft', 'session-a')
    const a = f.registry.getLatest(0, 'session-a')!
    f.ask.mockImplementation(async ({ questions: [q] }) => ({ answers: [{ id: q.id, selected: [q.options[0].label] }] }))
    expect(await f.open('expert', 'session-a')).toMatchObject({ success: true })

    const firstResult = await f.proposeExpert('First anonymous draft')
    const first = f.registry.getLatest(0)!
    expect(firstResult).toMatchObject({ proposalId: first.id })
    expect(first.proposal).toMatchObject({ kind: 'expert', confirmed: false, data: { name: 'First anonymous draft' } })
    expect(first.proposal.sessionId).toBeUndefined()
    await expect(f.remote.getLatestProposal(0)).resolves.toBeNull()

    const replacementResult = await f.proposeExpert('New anonymous draft')
    const replacement = f.registry.getLatest(0)!
    expect(replacementResult).toMatchObject({ proposalId: replacement.id })
    expect(replacement.id).not.toBe(first.id)
    expect(await f.open('expert')).toMatchObject({ success: false })
    expect(f.ask).toHaveBeenCalledTimes(1)
    await expect(f.remote.getPendingProposal(replacement.id)).resolves.toMatchObject({ confirmed: false, data: { name: 'New anonymous draft' } })
    await expect(f.remote.getLatestProposal(0)).resolves.toBeNull()
    await expect(f.remote.getLatestProposal(0, 'session-a')).resolves.toMatchObject({ id: a.id, proposal: { confirmed: true } })
  })

  it.each(['expert', 'team'] as const)('confirms each session own %s draft while an anonymous draft coexists', async kind => {
    const f = editorFixture()
    const a = f.registry.save(proposal(kind, 'A draft'), 'session-a')
    const b = f.registry.save(proposal(kind, 'B draft'), 'session-b')
    const anonymous = f.registry.save(proposal(kind, 'Anonymous draft'))
    f.ask.mockImplementation(async ({ questions: [q] }) => ({ answers: [{ id: q.id, selected: [q.options[0].label] }] }))

    expect(await f.open(kind, 'session-a')).toMatchObject({ success: true })
    expect(f.registry.getLatestConfirmed(0, 'session-a')?.id).toBe(a)
    expect(f.registry.getLatestConfirmed(0, 'session-b')).toBeNull()
    expect(f.registry.get(anonymous)?.confirmed).not.toBe(true)
    expect(await f.open(kind, 'session-b')).toMatchObject({ success: true })
    expect(f.registry.getLatestConfirmed(0, 'session-b')?.id).toBe(b)
    expect(f.registry.getLatestConfirmed(0, 'session-a')?.id).toBe(a)
    expect(f.registry.getLatestConfirmed(0)).toBeNull()
  })

  it.each(['expert', 'team'] as const)('rejects %s editor calls with no execution session despite a matching anonymous draft', async kind => {
    const f = editorFixture()
    const anonymous = f.registry.save(proposal(kind, 'Anonymous draft'))
    f.registry.save(proposal(kind, 'A draft'), 'session-a')
    f.ask.mockImplementation(async ({ questions: [q] }) => ({ answers: [{ id: q.id, selected: [q.options[0].label] }] }))

    expect(await f.open(kind)).toMatchObject({ success: false })
    expect(f.registry.get(anonymous)?.confirmed).not.toBe(true)
    expect(f.registry.getLatestConfirmed(0)).toBeNull()
    expect(f.registry.getLatestConfirmed(0, 'session-a')).toBeNull()
  })

  it.each([
    ['expert', 'session-b'], ['team', 'session-b'], ['expert', undefined], ['team', undefined],
  ] as const)('keeps the pending %s confirmation valid when %s creates a draft', async (kind, otherSession) => {
    const f = editorFixture()
    const a = f.registry.save(proposal(kind, 'A draft'), 'session-a')
    let other: string | undefined
    f.ask.mockImplementationOnce(async ({ questions: [q] }) => {
      other = f.registry.save(proposal(kind, 'Concurrent draft'), otherSession)
      return { answers: [{ id: q.id, selected: [q.options[0].label] }] }
    })

    expect(await f.open(kind, 'session-a')).toMatchObject({ success: true })
    expect(f.registry.getLatestConfirmed(0, 'session-a')?.id).toBe(a)
    expect(f.registry.getLatest(0, otherSession)?.id).toBe(other)
    expect(f.registry.getLatestConfirmed(0, otherSession)).toBeNull()
  })
})