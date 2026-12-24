import { describe, it, expect, vi } from 'vitest'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import ToolRuntime, { defineTool, type ToolDefinition } from '@deepseek-ai/dsh-tools'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import { SessionProjectionRegistry } from '@deepseek-ai/dsh-session-projection'
import { createScope } from '@deepseek-ai/dsh-scope'
import type { V2TeamService, V2SubagentTeamRuntime } from './team-engine.js'
import { EXPERT_TOOL_DENY } from './team-engine.js'
import { Context } from '@deepseek-ai/cordis'
import {
  clearSubagentRegistryForTest,
  recordSubagentConfig,
  flushSubagentRegistrySync,
  getSubagentConfig,
  initSubagentRegistry,
  isManagedSubagentId,
} from './subagent-registry.js'
import type { SettingsNamespace } from '@deepseek-ai/dsh-settings'
import { apply, DEFAULT_DIVISIONS } from './index.js'
import AgencyAgentsRemote from './remote.js'
import { BUILTIN_TEAMS } from './team-contract.js'
import { MemorySettings } from './settings-memory.js'
import { apply as applyClient } from './client/index.js'
import type { InputTriggerSource } from '@deepseek-ai/dsh-client-ui-input-trigger/client'
class TestSettings extends MemorySettings {
  protected async persist(
    _ns: SettingsNamespace,
    _section: Record<string, unknown>,
  ): Promise<void> {}
}

function volatileConfig(settings: TestSettings) {
  settings.register('agency-agents', (value) => value)
  const read = () => (settings.get('agency-agents') ?? {}) as {
    enabled?: string[]
    customExperts?: unknown[]
    customTeams?: unknown[]
    enabledTeams?: string[]
  }
  return {
    enabled: { get: () => read().enabled ?? [] },
    customExperts: { get: () => read().customExperts ?? [] },
    customTeams: { get: () => read().customTeams ?? [] },
    enabledTeams: { get: () => read().enabledTeams ?? [] },
  }
}
describe('C2b registered team tools', () => {
  const product = BUILTIN_TEAMS[0]
  const productId = 'team-product'
  const customId = 'team-custom-00000000-0000-4000-8000-000000000021'
  const idLikeName = 'team-custom-00000000-0000-4000-8000-000000000022'
  const ptName = 'Equipe de avaliação de produto'
  const esName = 'Equipo de evaluación de producto'
  const task = 'Compare a opção α e preserve 保存 {0}.'
  const custom = {
    ...product, id: customId, builtin: false, name: ptName,
    description: 'Brief privado — no traducir 保存 {0}',
    goal: 'Conservar a meta original.',
    examples: ['Use apenas a minuta Α.'],
    coordinatorMode: 'custom' as const, coordinatorPrompt: '  Minha regra: 保存 {0}\n保留  ',
  }

  function setup(preference: string, enabledTeams: string[], mode: 'subagent' | 'native' = 'subagent') {
    const settings = new TestSettings(new Context())
    settings.register('locale', value => value)
    // Existing records may predate translations; do not go through today's save validation.
    const agency = {
      enabled: product.members.map(member => member.expertSlug),
      enabledTeams,
      customTeams: [custom, { ...custom, id: idLikeName, name: productId }],
    }
    let locale = preference
    const restore = () => settings.restore({ 'agency-agents': agency, locale: { preference: locale } })
    const changeLocale = (next: string) => { locale = next; restore() }
    const disableTeam = () => { agency.enabledTeams = agency.enabledTeams.filter(id => id !== productId); restore() }
    const disableMember = () => { agency.enabled = agency.enabled.slice(1); restore() }
    restore()
    const services = new Map<string, unknown>()
    const tools = new Map<string, ToolDefinition>()
    const promptSections = new Map<string, (context: unknown) => string>()
    const standardStarts = vi.fn(async (_spec: { prompt: Array<{ text: string }> }) => ({
      result: Promise.resolve({ output: [{ type: 'text', text: 'Resultado de teste' }], stopReason: 'completed' }),
      dispose: async () => {},
    }))
    const nativeStarts = vi.fn<V2SubagentTeamRuntime['startActivation']>(async spec => ({
      childId: spec.childId ?? 'test-child', name: spec.name ?? 'test-agent',
    }))
    const standard = { getProvider: () => ({ capabilities: { depthLimit: true } }), startActivation: standardStarts }
    if (mode === 'native') {
      const native: V2TeamService = {
        isEnabled: () => true, createTask: async () => ({ id: '1', revision: 1 }),
        getTask: () => ({}), listTasks: () => [], updateTask: async () => ({}),
      }
      const nativeSubagents: V2SubagentTeamRuntime = {
        startActivation: nativeStarts, namesOf: () => ({ self: 'lead' }), rootOf: () => ({ id: 'test-root' }),
        listDescendants: async () => [], sendMessage: async () => ({}), interrupt: () => {},
      }
      services.set('agentTeams', native)
      services.set('subagents', nativeSubagents)
    }
    const ctx = {
      settings, effect: () => () => {}, on: () => () => {},
      inject: (_deps: unknown, callback: (ctx: unknown) => void) => callback(ctx),
      reflect: { provide: (key: string, value: unknown) => services.set(key, value) },
      get: (key: string) => services.get(key),
      typert: { register: () => {} },
      systemPrompt: { section: ({ name, text }: { name: string; text: (context: unknown) => string }) => promptSections.set(name, text) },
      tools: { register: (tool: ToolDefinition) => tools.set(tool.name, tool) },
      subagents: standard,
    } as unknown as Context
    apply(ctx, { root: '', provider: 'spawn', divisions: DEFAULT_DIVISIONS, ...volatileConfig(settings) } as never)
    const agent = { ctx: { tools: { get: () => ({}) } } }
    const invoke = async (name: string, team?: string) => {
      const args = team === undefined ? {} : { team, ...(name === 'summon_expert_team' ? { task } : {}) }
      const result = await tools.get(name)!.execute(args, { agent, signal: new AbortController().signal } as never) as { report: string }
      return JSON.parse(result.report)
    }
    return { tools, invoke, changeLocale, standardStarts, nativeStarts, remote: new AgencyAgentsRemote(ctx), disableTeam, disableMember, promptSections }
  }

  async function withPortugueseComposer(remote: AgencyAgentsRemote, test: (source: InputTriggerSource) => Promise<void>) {
    const ok = <T,>(value: T) => ({ ok: true as const, value })
    const clientRemote = {
      getTeams: async () => ok(await remote.getTeams()),
      getCatalog: async () => ok(await remote.getCatalog()),
    }
    const sources = new Map<string, InputTriggerSource>()
    const effects: Array<() => () => void> = []
    const client = {
      effect: (run: () => () => void, name: string) => {
        // Run input-trigger registration, not unrelated browser-only effects.
        if (name === 'agency-agents: @ menu sources') effects.push(run)
      },
      get: (key: string) => key === 'remote.agencyAgents' ? clientRemote : undefined,
      remote: { $mount: async () => () => {} },
      locale: { bind: () => (key: string) => key, getSnapshot: () => ({ active: 'pt-BR' }), subscribe: () => () => {} },
      slots: { inject: () => {} },
      sessions: {},
      inputTriggers: { registerSource: (source: InputTriggerSource) => {
        sources.set(source.name, source)
        return () => sources.delete(source.name)
      } },
    }
    vi.stubGlobal('fetch', async () => Response.json({}))
    try {
      const disposeClient = await applyClient(client as unknown as Parameters<typeof applyClient>[0])
      const disposeEffects = effects.map(run => run())
      try {
        await test(sources.get('agency-agents:teams')!)
      } finally {
        disposeEffects.reverse().forEach(dispose => dispose())
        disposeClient()
      }
    } finally {
      vi.unstubAllGlobals()
    }
  }

  it.each([
    ['en', 'get_expert_team', 'Product Review Team'],
    ['en', 'summon_expert_team', 'Product Review Team'],
    ['pt-BR', 'get_expert_team', ptName],
    ['pt-BR', 'summon_expert_team', ptName],
  ])('a PT composer selection preserves identity with %s host via %s', async (locale, tool, builtinName) => {
    const { invoke, remote } = setup(locale, [productId, customId])
    await withPortugueseComposer(remote, async source => {
      const session = { sessionId: 'test-session' } as Parameters<typeof source.candidates>[0]
      const candidates = await source.candidates(session, { query: 'produto' } as Parameters<typeof source.candidates>[1])
      for (const [id, name] of [[productId, builtinName], [customId, ptName]]) {
        const candidate = candidates.find(item => item.hint === id)!
        const pick = source.onPick({ session, candidate } as Parameters<typeof source.onPick>[0])
        expect(pick).toMatchObject({ insert: { source: source.name, ref: id, label: ptName, clipboardText: `@Equipe: ${ptName}\u00a0` } })
        if (typeof pick !== 'object' || !('insert' in pick)) throw new Error('Expected a Team reference')
        const ref = pick.insert.ref
        expect(source.codec!.clipboardText(ref)).toBe(`@Equipe: ${ptName}\u00a0`)
        const sent = await source.codec!.serialize(ref, new AbortController().signal)
        // Simulate the selector available to the model, including the old name-only representation.
        const stableId = /^<agency-team id="([^"]+)" \/>$/u.exec(sent.trim())?.[1]
        const selector = stableId ?? sent.replace(/^@Equipe: /u, '').trim()
        const result = await invoke(tool, selector)
        expect(tool === 'get_expert_team' ? result : result.team).toMatchObject({ id, name })
        expect(sent).toBe(`<agency-team id="${id}" />`)
      }
    })
  })

  it.each(['disableTeam', 'disableMember'] as const)('send-time Team serialization refuses an existing chip after %s', async stateChange => {
    const host = setup('en', [productId])
    await withPortugueseComposer(host.remote, async source => {
      const codec = source.codec!
      const signal = new AbortController().signal
      await expect(codec.serialize(productId, signal)).resolves.toEqual(expect.any(String))
      host[stateChange]()
      expect(codec.clipboardText(productId)).toBe(`@Equipe: ${ptName}\u00a0`)
      await expect(codec.serialize(productId, signal)).rejects.toThrow('A equipe está desativada ou tem membros indisponíveis. Corrija antes de enviar.')
    })
  })

  it('does not serialize an invalid ID even if the Team snapshot lists it as enabled', async () => {
    const { remote } = setup('en', [productId])
    const snapshot = await remote.getTeams()
    const invalidId = 'team-product"'
    vi.spyOn(remote, 'getTeams').mockResolvedValue({
      ...snapshot,
      teams: snapshot.teams.map(team => team.id === productId ? { ...team, id: invalidId } : team),
      enabledTeams: [invalidId],
    })
    await withPortugueseComposer(remote, async source => {
      await expect(source.codec!.serialize(invalidId, new AbortController().signal)).rejects.toThrow()
    })
  })

  it.each([
    ['en', 'not the display name'], ['pt-BR', 'não o nome exibido'],
    ['es-419', 'no el nombre visible'], ['zh', '不要使用显示名称'],
  ])('the %s Team prompt directs the coordinator to the chip ID for both tools', (locale, localizedGuidance) => {
    const { promptSections } = setup(locale, [productId])
    const section = promptSections.get('agency:teams')!
    expect(section({}).split('\n\n')[0]).toContain('<agency-team id="…" />')
    const guidance = section({}).split('\n\n')[0]
    for (const token of ['get_expert_team', 'summon_expert_team', localizedGuidance]) expect(guidance).toContain(token)
    expect(section({ agent: { session: { header: { parentSession: 'parent' } } } })).toBe('')
  })

  it('reads current PT and ES descriptions and schemas from the same registered tools', () => {
    const { tools, changeLocale } = setup('pt-BR', [productId])
    const list = tools.get('list_expert_teams')!
    const get = tools.get('get_expert_team')!
    const summon = tools.get('summon_expert_team')!
    const read = () => ({ list: list.description, get: get.parameters, summon: summon.parameters })
    const pt = read()
    changeLocale('es-419')
    expect([pt, read()]).toMatchObject([
      { list: expect.stringContaining('Liste as equipes ativadas'), get: { required: ['team'], properties: { team: { type: 'string', description: 'ID estável ou nome completo da equipe.' } } }, summon: { required: ['team', 'task'], properties: { task: { description: expect.stringContaining('No máximo 20000 caracteres') } } } },
      { list: expect.stringContaining('Enumera los equipos activados'), get: { required: ['team'], properties: { team: { type: 'string', description: 'ID estable o nombre completo del equipo.' } } }, summon: { required: ['team', 'task'], properties: { task: { description: expect.stringContaining('Máximo de 20000 caracteres') } } } },
    ])
  })

  it('lists localized enabled teams with stable IDs as the host preference switches', async () => {
    const { invoke, changeLocale } = setup('pt-BR', [productId, customId])
    for (const [locale, name] of [['pt-BR', ptName], ['es-419', esName], ['en', 'Product Review Team'], ['zh', '产品方案评审团']]) {
      changeLocale(locale)
      expect(await invoke('list_expert_teams')).toMatchObject([
        { id: productId, name },
        { id: customId, name: ptName, description: custom.description },
      ])
    }
  })

  it.each(['get_expert_team', 'summon_expert_team'])('%s resolves an enabled existing custom name ahead of a disabled translated builtin', async tool => {
    const { invoke, standardStarts } = setup('pt-BR', [customId])
    const result = await invoke(tool, ptName)
    expect(tool === 'get_expert_team' ? result : result.team).toMatchObject({
      id: customId, name: ptName, description: custom.description, goal: custom.goal,
      examples: custom.examples, coordinatorPrompt: custom.coordinatorPrompt,
    })
    expect(result.coordinator).toBe(custom.coordinatorPrompt)
    if (tool === 'summon_expert_team') {
      expect(result.engine.mode).toBe('subagent')
      expect(result.coverage).toMatchObject({ status: 'complete', total: 3 })
      expect(standardStarts).toHaveBeenCalledTimes(3)
      for (const [spec] of standardStarts.mock.calls) expect(spec.prompt[0].text).toContain(task)
    }
  })

  it.each(['get_expert_team', 'summon_expert_team'])('%s rejects ambiguous enabled names and resolves both by stable ID', async tool => {
    const { invoke, standardStarts } = setup('pt-BR', [productId, customId, idLikeName])
    const ambiguous = await invoke(tool, ptName).catch((error: Error) => error)
    expect(ambiguous).toBeInstanceOf(Error)
    expect(ambiguous.message).toContain('Use um destes IDs estáveis')
    expect(ambiguous.message).toContain(productId)
    expect(ambiguous.message).toContain(customId)
    expect(standardStarts).not.toHaveBeenCalled()
    for (const id of [productId, customId]) {
      const result = await invoke(tool, id)
      expect(tool === 'get_expert_team' ? result : result.team).toMatchObject({ id, name: ptName })
    }
  })

  it.each(['get_expert_team', 'summon_expert_team'])('%s does not fall through from a disabled exact ID to an enabled full name', async tool => {
    const { invoke, standardStarts } = setup('es-419', [idLikeName])
    await expect(invoke(tool, productId)).rejects.toThrow('El equipo está desactivado o no existe.')
    expect(standardStarts).not.toHaveBeenCalled()
  })

  it('uses the locale captured at invocation even when the preference changes during the catalog read', async () => {
    const { invoke, changeLocale } = setup('pt-BR', [productId])
    const pending = invoke('get_expert_team', productId)
    changeLocale('es-419')
    expect(await pending).toMatchObject({ id: productId, name: ptName, instruction: expect.stringContaining('Depois de definir') })
    expect(await invoke('get_expert_team', productId)).toMatchObject({ id: productId, name: esName, instruction: expect.stringContaining('Tras definir') })
  })

  it('dispatches a Spanish full name through native Team with a stable ID and original task text', async () => {
    const { invoke, standardStarts, nativeStarts } = setup('es-419', [productId], 'native')
    const result = await invoke('summon_expert_team', esName)
    expect(result).toMatchObject({ team: { id: productId, name: esName }, engine: { mode: 'native' }, dispatch: { started: 3 } })
    expect(result).not.toHaveProperty('coverage')
    expect(standardStarts).not.toHaveBeenCalled()
    expect(nativeStarts).toHaveBeenCalledTimes(3)
    for (const [spec] of nativeStarts.mock.calls) {
      expect(spec.prompt[0].text).toContain('Eres el especialista')
      expect(spec.prompt[0].text).toContain(task)
    }
  })
})

describe('专家团宿主与远端集成', () => {
  it('五团名册、启用、主理人规则、三人委派、子会话隔离与停用', async () => {
    const settings = new TestSettings(new Context())
    // 这个用例断言中文主理人规则，因此显式选择 zh；未选择时宿主按 DSH 约定回退 en。
    settings.register('locale', (value) => value)
    settings.restore({ 'agency-agents': { enabled: [] }, locale: { preference: 'zh' } })
    const services = new Map<string, unknown>()
    const tools = new Map<
      string,
      { execute(args: unknown, exec?: unknown): Promise<unknown> }
    >()
    const starts: Record<string, unknown>[] = []
    const ctx = {
      settings,
      effect: () => () => {},
      inject: (_deps: unknown, callback: (ctx: unknown) => void) =>
        callback(ctx),
      reflect: {
        provide: (key: string, value: unknown) => services.set(key, value),
      },
      get: (key: string) => services.get(key),
      typert: { register: () => {} },
      tools: {
        register: (tool: {
          name: string
          execute(args: unknown, exec?: unknown): Promise<unknown>
        }) => tools.set(tool.name, tool),
      },
      systemPrompt: { section: () => {} },
      on: () => () => undefined,
      subagents: {
        getProvider: () => ({
          capabilities: { agentOptions: true, agentPreset: true, depthLimit: true },
        }),
        startActivation: async (spec: Record<string, unknown>) => {
          starts.push(spec)
          return {
            result: Promise.resolve({
              output: [{ type: 'text', text: '租赁建议' }],
              stopReason: 'completed',
            }),
            dispose: async () => {},
          }
        },
      },
    } as unknown as Context
    apply(ctx, { root: '', provider: 'spawn', divisions: DEFAULT_DIVISIONS, ...volatileConfig(settings) } as never)
    const remote = new AgencyAgentsRemote(ctx)
    const initial = await remote.getTeams()
    expect(initial.teams).toHaveLength(5)
    expect(Object.values(initial.nativeMembers ?? {})).toEqual(initial.teams.flatMap(group => group.members.map(member => member.expertSlug)))
    const catalog = await remote.getCatalog()
    for (const group of initial.teams) {
      for (const member of group.members) {
        expect(catalog.experts.some(expert => expert.slug === member.expertSlug && !expert.conflict)).toBe(true)
      }
    }
    const team = BUILTIN_TEAMS[0]
    const enabled = await remote.setTeamEnabled(team.id, true, initial.revision)
    expect(enabled.enabledExperts).toEqual(
      expect.arrayContaining(team.members.map((m) => m.expertSlug)),
    )
    const invoke = async (
      name: string,
      args: unknown,
      exec: unknown = { agent: {} },
    ) => {
      const result = (await tools.get(name)!.execute(args, exec)) as {
        report: string
      }
      return JSON.parse(result.report)
    }
    expect(await invoke('list_expert_teams', {})).toHaveLength(1)
    expect(await invoke('get_expert_team', { team: team.id })).toMatchObject({
      id: team.id,
      coordinator: expect.stringContaining('处理分歧'),
      collaboration: { preparation: expect.any(Array), reviewChecklist: expect.any(Array) },
    })
    const report = await invoke('summon_expert_team', {
      team: team.id,
      task: '评审当前需求的价值与实现边界',
    })
    expect(report.results).toHaveLength(3)
    expect(report.coverage).toMatchObject({ status: 'complete', completed: 3, total: 3 })
    expect(report.results.every((result: { ok: boolean }) => result.ok)).toBe(
      true,
    )
    expect(starts).toHaveLength(3)
    expect(starts.map(start => start.label)).toEqual(team.members.map(member => catalog.experts.find(expert => expert.slug === member.expertSlug)!.name))
    for (const start of starts) {
      expect(start.prompt).toEqual([{ type: 'text', text: expect.stringContaining('交接给主理人') }])
      const config = getSubagentConfig(start.childId as string)
      expect(config?.persona).toEqual(expect.any(String))
      expect(config?.toolFilter).toMatchObject({
        deny: expect.arrayContaining([
          'summon_expert_team',
          'summon_expert',
          'summon_experts',
        ]),
      })
    }
    await expect(
      invoke(
        'summon_expert_team',
        { team: team.id, task: '递归' },
        { agent: { session: { header: { parentSession: 'parent' } } } },
      ),
    ).rejects.toThrow('专家成员')
    await expect(
      remote.setTeamEnabled(team.id, false, initial.revision),
    ).rejects.toThrow()
    await remote.setTeamEnabled(team.id, false, enabled.revision)
    await expect(
      invoke('summon_expert_team', { team: team.id, task: '再次运行' }),
    ).rejects.toThrow('未启用')
    expect(starts).toHaveLength(3)
    const { id: _id, builtin: _builtin, ...draft } = team
    const before = await remote.getTeams()
    const custom = await remote.saveTeam({ ...draft, name: '自定义验收团', coordinatorMode: 'custom', coordinatorPrompt: '优先输出反证和待确认事项。' }, true, before.revision)
    const saved = custom.teams.find(group => !group.builtin)!
    const customReport = await invoke('summon_expert_team', { team: saved.id, task: '评审配置变更' })
    expect(customReport.coordinator).toBe('优先输出反证和待确认事项。')
    expect(customReport.results).toHaveLength(3)
    const deleted = await remote.deleteTeam(saved.id, custom.revision)
    expect(deleted.enabledExperts).toEqual(custom.enabledExperts)
    await expect(invoke('get_expert_team', { team: saved.id })).rejects.toThrow('未启用')
    const latest = await remote.getTeams()
    await remote.setTeamEnabled(team.id, true, latest.revision)
    const native: V2TeamService = {
      isEnabled: () => true,
      createTask: vi.fn(async () => ({ id: '1', revision: 1 })),
      getTask: () => ({}),
      listTasks: () => [],
      updateTask: vi.fn(async () => ({})),
    }
    const nativeSubagents: V2SubagentTeamRuntime = {
      startActivation: vi.fn(async (spec) => ({ childId: spec.childId ?? 'c-1', name: spec.name ?? 'ag' })),
      namesOf: () => ({ self: 'lead' }),
      rootOf: () => ({ id: 'root-1' }),
      listDescendants: async () => [],
      sendMessage: vi.fn(async () => ({})),
      interrupt: vi.fn(),
    }
    services.set('agentTeams', native)
    services.set('subagents', nativeSubagents)
    expect((await remote.getTeams()).engine).toMatchObject({ state: 'enabled', mode: 'native' })
    const notReady = await invoke('get_expert_team', { team: team.id })
    expect(notReady.engine).toMatchObject({ state: 'disabled', mode: 'subagent', recommendation: expect.stringContaining('开启') })
    const priorStarts = starts.length
    const nativeReport = await invoke('summon_expert_team', { team: team.id, task: '评审整体方案' }, {
      agent: { ctx: { tools: { get: () => ({}) } } }, signal: new AbortController().signal,
    })
    expect(nativeReport.engine).toMatchObject({ state: 'enabled', mode: 'native' })
    expect(nativeReport.dispatch.started).toBe(3)
    expect(nativeReport).not.toHaveProperty('coverage')
    expect(starts).toHaveLength(priorStarts)
    expect(nativeSubagents.startActivation).toHaveBeenCalledTimes(3)
  })

  it('Native Agent Team 模式生成的队友在 prompt 中强化防递归，并在 agent/created 时不再重复注入人格', async () => {
    const settings = new TestSettings(new Context())
    settings.register('locale', (value) => value)
    settings.restore({ 'agency-agents': { enabled: [] }, locale: { preference: 'zh' } })
    const services = new Map<string, unknown>()
    const tools = new Map<string, { execute(args: unknown, exec?: unknown): Promise<unknown> }>()
    const teamListeners: Array<(event: any) => any> = []
    const teammateCalls: Array<{ name: string; text: string }> = []
    const injectedSections: any[] = []
    const injectedRestrictions: any[] = []

    const native: V2TeamService = {
      isEnabled: () => true,
      createTask: vi.fn(async () => ({ id: '1', revision: 1 })),
      getTask: () => ({}),
      listTasks: () => [],
      updateTask: vi.fn(async () => ({})),
    }
    const nativeSubagents: V2SubagentTeamRuntime = {
      startActivation: vi.fn(async (spec) => {
        teammateCalls.push({ name: spec.name ?? 'ag', text: spec.prompt[0].text })
        // 模拟宿主底层创建 Agent 触发 agent/created
        const childCtx = {
          systemPrompt: {
            getSectionOrder: () => 100,
            section: (sec: any) => { injectedSections.push(sec) },
          },
          tools: {
            restrict: (filter: any) => { injectedRestrictions.push(filter) },
          },
        }
        const fakeAgent = { id: spec.childId ?? `teammate-${spec.name}`, mockName: spec.name, ctx: childCtx }
        for (const listener of teamListeners) {
          listener({ agent: fakeAgent, source: 'startup' })
        }
        return { childId: spec.childId ?? `teammate-${spec.name}`, name: spec.name ?? 'ag' }
      }),
      namesOf: vi.fn(() => {
        throw new Error('agent has no active runtime owner')
      }),
      rootOf: () => ({ id: 'root-1' }),
      listDescendants: async () => [],
      sendMessage: vi.fn(async () => ({})),
      interrupt: vi.fn(),
    }
    services.set('agentTeams', native)
    services.set('subagents', nativeSubagents)

    const ctx = {
      settings,
      effect: () => () => {},
      inject: (_deps: unknown, callback: (ctx: unknown) => void) => callback(ctx),
      reflect: { provide: (key: string, value: unknown) => services.set(key, value) },
      get: (key: string) => services.get(key),
      typert: { register: () => {} },
      tools: {
        register: (tool: { name: string; execute: (args: unknown, exec?: unknown) => Promise<unknown> }) =>
          tools.set(tool.name, tool),
      },
      systemPrompt: { section: () => {} },
      on: (event: string, cb: any) => {
        if (event === 'agent/created') teamListeners.push(cb)
        return () => {
          const idx = teamListeners.indexOf(cb)
          if (idx >= 0) teamListeners.splice(idx, 1)
        }
      },
      subagents: nativeSubagents,
    } as unknown as Context

    apply(ctx, { root: '', provider: 'spawn', divisions: DEFAULT_DIVISIONS, ...volatileConfig(settings) } as never)
    const remote = new AgencyAgentsRemote(ctx)
    const team = BUILTIN_TEAMS[0]
    const initial = await remote.getTeams()
    await remote.setTeamEnabled(team.id, true, initial.revision)

    const result = (await tools.get('summon_expert_team')!.execute(
      { team: team.id, task: 'Native 路径防递归与工具裁剪验证' },
      { agent: { ctx: { tools: { get: () => ({}) } } }, signal: new AbortController().signal },
    )) as { report: string }
    const report = JSON.parse(result.report)
    expect(report.engine).toMatchObject({ state: 'enabled', mode: 'native' })
    expect(report.dispatch.started).toBe(3)

    // 断言 1：队友收到的 prompt 明确包含严禁使用召唤工具的说明
    expect(teammateCalls).toHaveLength(3)
    for (const call of teammateCalls) {
      expect(call.text).toContain('严禁使用任何专家召唤工具')
    }

    // 断言 2：队友在 agent/created 时被注入 tools.restrict（严格裁掉 6 个全局召唤工具，坚决排除自身的 spawn_teammate）
    expect(injectedRestrictions).toHaveLength(3)
    for (const filter of injectedRestrictions) {
      expect(filter).toEqual({
        deny: ['summon_expert', 'summon_experts', 'list_experts', 'list_expert_teams', 'get_expert_team', 'summon_expert_team'],
      })
    }

    // 断言 3：队友的人设已完整且持久地嵌入首条任务 Prompt 中，不再重复叠加入易失的 systemPrompt.section 以免 Token 翻倍；
    // 即使宿主在 agent/created 阶段 namesOf 抛错（尚未建立 resident），凭 nativeTeammate 标记依然正确跳过
    expect(nativeSubagents.namesOf).toHaveBeenCalled()
    expect(injectedSections).toHaveLength(0)
  })

  it('队友 tools.restrict 遇到未知工具抛错时会被静默安全隔离，不向外中断创建广播', async () => {
    const settings = new TestSettings(new Context())
    settings.register('locale', (value) => value)
    settings.restore({ 'agency-agents': { enabled: [] }, locale: { preference: 'zh' } })
    const services = new Map<string, unknown>()
    const tools = new Map<string, { execute(args: unknown, exec?: unknown): Promise<unknown> }>()
    let createdListener: ((event: any) => any) | undefined

    const nativeSubagents: V2SubagentTeamRuntime = {
      startActivation: vi.fn(async (spec) => ({ childId: spec.childId ?? 'c-1', name: spec.name ?? 'ag' })),
      namesOf: (agent: any) => ({ self: agent?.mockName ?? 'lead' }),
      rootOf: () => ({ id: 'root-1' }),
      listDescendants: async () => [],
      sendMessage: vi.fn(async () => ({})),
      interrupt: vi.fn(),
    }
    services.set('subagents', nativeSubagents)

    const ctx = {
      settings,
      effect: () => () => {},
      inject: (_deps: unknown, callback: (ctx: unknown) => void) => callback(ctx),
      reflect: { provide: (key: string, value: unknown) => services.set(key, value) },
      get: (key: string) => services.get(key),
      typert: { register: () => {} },
      tools: {
        register: (tool: { name: string; execute: (args: unknown, exec?: unknown) => Promise<unknown> }) =>
          tools.set(tool.name, tool),
      },
      systemPrompt: { section: () => {} },
      on: (event: string, cb: any) => {
        if (event === 'agent/created') createdListener = cb
        return () => {}
      },
      subagents: nativeSubagents,
    } as unknown as Context

    apply(ctx, { root: '', provider: 'spawn', divisions: DEFAULT_DIVISIONS, ...volatileConfig(settings) } as never)
    expect(createdListener).toBeDefined()

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    // 模拟子代理的 tools.restrict 抛出类似于 unknown global tool 的异常
    const brokenChildCtx = {
      tools: {
        restrict: () => {
          throw new Error('tools.restrict() names unknown global tool "spawn_teammate"')
        },
      },
    }
    const fakeAgent = { id: 'child-err', mockName: 'agency-test-1234567890', ctx: brokenChildCtx }

    // 必须安全返回 undefined，绝不把异常抛出
    expect(() => createdListener!({ agent: fakeAgent, source: 'startup' })).not.toThrow()
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('[agency-agents] tools.restrict failed for agent %s:'),
      'child-err',
      expect.any(Error),
    )
    warnSpy.mockRestore()
  })

  it('验证 EXPERT_TOOL_DENY 在真实 dsh-tools 作用域下可成功 restrict 且阻断未知工具', async () => {
    const root = new Context()
    // 0.3.0+ 的 SessionProjectionRegistry 依赖 sessionData 服务；注入最小兼容桩，同时保持与 0.2.x 的向后兼容。
    if (!(root as any).sessionData) {
      root.provide('sessionData' as any, {
        register: () => Object.assign(() => {}, {
          then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) =>
            Promise.resolve({ stateOf: () => undefined, readerFor: () => () => undefined, dispose: async () => {} }).then(res, rej),
          catch: (rej: (e: unknown) => unknown) => Promise.resolve().catch(rej),
        }),
      })
    }
    await root.plugin(SessionProjectionRegistry as any).await()
    await root.plugin(SystemPrompt, {}).await()
    await root.plugin(ToolRuntime, {}).await()
    await new Promise((r) => setTimeout(r, 60))
    const box: Record<string, any> = {}
    // 冻结真实生产环境中注册在全局的工具名（独立字面量，不从 EXPERT_TOOL_DENY 派生，杜绝同义反复与假绿）
    const PRODUCTION_GLOBAL_TOOLS = [
      'summon_expert',
      'summon_experts',
      'list_experts',
      'list_expert_teams',
      'get_expert_team',
      'summon_expert_team',
      'read_file',
    ] as const
    await root
      .plugin({
        inject: ['tools', 'systemPrompt'],
        apply(c: any) {
          for (const name of PRODUCTION_GLOBAL_TOOLS) {
            c.tools.register(
              defineTool({
                name,
                description: name,
                parameters: {},
                output: { schema: { type: 'object', additionalProperties: false, properties: {} }, render: () => [] },
                execute: async () => ({}),
              }),
            )
          }
          const fakeTeammate = { id: 'agent-contract-check' }
          const scoped = createScope(c, fakeTeammate)
          box.teammate = scoped.ctx
          box.teammateAgent = fakeTeammate
          scoped.ctx.tools.register(
            defineTool({
              name: 'send_message',
              description: 'send_message',
              parameters: {},
              output: { schema: { type: 'object', additionalProperties: false, properties: {} }, render: () => [] },
              execute: async () => ({}),
            }),
          )
        },
      })
      .await()

    await new Promise((r) => setTimeout(r, 50))
    expect(box.teammate).toBeDefined()

    // 正向断言：生产常量中的 6 个工具执行 restrict 不抛错且不在其中混入 own 工具
    expect(EXPERT_TOOL_DENY).not.toContain('send_message')
    expect(() => {
      box.teammate.tools.restrict({ deny: [...EXPERT_TOOL_DENY] })
    }).not.toThrow()
    // 兼容 0.4.0-alpha.1+ (getRegistration)、0.2.3-alpha.3~0.3.0-rc.5 (registered) 与早期版本 (get)：验证 restrict 生效且未误伤 read_file / send_message
    const inspectTool = (name: string) =>
      typeof box.teammate.tools.getRegistration === 'function'
        ? box.teammate.tools.getRegistration(name, box.teammateAgent)
        : typeof box.teammate.tools.registered === 'function'
          ? box.teammate.tools.registered(name, box.teammateAgent)
          : box.teammate.tools.get(name, box.teammateAgent)
    for (const denied of EXPERT_TOOL_DENY) {
      expect(inspectTool(denied)).toBeUndefined()
    }
    expect(inspectTool('read_file')).toBeDefined()
    expect(inspectTool('send_message')).toBeDefined()

    // 哨兵断言：own 作用域工具不属于 inherited/global 工具，在 allow 校验中必须被真实 dsh-tools 拒绝
    expect(() => {
      box.teammate.tools.restrict({ allow: ['send_message'] })
    }).toThrow(/names unknown (?:global|inherited) tool "send_message"/)
  })

  it('受管专家子代理调用召唤工具会被 tools/pre-execute 门禁双重拦截', async () => {
    const tempHome = await mkdtemp(join(tmpdir(), 'aag-team-home-'))
    try {
      const settings = new TestSettings(new Context())
      settings.register('locale', (value) => value)
      settings.restore({ 'agency-agents': { enabled: ['engineering-code-reviewer'] }, locale: { preference: 'zh' } })
      const services = new Map<string, unknown>()
      const tools = new Map<string, { execute(args: unknown, exec?: unknown): Promise<unknown> }>()
      let preExecuteHook: ((exec: any, next: () => any) => Promise<any>) | undefined
      let createdListener: ((event: any) => any) | undefined
      let spawnedChildId: string | undefined

      const ctx = {
        settings,
        effect: () => () => {},
        inject: (_deps: unknown, callback: (ctx: unknown) => void) => callback(ctx),
        reflect: { provide: (key: string, value: unknown) => services.set(key, value) },
        get: (key: string) => key === 'profileContext' ? { home: tempHome } : services.get(key),
        typert: { register: () => {} },
        tools: {
          register: (tool: { name: string; execute: (args: unknown, exec?: unknown) => Promise<unknown> }) =>
            tools.set(tool.name, tool),
        },
        systemPrompt: { section: () => {} },
        on: (event: string, cb: any) => {
          if (event === 'tools/pre-execute') preExecuteHook = cb
          if (event === 'agent/created') createdListener = cb
          return () => {}
        },
        subagents: {
          getProvider: () => ({ capabilities: { depthLimit: true } }),
          startActivation: async (spec: any) => {
            spawnedChildId = spec.childId
            createdListener?.({ agent: { id: spec.childId, ctx: { tools: { restrict: () => {} } } }, source: 'startup' })
            return {
              childId: spec.childId,
              result: Promise.resolve({ output: [{ type: 'text', text: 'done' }], stopReason: 'completed' }),
              dispose: async () => {},
            }
          },
        },
      } as unknown as Context

      apply(ctx, { root: '', provider: 'spawn', divisions: DEFAULT_DIVISIONS, ...volatileConfig(settings) } as never)
      expect(preExecuteHook).toBeDefined()

      // 正常主会话执行召唤工具：放行
      const nextFn = vi.fn(async () => ({ kind: 'pass' }))
      const parentExec = { agent: { id: 'parent-session' }, name: 'summon_expert' }
      await expect(preExecuteHook!(parentExec, nextFn)).resolves.toEqual({ kind: 'pass' })
      expect(nextFn).toHaveBeenCalledTimes(1)

      // 启动一个专家子代理
      await tools.get('summon_expert')!.execute({ expert: '代码审查工程师', task: 'check' }, { agent: {} })
      expect(spawnedChildId).toBeDefined()

      // 该受管专家子代理在执行层尝试调用 summon_expert，pre-execute 拦截
      const childExec = { agent: { id: spawnedChildId }, name: 'summon_expert' }
      const blockedNext = vi.fn()
      const result = await preExecuteHook!(childExec, blockedNext)
      expect(result).toMatchObject({ kind: 'deny', reason: '专家成员不能继续召唤专家团。' })
      expect(blockedNext).not.toHaveBeenCalled()

      // 验证即使超过 256 次调用淘汰最老条目的人设配置，基于 managedSubagentIds 的门禁依然坚不可摧
      for (let i = 0; i < 260; i++) {
        await tools.get('summon_expert')!.execute({ expert: '代码审查工程师', task: `check-${i}` }, { agent: {} })
      }
      const overflowBlockedNext = vi.fn()
      const overflowResult = await preExecuteHook!(childExec, overflowBlockedNext)
      expect(overflowResult).toMatchObject({ kind: 'deny', reason: '专家成员不能继续召唤专家团。' })
      expect(overflowBlockedNext).not.toHaveBeenCalled()
    } finally {
      clearSubagentRegistryForTest()
      await rm(tempHome, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    }
  })

  it('子代理持久化注册表具备去重压缩与临时文件故障清理能力', async () => {
    const tempHome = await mkdtemp(join(tmpdir(), 'aag-reg-unit-'))
    try {
      const fakeCtx = { get: (name: string) => name === 'profileContext' ? { home: tempHome } : undefined } as unknown as Context
      clearSubagentRegistryForTest()
      const largePersona = 'A'.repeat(10000)
      for (let i = 0; i < 50; i++) {
        recordSubagentConfig(`child-${i}`, { slug: 'reviewer', persona: largePersona, toolFilter: { deny: ['summon_expert'] } }, fakeCtx)
      }
      flushSubagentRegistrySync(fakeCtx)
      const dataFile = join(tempHome, 'agency-subagents.json')
      const expertsFile = join(tempHome, 'agency-expert-personas.json')
      const raw = await readFile(dataFile, 'utf8')
      const parsed = JSON.parse(raw)
      const expertsDoc = JSON.parse(await readFile(expertsFile, 'utf8'))
      // 热文件只留引用：不带专家正文，体积与 persona 长度无关
      expect(parsed.version).toBe(2)
      expect(parsed.experts).toBeUndefined()
      expect(Object.keys(parsed.children)).toHaveLength(50)
      expect(raw.length).toBeLessThan(12000)
      // 冷文件按专家去重：50 次同一专家只存一份正文
      expect(Object.keys(expertsDoc.experts)).toEqual(['reviewer'])
      expect(expertsDoc.experts.reviewer).toBe(largePersona)

      // 验证跨进程重启恢复
      clearSubagentRegistryForTest()
      initSubagentRegistry(fakeCtx)
      expect(getSubagentConfig('child-0')?.persona).toBe(largePersona)

      // 128 个「不同」专家：热文件必须仍然很小（这是本轮修掉的写放大残留）
      clearSubagentRegistryForTest()
      for (let i = 0; i < 128; i++) {
        recordSubagentConfig(`distinct-${i}`, { slug: `expert-${i}`, persona: largePersona }, fakeCtx)
      }
      flushSubagentRegistrySync(fakeCtx)
      const distinctRaw = await readFile(dataFile, 'utf8')
      expect(distinctRaw.length).toBeLessThan(30000)
      expect(Object.keys(JSON.parse(distinctRaw).children)).toHaveLength(128)

      // 验证写入失败时临时文件绝不残留
      const badDir = join(tempHome, 'fail-target')
      await mkdir(badDir, { recursive: true })
      const badCtx = { get: (name: string) => name === 'profileContext' ? { home: badDir } : undefined } as unknown as Context
      // 把同名路径创建为非空目录，使得 renameSync 必定失败
      await mkdir(join(badDir, 'agency-subagents.json'), { recursive: true })
      await writeFile(join(badDir, 'agency-subagents.json', 'blocker.txt'), 'block', 'utf8')
      recordSubagentConfig('child-fail', { persona: 'test' }, badCtx)
      flushSubagentRegistrySync(badCtx)
      const badDirFiles = await readdir(badDir)
      const tmpFiles = badDirFiles.filter(f => f.endsWith('.tmp'))
      expect(tmpFiles).toHaveLength(0)
    } finally {
      clearSubagentRegistryForTest()
      await rm(tempHome, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    }
  })

  it('冷文件写入失败时以内联正文兜底，重启后仍能恢复专家人格', async () => {
    const tempHome = await mkdtemp(join(tmpdir(), 'aag-reg-fallback-'))
    try {
      const ctx = { get: (name: string) => name === 'profileContext' ? { home: tempHome } : undefined } as unknown as Context
      clearSubagentRegistryForTest()
      // 冷文件路径做成非空目录：冷写必失败，热写仍然成功
      await mkdir(join(tempHome, 'agency-expert-personas.json'), { recursive: true })
      await writeFile(join(tempHome, 'agency-expert-personas.json', 'blocker.txt'), 'block', 'utf8')
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      recordSubagentConfig('child-fallback', { slug: 'reviewer', persona: 'FALLBACK-PERSONA', toolFilter: { deny: ['summon_expert'] } }, ctx)
      flushSubagentRegistrySync(ctx)
      warn.mockRestore()

      // 热文件必须内联正文，杜绝「热有引用、冷无正文」
      const hot = JSON.parse(await readFile(join(tempHome, 'agency-subagents.json'), 'utf8'))
      expect(hot.experts?.reviewer).toBe('FALLBACK-PERSONA')

      // 现场仍不可写时重启：人格依然要能恢复
      clearSubagentRegistryForTest()
      const quiet = vi.spyOn(console, 'warn').mockImplementation(() => {})
      initSubagentRegistry(ctx)
      quiet.mockRestore()
      expect(getSubagentConfig('child-fallback')?.persona).toBe('FALLBACK-PERSONA')
      expect(getSubagentConfig('child-fallback')?.toolFilter).toEqual({ deny: ['summon_expert'] })
    } finally {
      clearSubagentRegistryForTest()
      await rm(tempHome, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    }
  })

  it('原生队友的 nativeTeammate 标记落盘保存并在重启后完整恢复', async () => {
    const tempHome = await mkdtemp(join(tmpdir(), 'aag-reg-teammate-'))
    try {
      const ctx = { get: (name: string) => name === 'profileContext' ? { home: tempHome } : undefined } as unknown as Context
      clearSubagentRegistryForTest()
      recordSubagentConfig('teammate-1', {
        slug: 'engineering-code-reviewer',
        persona: 'PERSONA-REVIEWER',
        toolFilter: { deny: ['summon_expert'] },
        nativeTeammate: true,
      }, ctx)
      recordSubagentConfig('expert-1', {
        slug: 'engineering-code-reviewer',
        persona: 'PERSONA-EXPERT',
        toolFilter: { deny: ['summon_expert'] },
      }, ctx)
      flushSubagentRegistrySync(ctx)

      const hot = JSON.parse(await readFile(join(tempHome, 'agency-subagents.json'), 'utf8'))
      expect(hot.children['teammate-1']?.nativeTeammate).toBe(true)
      expect(hot.children['expert-1']?.nativeTeammate).toBeUndefined()

      clearSubagentRegistryForTest()
      initSubagentRegistry(ctx)

      const restoredTeammate = getSubagentConfig('teammate-1')
      expect(restoredTeammate?.nativeTeammate).toBe(true)
      expect(restoredTeammate?.slug).toBe('engineering-code-reviewer')

      const restoredExpert = getSubagentConfig('expert-1')
      expect(restoredExpert?.nativeTeammate).toBeUndefined()
      expect(restoredExpert?.slug).toBe('engineering-code-reviewer')
    } finally {
      clearSubagentRegistryForTest()
      await rm(tempHome, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    }
  })

  it('热文件损坏时不清空冷文件正文', async () => {
    const tempHome = await mkdtemp(join(tmpdir(), 'aag-reg-corrupt-'))
    try {
      const ctx = { get: (name: string) => name === 'profileContext' ? { home: tempHome } : undefined } as unknown as Context
      clearSubagentRegistryForTest()
      await writeFile(join(tempHome, 'agency-expert-personas.json'),
        JSON.stringify({ version: 1, experts: { a: 'PA', b: 'PB', c: 'PC' } }), 'utf8')
      await writeFile(join(tempHome, 'agency-subagents.json'), '{"version":2,"children":{"x":', 'utf8')
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      initSubagentRegistry(ctx)
      recordSubagentConfig('new-child', { slug: 'd', persona: 'PD' }, ctx)
      flushSubagentRegistrySync(ctx)
      warn.mockRestore()

      const cold = JSON.parse(await readFile(join(tempHome, 'agency-expert-personas.json'), 'utf8'))
      expect(Object.keys(cold.experts).sort()).toEqual(['a', 'b', 'c', 'd'])
    } finally {
      clearSubagentRegistryForTest()
      await rm(tempHome, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    }
  })

  it('门禁 id 清单独立落盘：超出 128 条配置上限的子代理重启后仍受递归门禁保护', async () => {
    const tempHome = await mkdtemp(join(tmpdir(), 'aag-reg-ids-'))
    try {
      const ctx = { get: (name: string) => name === 'profileContext' ? { home: tempHome } : undefined } as unknown as Context
      clearSubagentRegistryForTest()
      for (let i = 0; i < 130; i++) recordSubagentConfig(`c-${i}`, { slug: `expert-${i % 4}`, persona: 'P' }, ctx)
      flushSubagentRegistrySync(ctx)
      const idDoc = JSON.parse(await readFile(join(tempHome, 'agency-subagent-ids.json'), 'utf8'))
      expect(idDoc.ids).toHaveLength(130)

      // 重启：配置条目按 128 上限淘汰，但门禁身份必须完整保留
      clearSubagentRegistryForTest()
      initSubagentRegistry(ctx)
      expect(getSubagentConfig('c-0')).toBeUndefined()
      expect(isManagedSubagentId('c-0')).toBe(true)
      expect(isManagedSubagentId('c-129')).toBe(true)
    } finally {
      clearSubagentRegistryForTest()
      await rm(tempHome, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    }
  })

  it('召唤失败不会留下幻影子代理记录', async () => {
    const tempHome = await mkdtemp(join(tmpdir(), 'aag-reg-fail-'))
    try {
      clearSubagentRegistryForTest()
      const settings = new TestSettings(new Context())
      settings.register('locale', (value) => value)
      settings.restore({ 'agency-agents': { enabled: ['engineering-code-reviewer'] }, locale: { preference: 'zh' } })
      const services = new Map<string, unknown>()
      const tools = new Map<string, { execute(args: unknown, exec?: unknown): Promise<unknown> }>()
      const ctx = {
        settings,
        effect: () => () => {},
        inject: (_deps: unknown, callback: (ctx: unknown) => void) => callback(ctx),
        reflect: { provide: (key: string, value: unknown) => services.set(key, value) },
        get: (key: string) => key === 'profileContext' ? { home: tempHome } : services.get(key),
        typert: { register: () => {} },
        tools: { register: (tool: { name: string; execute: (args: unknown, exec?: unknown) => Promise<unknown> }) => tools.set(tool.name, tool) },
        systemPrompt: { section: () => {} },
        on: () => () => {},
        subagents: {
          getProvider: () => ({ capabilities: { depthLimit: true } }),
          startActivation: async () => { throw new Error('spawn failed') },
        },
      } as unknown as Context

      apply(ctx, { root: '', provider: 'spawn', divisions: DEFAULT_DIVISIONS, ...volatileConfig(settings) } as never)
      await expect(
        tools.get('summon_expert')!.execute({ expert: '代码审查工程师', task: 'check' }, { agent: {} }),
      ).rejects.toThrow('spawn failed')

      flushSubagentRegistrySync(ctx)
      const hot = JSON.parse(await readFile(join(tempHome, 'agency-subagents.json'), 'utf8'))
      expect(Object.keys(hot.children)).toHaveLength(0)
    } finally {
      clearSubagentRegistryForTest()
      await rm(tempHome, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    }
  })

  it('达到上限淘汰时遵循 updatedAt 的真正 LRU 规则，保护近期被复用的老条目', async () => {
    const tempHome = await mkdtemp(join(tmpdir(), 'aag-reg-lru-'))
    try {
      const ctx = { get: (name: string) => name === 'profileContext' ? { home: tempHome } : undefined } as unknown as Context
      clearSubagentRegistryForTest()
      // 先插入 50 条
      for (let i = 0; i < 50; i++) {
        recordSubagentConfig(`child-${i}`, { slug: `expert-${i % 4}`, persona: 'P' }, ctx)
      }
      // 将 child-5 进行复用更新，此时 size 为 50 未满，Map 顺序中 child-5 不会重新追加到末尾
      recordSubagentConfig('child-5', { slug: 'expert-renewed', persona: 'P-NEW' }, ctx)
      // 继续填充至 128 条满容
      for (let i = 50; i < 128; i++) {
        recordSubagentConfig(`child-${i}`, { slug: `expert-${i % 4}`, persona: 'P' }, ctx)
      }
      // 再连续插入两条新记录，触发淘汰
      // 按照真正的 LRU：child-0、child-1 应该被淘汰，而更新过、时间更晚的 child-5 必须留存
      recordSubagentConfig('child-128', { slug: 'expert-new1', persona: 'P' }, ctx)
      recordSubagentConfig('child-129', { slug: 'expert-new2', persona: 'P' }, ctx)
      flushSubagentRegistrySync(ctx)

      expect(getSubagentConfig('child-5')).toBeDefined()
      expect(getSubagentConfig('child-5')?.slug).toBe('expert-renewed')
      expect(getSubagentConfig('child-0')).toBeUndefined()
      expect(getSubagentConfig('child-1')).toBeUndefined()
    } finally {
      clearSubagentRegistryForTest()
      await rm(tempHome, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    }
  })

  it('热文件损坏解析失败时备份为 .corrupt 文件，防止后续写回造成排查现场丢失', async () => {
    const tempHome = await mkdtemp(join(tmpdir(), 'aag-reg-corrupt-backup-'))
    try {
      const ctx = { get: (name: string) => name === 'profileContext' ? { home: tempHome } : undefined } as unknown as Context
      clearSubagentRegistryForTest()
      const corruptData = '{"version":2,"children": INVALID_JSON_BROKEN'
      await writeFile(join(tempHome, 'agency-subagents.json'), corruptData, 'utf8')
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      initSubagentRegistry(ctx)
      warn.mockRestore()

      const corruptBackup = join(tempHome, 'agency-subagents.json.corrupt')
      const exists = await readFile(corruptBackup, 'utf8').then(() => true).catch(() => false)
      expect(exists).toBe(true)
      const content = await readFile(corruptBackup, 'utf8')
      expect(content).toBe(corruptData)
    } finally {
      clearSubagentRegistryForTest()
      await rm(tempHome, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    }
  })

  it('summon_expert_team 在普通与原生模式均支持团队默认与 member_models 覆盖，前置失败时不建任务板也不启动任何成员', async () => {
    const product = BUILTIN_TEAMS[0]
    const setupTeam = (mode: 'subagent' | 'native', existingPaths: string[] = []) => {
      const settings = new TestSettings(new Context())
      settings.register('locale', (value) => value)
      settings.restore({
        'agency-agents': { enabled: product.members.map(m => m.expertSlug), enabledTeams: [product.id] },
        locale: { preference: 'zh' },
      })
      const services = new Map<string, unknown>()
      const tools = new Map<string, ToolDefinition>()
      const promptSections = new Map<string, (context: unknown) => string>()
      const standardStarts = vi.fn(async (_spec: Record<string, unknown>) => ({
        result: Promise.resolve({ output: [{ type: 'text', text: '普通结果' }], stopReason: 'completed' }),
        dispose: async () => {},
      }))
      const nativeStarts = vi.fn(async (spec: { childId?: string; name?: string }) => ({
        childId: spec.childId ?? 'c-1',
        name: spec.name ?? 'm-1',
      }))
      const nativeSend = vi.fn(async () => ({}))
      const createTask = vi.fn(async () => ({ id: 't-1', revision: 1 }))

      services.set('subagentModelSelection', {
        allowedRoutes: () => [
          { provider: 'deepseek', model: 'deepseek-chat' },
          { provider: 'anthropic', model: 'claude-sonnet-4' },
        ],
      })
      services.set('llm', {
        resolveCallConfig: vi.fn(async (cfg: Record<string, unknown>) => cfg),
      })
      const spawnProvider = { capabilities: { agentOptions: true, depthLimit: true }, continuable: true, inheritsParentContext: false } as const
      if (mode === 'native') {
        services.set('agentTeams', {
          isEnabled: () => true,
          createTask,
          getTask: () => ({}),
          listTasks: () => [],
          updateTask: async () => ({}),
        } satisfies V2TeamService)
        services.set('subagents', {
          startActivation: nativeStarts,
          namesOf: () => ({ self: 'lead' }),
          rootOf: () => ({ id: 'root-1' }),
          listDescendants: async () => existingPaths.map((p, idx) => ({ id: `exist-${idx}`, mode: 'continuable', path: p })),
          sendMessage: nativeSend,
          interrupt: () => {},
          getProvider: () => spawnProvider,
        } satisfies V2SubagentTeamRuntime & { getProvider: () => unknown })
      }
      const ctx = {
        settings,
        effect: () => () => {},
        on: () => () => {},
        inject: (_deps: unknown, cb: (c: unknown) => void) => cb(ctx),
        reflect: { provide: (k: string, v: unknown) => services.set(k, v) },
        get: (k: string) => services.get(k),
        typert: { register: () => {} },
        systemPrompt: { section: ({ name, text }: { name: string; text: (c: unknown) => string }) => promptSections.set(name, text) },
        tools: {
          register: (tool: ToolDefinition) => tools.set(tool.name, tool),
          get: (name: string) => (name === 'list_subagent_models' ? { name } : tools.get(name)),
        },
        subagents: {
          getProvider: () => spawnProvider,
          startActivation: standardStarts,
        },
      } as unknown as Context
      apply(ctx, { root: '', provider: 'spawn', divisions: DEFAULT_DIVISIONS, ...volatileConfig(settings) } as never)
      const agent = {
        options: { provider: 'kimi', model: 'kimi-k3-pro' },
        ctx: { tools: { get: () => ({}) } },
      }
      return { tools, promptSections, standardStarts, nativeStarts, nativeSend, createTask, agent }
    }

    // 1. 普通模式：团队默认 + member_models 覆盖
    const sub = setupTeam('subagent')
    const subTool = sub.tools.get('summon_expert_team')!
    const firstSlug = product.members[0]!.expertSlug
    const subOut = JSON.parse((await subTool.execute({
      team: product.id,
      task: '评审方案',
      provider: 'deepseek',
      model: 'deepseek-chat',
      member_models: [{ expert: firstSlug, provider: 'anthropic', model: 'claude-sonnet-4', reasoning_effort: 'high' }],
    }, { agent: sub.agent, signal: new AbortController().signal } as never) as { report: string }).report)

    expect(subOut.engine.mode).toBe('subagent')
    expect(sub.standardStarts).toHaveBeenCalledTimes(product.members.length)
    const calledOptions = sub.standardStarts.mock.calls.map(([spec]) => spec.agentOptions)
    expect(calledOptions).toContainEqual({ provider: 'anthropic', model: 'claude-sonnet-4', reasoningEffort: 'high' })
    expect(calledOptions.filter(opt => (opt as { model?: string } | undefined)?.model === 'deepseek-chat')).toHaveLength(product.members.length - 1)

    // 2. 原生模式前置拦截：未授权模型不得建任务或启动成员
    const nat = setupTeam('native')
    const natTool = nat.tools.get('summon_expert_team')!
    await expect(natTool.execute({
      team: product.id,
      task: '评审方案',
      provider: 'openai',
      model: 'gpt-5',
    }, { agent: nat.agent, signal: new AbortController().signal } as never)).rejects.toThrow(/list_subagent_models/)
    expect(nat.createTask).not.toHaveBeenCalled()
    expect(nat.nativeStarts).not.toHaveBeenCalled()

    // 3. 原生模式首次创建透传 agentOptions
    const natOk = JSON.parse((await natTool.execute({
      team: product.id,
      task: '评审方案',
      provider: 'deepseek',
      model: 'deepseek-chat',
      member_models: [{ expert: firstSlug, provider: 'anthropic', model: 'claude-sonnet-4' }],
    }, { agent: nat.agent, signal: new AbortController().signal } as never) as { report: string }).report)
    expect(natOk.engine.mode).toBe('native')
    expect(nat.nativeStarts).toHaveBeenCalledTimes(product.members.length)
    expect(nat.nativeStarts.mock.calls.map(([spec]) => (spec as unknown as { agentOptions?: unknown }).agentOptions)).toContainEqual({
      provider: 'anthropic',
      model: 'claude-sonnet-4',
    })

    // 4. 原生模式二次唤醒既有 continuable 队友且显式指定模型：宽松放行并在 dispatch.members 附加 note
    const { nativeV2TeamMemberName } = await import('./team-engine.js')
    const existingName = nativeV2TeamMemberName(product.id, firstSlug)
    const natReuse = setupTeam('native', [existingName])
    const natReuseTool = natReuse.tools.get('summon_expert_team')!
    const reuseOut = JSON.parse((await natReuseTool.execute({
      team: product.id,
      task: '继续评审',
      provider: 'deepseek',
      model: 'deepseek-chat',
    }, { agent: natReuse.agent, signal: new AbortController().signal } as never) as { report: string }).report)

    expect(natReuse.nativeSend).toHaveBeenCalledTimes(1)
    expect(natReuse.nativeStarts).toHaveBeenCalledTimes(product.members.length - 1)
    const reusedMember = reuseOut.dispatch.members.find((m: { slug: string }) => m.slug === firstSlug)
    expect(reusedMember.status).toBe('started')
    expect(reusedMember.note).toContain('创建时模型')

    // 5. agency:teams 动态提示词联动
    expect(natReuse.promptSections.get('agency:teams')!({ agent: natReuse.agent })).toContain('list_subagent_models')
    expect(natReuse.promptSections.get('agency:teams')!({})).not.toContain('list_subagent_models')
  })

  it('summon_expert_team 未显式传模时在普通与原生模式均回退宿主 defaultRoute() 并支持 member_models 覆盖', async () => {
    const product = BUILTIN_TEAMS[0]
    const setupWithDefault = (mode: 'subagent' | 'native', existingPaths: string[] = [], liveRoute = { provider: 'deepseek', model: 'deepseek-chat' }) => {
      const settings = new TestSettings(new Context())
      settings.register('locale', (value) => value)
      settings.restore({
        'agency-agents': { enabled: product.members.map(m => m.expertSlug), enabledTeams: [product.id] },
        locale: { preference: 'zh' },
      })
      const services = new Map<string, unknown>()
      const tools = new Map<string, ToolDefinition>()
      const resolveCallConfig = vi.fn(async (cfg: Record<string, unknown>) => cfg)
      const standardStarts = vi.fn(async (_spec: Record<string, unknown>) => ({
        result: Promise.resolve({ output: [{ type: 'text', text: '普通结果' }], stopReason: 'completed' }),
        dispose: async () => {},
      }))
      const nativeStarts = vi.fn(async (spec: { childId?: string; name?: string }) => ({
        childId: spec.childId ?? 'c-1',
        name: spec.name ?? 'm-1',
      }))
      const nativeSend = vi.fn(async () => ({}))
      const createTask = vi.fn(async () => ({ id: 't-1', revision: 1 }))

      services.set('subagentModelSelection', {
        allowedRoutes: () => [{ provider: 'anthropic', model: 'claude-sonnet-4' }],
        defaultRoute: () => ({ provider: 'deepseek', model: 'deepseek-chat' }),
      })
      services.set('llm', { resolveCallConfig })
      const spawnProvider = { capabilities: { agentOptions: true, depthLimit: true }, continuable: true, inheritsParentContext: false } as const
      if (mode === 'native') {
        services.set('agentTeams', {
          isEnabled: () => true,
          createTask,
          getTask: () => ({}),
          listTasks: () => [],
          updateTask: async () => ({}),
        } satisfies V2TeamService)
        services.set('subagents', {
          startActivation: nativeStarts,
          namesOf: () => ({ self: 'lead' }),
          rootOf: () => ({ id: 'root-1' }),
          listDescendants: async () => existingPaths.map((p, idx) => ({ id: `exist-${idx}`, mode: 'continuable', path: p })),
          sendMessage: nativeSend,
          interrupt: () => {},
          getProvider: () => spawnProvider,
        } satisfies V2SubagentTeamRuntime & { getProvider: () => unknown })
        services.set('agents', {
          get: () => ({ status: 'idle', options: liveRoute }),
        })
      }
      const ctx = {
        settings,
        effect: () => () => {},
        on: () => () => {},
        inject: (_deps: unknown, cb: (c: unknown) => void) => cb(ctx),
        reflect: { provide: (k: string, v: unknown) => services.set(k, v) },
        get: (k: string) => services.get(k),
        typert: { register: () => {} },
        systemPrompt: { section: () => {} },
        tools: {
          register: (tool: ToolDefinition) => tools.set(tool.name, tool),
          get: () => undefined,
        },
        subagents: {
          getProvider: () => spawnProvider,
          startActivation: standardStarts,
        },
      } as unknown as Context
      apply(ctx, { root: '', provider: 'spawn', divisions: DEFAULT_DIVISIONS, ...volatileConfig(settings) } as never)
      const agent = {
        options: { provider: 'deepseek', model: 'deepseek-reasoner', reasoningEffort: 'high' },
        ctx: { tools: { get: () => (mode === 'native' ? {} : undefined) } },
      }
      return { tools, standardStarts, nativeStarts, nativeSend, resolveCallConfig, agent }
    }

    // 1. 普通模式全员走宿主 defaultRoute，共享单次 resolveCallConfig
    const sub = setupWithDefault('subagent')
    const subTool = sub.tools.get('summon_expert_team')!
    await subTool.execute({ team: product.id, task: '评审方案' }, { agent: sub.agent, signal: new AbortController().signal } as never)
    expect(sub.resolveCallConfig).toHaveBeenCalledTimes(1)
    expect(sub.standardStarts).toHaveBeenCalledTimes(product.members.length)
    expect(sub.standardStarts.mock.calls.every(([spec]) => {
      const opts = spec.agentOptions as { provider?: string; model?: string } | undefined
      return opts?.provider === 'deepseek' && opts?.model === 'deepseek-chat'
    })).toBe(true)

    // 2. 原生模式新建成员时部分走 defaultRoute，部分走 member_models 覆盖
    const nat = setupWithDefault('native')
    const natTool = nat.tools.get('summon_expert_team')!
    const firstSlug = product.members[0]!.expertSlug
    await natTool.execute({
      team: product.id,
      task: '评审方案',
      member_models: [{ expert: firstSlug, provider: 'anthropic', model: 'claude-sonnet-4' }],
    }, { agent: nat.agent, signal: new AbortController().signal } as never)
    expect(nat.resolveCallConfig).toHaveBeenCalledTimes(2)
    const startedOpts = nat.nativeStarts.mock.calls.map(([spec]) => (spec as unknown as { agentOptions?: { provider?: string; model?: string } }).agentOptions)
    expect(startedOpts).toContainEqual({ provider: 'anthropic', model: 'claude-sonnet-4' })
    expect(startedOpts.filter(opt => opt?.model === 'deepseek-chat')).toHaveLength(product.members.length - 1)

    // 3. 原生模式复用同路由既有队友时不误报模型未生效 note
    const { nativeV2TeamMemberName } = await import('./team-engine.js')
    const existingName = nativeV2TeamMemberName(product.id, firstSlug)
    const natSame = setupWithDefault('native', [existingName], { provider: 'deepseek', model: 'deepseek-chat' })
    const sameOut = JSON.parse((await natSame.tools.get('summon_expert_team')!.execute({
      team: product.id,
      task: '继续评审',
    }, { agent: natSame.agent, signal: new AbortController().signal } as never) as { report: string }).report)
    const reusedMember = sameOut.dispatch.members.find((m: { slug: string }) => m.slug === firstSlug)
    expect(reusedMember.status).toBe('started')
    expect(reusedMember.note).toBeUndefined()
  })
})
