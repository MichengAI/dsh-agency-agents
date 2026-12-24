import { describe, expect, it, vi } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import type { AgentOptions } from '@deepseek-ai/dsh-agent'
import {
  hasRouteDiscoveryTool,
  mergeBatchExpertModelRequest,
  mergeTeamMemberModelRequest,
  readParentAgentOptions,
  resolveChildModelOptions,
  resolveTeamMemberModels,
  type ModelSelectionContext,
} from './model-selection.js'

function createFakeContext(options: {
  capabilities?: { agentOptions?: boolean; depthLimit?: boolean }
  providerObject?: Record<string, unknown>
  allowedRoutes?: () => Array<{ provider: string; model: string }> | undefined
  defaultRoute?: () => { provider: string; model: string } | undefined
  legacyCurrent?: () => unknown
  resolveCallConfig?: (config: Record<string, unknown>, signal?: AbortSignal) => Promise<Record<string, unknown>>
  routeDiscoveryVisible?: boolean
} = {}) {
  const provider = options.providerObject ?? {
    name: 'spawn',
    capabilities: options.capabilities ?? { agentOptions: true, depthLimit: true },
  }
  const resolveCallConfig = vi.fn(options.resolveCallConfig ?? (async (config) => config))
  const currentMock = vi.fn(options.legacyCurrent ?? (() => {
    throw new Error('private current() must not be called')
  }))
  const hasSelectionService = options.allowedRoutes !== undefined
    || options.defaultRoute !== undefined
    || options.legacyCurrent !== undefined
  const subagentModelSelection = hasSelectionService
    ? {
        ...(options.allowedRoutes === undefined ? {} : { allowedRoutes: vi.fn(options.allowedRoutes) }),
        ...(options.defaultRoute === undefined ? {} : { defaultRoute: vi.fn(options.defaultRoute) }),
        current: currentMock,
      }
    : undefined

  const ctx = {
    subagents: {
      getProvider: vi.fn(() => provider),
    },
    tools: {
      get: vi.fn((name: string) => (name === 'list_subagent_models' && options.routeDiscoveryVisible ? { name } : undefined)),
    },
    get: vi.fn((service: string) => {
      if (service === 'llm') return { resolveCallConfig }
      if (service === 'subagentModelSelection') return subagentModelSelection
      return undefined
    }),
  } as unknown as ModelSelectionContext & Context

  return { ctx, provider, resolveCallConfig, currentMock, subagentModelSelection }
}

function createFakeAgent(options: {
  provider?: string
  model?: string
  reasoningEffort?: AgentOptions['reasoningEffort']
  headerConfig?: { provider: string; model: string; reasoningEffort?: AgentOptions['reasoningEffort'] }
  sessionEvents?: Array<{ type: string; data?: unknown }>
} = {}) {
  const events = options.sessionEvents ?? []
  return {
    options: {
      ...(options.provider === undefined ? {} : { provider: options.provider }),
      ...(options.model === undefined ? {} : { model: options.model }),
      ...(options.reasoningEffort === undefined ? {} : { reasoningEffort: options.reasoningEffort }),
    },
    session: {
      requestHeader: () => (options.headerConfig === undefined ? undefined : { config: options.headerConfig }),
      seq: events.length,
      eventAt: (seq: number) => events[seq],
    },
  }
}

describe('子代理独立模型解析与跨版本白名单校验', () => {
  it('省略全部模型字段且未配置默认模型时走零侵入快速路径，不触碰 llm 与白名单服务', async () => {
    const allowedRoutes = vi.fn(() => [{ provider: 'deepseek', model: 'deepseek-chat' }])
    const { ctx, resolveCallConfig, currentMock } = createFakeContext({
      capabilities: { agentOptions: false },
      allowedRoutes,
    })
    const bareAgent = {}

    await expect(resolveChildModelOptions({
      ctx,
      providerName: 'spawn',
      agent: bareAgent,
      request: { provider: '', model: '   ', reasoning_effort: '' },
      locale: 'zh',
    })).resolves.toBeUndefined()

    await expect(resolveChildModelOptions({
      ctx,
      providerName: 'spawn',
      agent: bareAgent,
      request: {},
      locale: 'en',
    })).resolves.toBeUndefined()

    expect(resolveCallConfig).not.toHaveBeenCalled()
    expect(allowedRoutes).not.toHaveBeenCalled()
    expect(currentMock).not.toHaveBeenCalled()
    expect((ctx.get as ReturnType<typeof vi.fn>)).not.toHaveBeenCalledWith('llm', expect.anything())
  })

  it('provider 与 model 必须成对传入，且单独传 reasoning_effort 会被拒绝', async () => {
    const { ctx } = createFakeContext({ routeDiscoveryVisible: true })
    const agent = createFakeAgent({ provider: 'kimi', model: 'kimi-k3-pro' })

    await expect(resolveChildModelOptions({
      ctx,
      providerName: 'spawn',
      agent,
      request: { provider: 'deepseek' },
      locale: 'zh',
    })).rejects.toThrow(/list_subagent_models/)

    await expect(resolveChildModelOptions({
      ctx,
      providerName: 'spawn',
      agent,
      request: { model: 'deepseek-chat' },
      locale: 'en',
    })).rejects.toThrow(/provider.*model/i)

    await expect(resolveChildModelOptions({
      ctx,
      providerName: 'spawn',
      agent,
      request: { reasoning_effort: 'low' },
      locale: 'en',
    })).rejects.toThrow(/reasoning_effort/i)
  })

  it('list_subagent_models 不可见时，报错不会引导模型去调用不存在的工具', async () => {
    const { ctx } = createFakeContext({ routeDiscoveryVisible: false })
    const agent = createFakeAgent({ provider: 'kimi', model: 'kimi-k3-pro' })

    const err = await resolveChildModelOptions({
      ctx,
      providerName: 'spawn',
      agent,
      request: { provider: 'deepseek', model: 'deepseek-chat' },
      locale: 'zh',
    }).catch((e: Error) => e)

    expect(err).toBeInstanceOf(Error)
    if (!(err instanceof Error)) throw new Error('expected error')
    expect(err.message).not.toContain('list_subagent_models')
  })

  it('provider 不支持 capabilities.agentOptions 时拒绝显式选模', async () => {
    const { ctx } = createFakeContext({ capabilities: { agentOptions: false } })
    const agent = createFakeAgent({ provider: 'kimi', model: 'kimi-k3-pro' })

    await expect(resolveChildModelOptions({
      ctx,
      providerName: 'spawn',
      agent,
      request: { provider: 'kimi', model: 'kimi-k3-pro' },
      locale: 'zh',
    })).rejects.toThrow(/agentOptions/i)
  })

  it('DSH 0.2.3-alpha.2+ 通过 allowedRoutes() 校验白名单，并在切模型时不继承父 reasoningEffort', async () => {
    const { ctx, resolveCallConfig } = createFakeContext({
      allowedRoutes: () => [{ provider: 'deepseek', model: 'deepseek-chat' }],
      routeDiscoveryVisible: true,
    })
    const agent = createFakeAgent({
      provider: 'kimi',
      model: 'kimi-k3-pro',
      reasoningEffort: 'high' as AgentOptions['reasoningEffort'],
    })

    const resolved = await resolveChildModelOptions({
      ctx,
      providerName: 'spawn',
      agent,
      request: { provider: 'deepseek', model: 'deepseek-chat' },
      locale: 'zh',
    })

    expect(resolved).toEqual({
      provider: 'deepseek',
      model: 'deepseek-chat',
    })
    expect('reasoningEffort' in resolved!).toBe(false)
    expect(resolveCallConfig).toHaveBeenCalledWith({
      provider: 'deepseek',
      model: 'deepseek-chat',
    }, undefined)

    await expect(resolveChildModelOptions({
      ctx,
      providerName: 'spawn',
      agent,
      request: { provider: 'openai', model: 'gpt-5' },
      locale: 'en',
    })).rejects.toThrow(/list_subagent_models/)
  })

  it('允许在白名单关闭时仅变更当前父会话路线的 reasoning_effort', async () => {
    const { ctx, resolveCallConfig } = createFakeContext({
      allowedRoutes: () => undefined,
    })
    const agent = createFakeAgent({
      provider: 'kimi',
      model: 'kimi-k3-pro',
      headerConfig: { provider: 'deepseek', model: 'deepseek-reasoner', reasoningEffort: 'high' as AgentOptions['reasoningEffort'] },
    })

    expect(readParentAgentOptions(agent)).toEqual({
      provider: 'deepseek',
      model: 'deepseek-reasoner',
      reasoningEffort: 'high',
    })

    const resolved = await resolveChildModelOptions({
      ctx,
      providerName: 'spawn',
      agent,
      request: { provider: 'deepseek', model: 'deepseek-reasoner', reasoning_effort: 'low' },
      locale: 'zh',
    })

    expect(resolved).toEqual({
      provider: 'deepseek',
      model: 'deepseek-reasoner',
      reasoningEffort: 'low',
    })
    expect(resolveCallConfig).toHaveBeenCalledWith({
      provider: 'deepseek',
      model: 'deepseek-reasoner',
      reasoningEffort: 'low',
    }, undefined)
  })

  it('DSH 0.2.2-rc.2~rc.5 无 allowedRoutes() 时不调用 private current()，改从 session 日志投影事件读取白名单', async () => {
    const { ctx, currentMock } = createFakeContext({
      legacyCurrent: () => ({ enabled: true, allowedModels: [{ provider: 'openai', model: 'gpt-4o-mini' }] }),
      routeDiscoveryVisible: true,
    })
    const agent = createFakeAgent({
      provider: 'kimi',
      model: 'kimi-k3-pro',
      sessionEvents: [
        { type: 'subagent/model-selection-policy', data: { allowedModels: [{ provider: 'deepseek', model: 'deepseek-chat' }] } },
      ],
    })

    const resolved = await resolveChildModelOptions({
      ctx,
      providerName: 'spawn',
      agent,
      request: { provider: 'deepseek', model: 'deepseek-chat' },
      locale: 'zh',
    })

    expect(resolved).toEqual({ provider: 'deepseek', model: 'deepseek-chat' })
    expect(currentMock).not.toHaveBeenCalled()

    await expect(resolveChildModelOptions({
      ctx,
      providerName: 'spawn',
      agent,
      request: { provider: 'openai', model: 'gpt-4o-mini' },
      locale: 'zh',
    })).rejects.toThrow(/deepseek-chat|allowed|允许/i)
  })

  it('llm.resolveCallConfig 预检失败或预检期间 provider 被热替换时中止启动', async () => {
    const { ctx } = createFakeContext({
      allowedRoutes: () => [{ provider: 'deepseek', model: 'deepseek-chat' }],
      resolveCallConfig: async () => {
        throw new Error('unsupported reasoning effort')
      },
    })
    const agent = createFakeAgent({ provider: 'kimi', model: 'kimi-k3-pro' })

    await expect(resolveChildModelOptions({
      ctx,
      providerName: 'spawn',
      agent,
      request: { provider: 'deepseek', model: 'deepseek-chat', reasoning_effort: 'max' },
      locale: 'zh',
    })).rejects.toThrow(/unsupported reasoning effort/)

    const providerA = { name: 'spawn', capabilities: { agentOptions: true } }
    const providerB = { name: 'spawn', capabilities: { agentOptions: true } }
    let currentProvider = providerA
    const ctxChanged = {
      subagents: { getProvider: vi.fn(() => currentProvider) },
      tools: { get: vi.fn(() => undefined) },
      get: vi.fn((service: string) => {
        if (service === 'llm') {
          return {
            resolveCallConfig: async (cfg: Record<string, unknown>) => {
              currentProvider = providerB
              return cfg
            },
          }
        }
        if (service === 'subagentModelSelection') {
          return { allowedRoutes: () => [{ provider: 'deepseek', model: 'deepseek-chat' }] }
        }
        return undefined
      }),
    } as unknown as ModelSelectionContext

    await expect(resolveChildModelOptions({
      ctx: ctxChanged,
      providerName: 'spawn',
      agent,
      request: { provider: 'deepseek', model: 'deepseek-chat' },
      locale: 'zh',
    })).rejects.toThrow(/重试|retry/i)
  })

  it('批量与团队模型合并规则：单项不传模型时继承顶层，传了半边时不跨层拼接', () => {
    const top = { provider: 'deepseek', model: 'deepseek-chat', reasoning_effort: 'low' }

    expect(mergeBatchExpertModelRequest(top, {})).toEqual(top)
    expect(mergeBatchExpertModelRequest(top, { reasoning_effort: 'medium' })).toEqual({
      provider: 'deepseek',
      model: 'deepseek-chat',
      reasoning_effort: 'medium',
    })
    expect(mergeBatchExpertModelRequest(top, { model: 'other-model' })).toEqual({
      model: 'other-model',
    })
    expect(mergeBatchExpertModelRequest(top, { provider: 'openai', model: 'gpt-4o-mini' })).toEqual({
      provider: 'openai',
      model: 'gpt-4o-mini',
    })

    expect(mergeTeamMemberModelRequest(top, { expert: 'reviewer', reasoning_effort: 'high' })).toEqual({
      provider: 'deepseek',
      model: 'deepseek-chat',
      reasoning_effort: 'high',
    })
    expect(mergeTeamMemberModelRequest(top, { expert: 'reviewer', provider: 'anthropic' })).toEqual({
      provider: 'anthropic',
    })
  })

  it('member_models 非数组时返回明确的类型错误而非第一项缺少标识', async () => {
    const { ctx } = createFakeContext({
      allowedRoutes: () => [{ provider: 'deepseek', model: 'deepseek-chat' }],
    })
    const agent = createFakeAgent({ provider: 'kimi', model: 'kimi-k3-pro' })

    await expect(resolveTeamMemberModels({
      ctx,
      providerName: 'spawn',
      agent,
      targets: [{ slug: 'reviewer', name: '代码审查员', nameEn: 'Reviewer' }],
      teamRequest: {},
      memberModels: { expert: 'reviewer', provider: 'deepseek', model: 'deepseek-chat' },
      locale: 'zh',
      teamLocale: 'zh',
    })).rejects.toThrow('member_models 必须是数组。')

    await expect(resolveTeamMemberModels({
      ctx,
      providerName: 'spawn',
      agent,
      targets: [{ slug: 'reviewer', name: '代码审查员', nameEn: 'Reviewer' }],
      teamRequest: {},
      memberModels: 'reviewer',
      locale: 'en',
      teamLocale: 'en',
    })).rejects.toThrow('member_models must be an array.')
  })

  it('父路线解析直接对齐宿主委托语义，空串头配置不回退 created 且缺失 requestHeader 安全兜底', async () => {
    const overridden = createFakeAgent({
      provider: 'kimi',
      model: 'kimi-k3-pro',
      reasoningEffort: 'high' as AgentOptions['reasoningEffort'],
      headerConfig: { provider: 'deepseek', model: 'deepseek-chat' },
    })
    expect(readParentAgentOptions(overridden)).toEqual({
      provider: 'deepseek',
      model: 'deepseek-chat',
    })

    const blankHeader = createFakeAgent({
      provider: 'kimi',
      model: 'kimi-k3-pro',
      reasoningEffort: 'high' as AgentOptions['reasoningEffort'],
      headerConfig: { provider: '', model: '' },
    })
    // 对齐宿主 parentAgentOptionsForDelegation：存在 requestHeader().config 时不回退 created，空串由父路线校验拦截
    expect(readParentAgentOptions(blankHeader)).toEqual({
      provider: '',
      model: '',
    })

    const { ctx } = createFakeContext({ allowedRoutes: () => undefined })
    await expect(resolveChildModelOptions({
      ctx,
      providerName: 'spawn',
      agent: blankHeader,
      request: { provider: 'kimi', model: 'kimi-k3-pro' },
      locale: 'zh',
    })).rejects.toThrow('当前会话缺少有效父模型路线')

    expect(readParentAgentOptions({ options: { provider: 'kimi', model: 'kimi-k3-pro' } })).toEqual({
      provider: 'kimi',
      model: 'kimi-k3-pro',
    })
    expect(readParentAgentOptions({
      options: { provider: 'kimi', model: 'kimi-k3-pro' },
      session: { requestHeader: () => { throw new Error('broken header') } },
    })).toEqual({
      provider: 'kimi',
      model: 'kimi-k3-pro',
    })

    // DSH 0.2.3-alpha.3+ / 0.4.0-alpha.1+ 通过 agent.model.current() 读取最新路线并覆盖创建期 options，同时保留 maxTokens
    const alpha3Agent = {
      options: { provider: 'kimi', model: 'kimi-k3-pro', reasoningEffort: 'high' as AgentOptions['reasoningEffort'], maxTokens: 4096 },
      model: { current: () => ({ provider: 'deepseek', model: 'deepseek-chat' }) },
    }
    expect(readParentAgentOptions(alpha3Agent)).toEqual({
      provider: 'deepseek',
      model: 'deepseek-chat',
      maxTokens: 4096,
    })
    // model.current() 返回 undefined（父 Agent 无完整模型选择）时剥离创建期过期路线但保留 maxTokens
    expect(readParentAgentOptions({
      options: { provider: 'kimi', model: 'kimi-k3-pro', reasoningEffort: 'high' as AgentOptions['reasoningEffort'], maxTokens: 2048 },
      model: { current: () => undefined },
    })).toEqual({
      maxTokens: 2048,
    })
    expect(readParentAgentOptions({
      options: { provider: 'kimi', model: 'kimi-k3-pro' },
      model: { current: () => { throw new Error('broken model') } },
    })).toEqual({
      provider: 'kimi',
      model: 'kimi-k3-pro',
    })
  })

  it('hasRouteDiscoveryTool 兼容 0.2.3-alpha.3+ 两参 get、toolStep 声明及无 root 时的 registered 回退', () => {
    const getSpy = vi.fn((name: string) => (name === 'list_subagent_models' ? { name } : undefined))
    expect(hasRouteDiscoveryTool({ tools: { get: getSpy } }, { id: 'a1' })).toBe(true)
    expect(getSpy).toHaveBeenCalledWith('list_subagent_models', { id: 'a1' })

    expect(hasRouteDiscoveryTool(
      { tools: { get: () => undefined } },
      { id: 'a1' },
      undefined,
      { declarations: [{ name: 'list_subagent_models' }] },
    )).toBe(true)

    expect(hasRouteDiscoveryTool({
      tools: {
        get: () => { throw new Error('ToolRegistryUnavailableError') },
        registered: (name: string) => (name === 'list_subagent_models' ? { name } : undefined),
      },
    }, { id: 'a1' })).toBe(true)

    // PTC 模式下 get('list_subagent_models') 正常返回 undefined（根只暴露 run_code），须继续检查 registered / getRegistration
    expect(hasRouteDiscoveryTool({
      tools: {
        get: (name: string) => (name === 'run_code' ? { name } : undefined),
        registered: (name: string) => (name === 'list_subagent_models' ? { name } : undefined),
      },
    }, { id: 'a1' })).toBe(true)

    // 0.4.0-alpha.1+ 使用公开 getRegistration 替代 private registered，且同时存在时优先使用 getRegistration
    const shadowedRegistered = vi.fn(() => ({ name: 'list_subagent_models' }))
    expect(hasRouteDiscoveryTool({
      tools: {
        get: (name: string) => (name === 'run_code' ? { name } : undefined),
        getRegistration: (name: string) => (name === 'list_subagent_models' ? { name } : undefined),
        registered: shadowedRegistered,
      },
    }, { id: 'a1' })).toBe(true)
    expect(shadowedRegistered).not.toHaveBeenCalled()
    expect(hasRouteDiscoveryTool({
      tools: {
        get: () => { throw Object.assign(new Error('no root'), { code: 'TOOL_REGISTRY_UNAVAILABLE' }) },
        getRegistration: (name: string) => (name === 'list_subagent_models' ? { name } : undefined),
      },
    }, { id: 'a1' })).toBe(true)
    // 0.4.0-alpha.1+ 受限原生预设（无 run_code）禁止回退 getRegistration
    expect(hasRouteDiscoveryTool({
      tools: {
        get: (name: string) => (name === 'web_search' || name === 'web_fetch' ? { name } : undefined),
        getRegistration: (name: string) => (name === 'list_subagent_models' ? { name } : undefined),
      },
    }, { id: 'a1' })).toBe(false)

    // 0.3.0-rc.3 chat 等受限原生预设（allow: [web_search, web_fetch]）：get 返回 undefined 且无 run_code，禁止回退 registered
    expect(hasRouteDiscoveryTool({
      tools: {
        get: (name: string) => (name === 'web_search' || name === 'web_fetch' ? { name } : undefined),
        registered: (name: string) => (name === 'list_subagent_models' ? { name } : undefined),
      },
    }, { id: 'a1' })).toBe(false)

    // 未注册或被 restrict 禁用时，get 与 registered 均返回 undefined
    expect(hasRouteDiscoveryTool({
      tools: {
        get: () => undefined,
        registered: () => undefined,
      },
    }, { id: 'a1' })).toBe(false)

    // 老宿主显式传入 toolSet 时透传 3 参 get，且不再越过 toolSet 准入回退 getRegistration / registered
    const legacySet = { id: 'step-set' }
    const legacyGet = vi.fn((name: string, _agent?: unknown, set?: unknown) => (
      name === 'list_subagent_models' && set === legacySet ? { name } : undefined
    ))
    const legacyGetRegistration = vi.fn(() => ({ name: 'list_subagent_models' }))
    const legacyRegistered = vi.fn(() => ({ name: 'list_subagent_models' }))
    expect(hasRouteDiscoveryTool({ tools: { get: legacyGet, getRegistration: legacyGetRegistration, registered: legacyRegistered } }, { id: 'a1' }, legacySet)).toBe(true)
    expect(legacyGet).toHaveBeenCalledWith('list_subagent_models', { id: 'a1' }, legacySet)
    expect(legacyGetRegistration).not.toHaveBeenCalled()
    expect(legacyRegistered).not.toHaveBeenCalled()

    // P2-2: toolSet 非空且 get 返回 undefined 时同样禁止越权回退 getRegistration / registered
    const legacyMissGet = vi.fn(() => undefined)
    expect(hasRouteDiscoveryTool({ tools: { get: legacyMissGet, getRegistration: legacyGetRegistration, registered: legacyRegistered } }, { id: 'a1' }, legacySet)).toBe(false)
    expect(legacyMissGet).toHaveBeenCalledWith('list_subagent_models', { id: 'a1' }, legacySet)
    expect(legacyGetRegistration).not.toHaveBeenCalled()
    expect(legacyRegistered).not.toHaveBeenCalled()

    // ctx.tools 缺少查询方法（空对象）时回退到 agent.ctx.tools
    expect(hasRouteDiscoveryTool(
      { tools: {} },
      { id: 'a1', ctx: { tools: { get: (name: string) => (name === 'list_subagent_models' ? { name } : undefined) } } },
    )).toBe(true)

    // ToolRegistryUnavailableError 静默降级；意外异常在安全降级同时输出 warn 诊断日志
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      expect(hasRouteDiscoveryTool({
        tools: {
          get: () => { throw Object.assign(new Error('no root'), { code: 'TOOL_REGISTRY_UNAVAILABLE' }) },
          registered: () => undefined,
        },
      }, { id: 'a1' })).toBe(false)
      expect(warnSpy).not.toHaveBeenCalled()

      const failingTools = {
        get: () => { throw new Error('unexpected composition error') },
        registered: () => { throw new Error('broken registry') },
      }
      expect(hasRouteDiscoveryTool({ tools: failingTools }, { id: 'a1' })).toBe(false)
      expect(hasRouteDiscoveryTool({ tools: failingTools }, { id: 'a1' })).toBe(false)
      expect(warnSpy).toHaveBeenCalledTimes(1)

      const ptcFailingTools = {
        get: (name: string) => (name === 'run_code' ? { name } : undefined),
        registered: () => { throw new Error('broken registry') },
      }
      expect(hasRouteDiscoveryTool({ tools: ptcFailingTools }, { id: 'a1' })).toBe(false)
      expect(hasRouteDiscoveryTool({ tools: ptcFailingTools }, { id: 'a1' })).toBe(false)
      expect(warnSpy).toHaveBeenCalledTimes(2)

      // P2-1: getRegistration 抛错时必须 fail-closed 返回 false、去重输出 warn，且不得二次回退 registered
      const regFallbackSpy = vi.fn(() => ({ name: 'list_subagent_models' }))
      const ptcGetRegFailingTools = {
        get: (name: string) => (name === 'run_code' ? { name } : undefined),
        getRegistration: () => { throw new Error('broken getRegistration') },
        registered: regFallbackSpy,
      }
      expect(hasRouteDiscoveryTool({ tools: ptcGetRegFailingTools }, { id: 'a1' })).toBe(false)
      expect(hasRouteDiscoveryTool({ tools: ptcGetRegFailingTools }, { id: 'a1' })).toBe(false)
      expect(warnSpy).toHaveBeenCalledTimes(3)
      expect(regFallbackSpy).not.toHaveBeenCalled()

      // 超过 32 种不同异常后只追加一条抑制提示，后续错误不再刷屏
      warnSpy.mockClear()
      let seq = 0
      const burstTools = {
        get: () => { throw new Error(`err-${++seq}`) },
      }
      for (let i = 0; i < 35; i += 1) {
        expect(hasRouteDiscoveryTool({ tools: burstTools }, { id: 'a1' })).toBe(false)
      }
      expect(warnSpy).toHaveBeenCalledTimes(33)
    } finally {
      warnSpy.mockRestore()
    }
  })

  it('allowedRoutes 抛出 INVALID_MODEL_SELECTION_SETTINGS 时转为本地化错误，未知异常原样透传', async () => {
    const agent = createFakeAgent({ provider: 'kimi', model: 'kimi-k3-pro' })
    const invalidSettingsErr = Object.assign(
      new Error('enabled subagent model selection requires at least one allowed model'),
      { code: 'INVALID_MODEL_SELECTION_SETTINGS' },
    )
    const { ctx: invalidCtx } = createFakeContext({
      allowedRoutes: () => {
        throw invalidSettingsErr
      },
    })

    await expect(resolveChildModelOptions({
      ctx: invalidCtx,
      providerName: 'spawn',
      agent,
      request: { provider: 'deepseek', model: 'deepseek-chat' },
      locale: 'zh',
    })).rejects.toThrow(/宿主子智能体模型选择配置无效.*enabled subagent model selection requires at least one allowed model/)

    await expect(resolveChildModelOptions({
      ctx: invalidCtx,
      providerName: 'spawn',
      agent,
      request: { provider: 'deepseek', model: 'deepseek-chat' },
      locale: 'en',
    })).rejects.toThrow(/Host subagent model selection settings are invalid.*enabled subagent model selection requires at least one allowed model/)

    const { ctx: unexpectedCtx } = createFakeContext({
      allowedRoutes: () => {
        throw new Error('boom-unexpected')
      },
    })
    await expect(resolveChildModelOptions({
      ctx: unexpectedCtx,
      providerName: 'spawn',
      agent,
      request: { provider: 'deepseek', model: 'deepseek-chat' },
      locale: 'zh',
    })).rejects.toThrow('boom-unexpected')
  })

  it('省略模型参数时回退宿主 defaultRoute()（独立于 allowedRoutes），并清掉同路线父推理强度', async () => {
    const allowedRoutes = vi.fn(() => undefined)
    const { ctx, resolveCallConfig } = createFakeContext({
      allowedRoutes,
      defaultRoute: () => ({ provider: 'deepseek', model: 'deepseek-chat' }),
    })
    const parentOtherModel = createFakeAgent({
      provider: 'kimi',
      model: 'kimi-k3-pro',
      reasoningEffort: 'high' as AgentOptions['reasoningEffort'],
    })

    const resolved = await resolveChildModelOptions({
      ctx,
      providerName: 'spawn',
      agent: parentOtherModel,
      request: {},
      locale: 'zh',
    })
    expect(resolved).toEqual({ provider: 'deepseek', model: 'deepseek-chat' })
    expect('reasoningEffort' in resolved!).toBe(false)
    expect(allowedRoutes).not.toHaveBeenCalled()
    expect(resolveCallConfig).toHaveBeenCalledWith({ provider: 'deepseek', model: 'deepseek-chat' }, undefined)

    // defaultRoute 与父会话路线相同时显式清空父会话 reasoningEffort，交由适配器默认强度接管
    const parentSameModel = createFakeAgent({
      provider: 'deepseek',
      model: 'deepseek-chat',
      reasoningEffort: 'high' as AgentOptions['reasoningEffort'],
    })
    const sameRouteResolved = await resolveChildModelOptions({
      ctx,
      providerName: 'spawn',
      agent: parentSameModel,
      request: { provider: '', model: '' },
      locale: 'en',
    })
    expect(sameRouteResolved).toEqual({ provider: 'deepseek', model: 'deepseek-chat', reasoningEffort: undefined })
    expect(Object.hasOwn(sameRouteResolved!, 'reasoningEffort')).toBe(true)
    expect(sameRouteResolved?.reasoningEffort).toBeUndefined()
  })

  it('显式传参优先级高于宿主 defaultRoute()，且缺 agentOptions 能力或无 defaultRoute 时处理正确', async () => {
    const defaultRoute = vi.fn(() => ({ provider: 'deepseek', model: 'deepseek-chat' }))
    const { ctx } = createFakeContext({
      allowedRoutes: () => [{ provider: 'openai', model: 'gpt-4o-mini' }],
      defaultRoute,
    })
    const agent = createFakeAgent({ provider: 'kimi', model: 'kimi-k3-pro' })

    const explicit = await resolveChildModelOptions({
      ctx,
      providerName: 'spawn',
      agent,
      request: { provider: 'openai', model: 'gpt-4o-mini' },
      locale: 'zh',
    })
    expect(explicit).toEqual({ provider: 'openai', model: 'gpt-4o-mini' })
    expect(defaultRoute).not.toHaveBeenCalled()

    // 配置了 defaultRoute 但 provider 不支持 agentOptions 时显式报错，不静默回退高价父模型
    const { ctx: noCapsCtx } = createFakeContext({
      capabilities: { agentOptions: false },
      defaultRoute: () => ({ provider: 'deepseek', model: 'deepseek-chat' }),
    })
    await expect(resolveChildModelOptions({
      ctx: noCapsCtx,
      providerName: 'spawn',
      agent,
      request: {},
      locale: 'zh',
    })).rejects.toThrow(/agentOptions/i)

    // provider 声明 agentRouteDefaults 时遵循宿主语义不套用 defaultRoute
    const defaultsDefaultRoute = vi.fn(() => ({ provider: 'deepseek', model: 'deepseek-chat' }))
    const { ctx: providerDefaultsCtx, resolveCallConfig: defaultsPreflight } = createFakeContext({
      providerObject: {
        name: 'spawn',
        capabilities: { agentOptions: true },
        agentRouteDefaults: { provider: 'anthropic', model: 'claude-sonnet-4' },
      },
      defaultRoute: defaultsDefaultRoute,
    })
    await expect(resolveChildModelOptions({
      ctx: providerDefaultsCtx,
      providerName: 'spawn',
      agent,
      request: {},
      locale: 'zh',
    })).resolves.toBeUndefined()
    expect(defaultsDefaultRoute).not.toHaveBeenCalled()
    expect(defaultsPreflight).not.toHaveBeenCalled()

    // defaultRoute() 自身抛错或默认路线 resolveCallConfig 预检失败时如实拒绝并透传异常
    const { ctx: brokenDefaultCtx } = createFakeContext({
      defaultRoute: () => { throw new Error('broken defaultRoute') },
    })
    await expect(resolveChildModelOptions({
      ctx: brokenDefaultCtx,
      providerName: 'spawn',
      agent,
      request: {},
      locale: 'zh',
    })).rejects.toThrow('broken defaultRoute')

    const { ctx: rejectedPreflightCtx } = createFakeContext({
      defaultRoute: () => ({ provider: 'deepseek', model: 'deepseek-chat' }),
      resolveCallConfig: async () => { throw new Error('default route rejected by adapter') },
    })
    await expect(resolveChildModelOptions({
      ctx: rejectedPreflightCtx,
      providerName: 'spawn',
      agent,
      request: {},
      locale: 'en',
    })).rejects.toThrow('default route rejected by adapter')
  })

  it('resolveTeamMemberModels 在全员未显式指定时使用宿主 defaultRoute() 并共享单次预检，支持 member_models 局部覆盖', async () => {
    const { ctx, resolveCallConfig } = createFakeContext({
      allowedRoutes: () => [{ provider: 'anthropic', model: 'claude-sonnet-4' }],
      defaultRoute: () => ({ provider: 'deepseek', model: 'deepseek-chat' }),
    })
    const agent = createFakeAgent({ provider: 'kimi', model: 'kimi-k3-pro' })
    const targets = [
      { slug: 'reviewer', name: '代码审查员', nameEn: 'Reviewer' },
      { slug: 'architect', name: '架构师', nameEn: 'Architect' },
      { slug: 'tester', name: '测试工程师', nameEn: 'Tester' },
    ]

    const allDefault = await resolveTeamMemberModels({
      ctx,
      providerName: 'spawn',
      agent,
      targets,
      teamRequest: {},
      memberModels: undefined,
      locale: 'zh',
      teamLocale: 'zh',
    })
    expect(resolveCallConfig).toHaveBeenCalledTimes(1)
    for (const target of targets) {
      expect(allDefault.get(target.slug)).toEqual({ provider: 'deepseek', model: 'deepseek-chat' })
    }

    resolveCallConfig.mockClear()
    const partialOverride = await resolveTeamMemberModels({
      ctx,
      providerName: 'spawn',
      agent,
      targets,
      teamRequest: {},
      memberModels: [{ expert: 'reviewer', provider: 'anthropic', model: 'claude-sonnet-4', reasoning_effort: 'high' }],
      locale: 'zh',
      teamLocale: 'zh',
    })
    expect(resolveCallConfig).toHaveBeenCalledTimes(2)
    expect(partialOverride.get('reviewer')).toEqual({
      provider: 'anthropic',
      model: 'claude-sonnet-4',
      reasoningEffort: 'high',
    })
    expect(partialOverride.get('architect')).toEqual({ provider: 'deepseek', model: 'deepseek-chat' })
    expect(partialOverride.get('tester')).toEqual({ provider: 'deepseek', model: 'deepseek-chat' })
  })
})
