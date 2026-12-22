import { describe, expect, it, vi } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { UserTextNode, UserTextRule } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { BUILTIN_TEAMS, type TeamSnapshot } from '../team-contract.js'
import type { AgencyTeamsRemote } from './remote.js'
import { acceptTeams, teamState } from './team-cache.js'
import { de, en, es, fr, ja, pt, ru, zh } from './locales.js'
import { apply } from './index.js'
import {
  AGENCY_TEAM_USER_TEXT_ID,
  agencyTeamUserTextRule,
  isValidTeamTagId,
  registerAgencyTeamUserText,
  resolveAgencyTeamChipLabel,
} from './team-user-text.js'

const CUSTOM_ID = 'team-custom-12345678-1234-4123-8123-123456789abc'
const CUSTOM_ID_2 = 'team-custom-87654321-4321-4321-9321-cba987654321'

function evaluateAll(rule: UserTextRule<string>, text: string) {
  const nodes: Array<{ id: string; start: number; end: number; data: unknown }> = []
  let from = 0
  const context = { read: () => undefined }
  while (from < text.length) {
    const match = rule.match(text, from, context as never)
    if (match === undefined) break
    nodes.push(match)
    from = match.end
  }
  return nodes
}

function makeSnapshot(teams: readonly TeamSnapshot['teams'][number][], revision = 1): TeamSnapshot {
  return {
    teams: [...teams],
    enabledTeams: teams.map(team => team.id),
    enabledExperts: [],
    revision,
  }
}

function makeRemote(snapshot?: TeamSnapshot): AgencyTeamsRemote {
  return {
    getTeams: async () => ({
      ok: true as const,
      value: snapshot ?? makeSnapshot(BUILTIN_TEAMS),
    }),
  } as unknown as AgencyTeamsRemote
}

describe('isValidTeamTagId', () => {
  it('accepts builtin team IDs and valid v4 custom team IDs', () => {
    for (const team of BUILTIN_TEAMS) {
      expect(isValidTeamTagId(team.id)).toBe(true)
    }
    expect(isValidTeamTagId(CUSTOM_ID)).toBe(true)
  })

  it('rejects unknown, malformed, and uppercase UUID IDs', () => {
    expect(isValidTeamTagId('team-unknown')).toBe(false)
    expect(isValidTeamTagId('team-custom-not-a-uuid')).toBe(false)
    expect(isValidTeamTagId('team-custom-12345678-1234-1123-8123-123456789abc')).toBe(false)
    expect(isValidTeamTagId(CUSTOM_ID.toUpperCase())).toBe(false)
    expect(isValidTeamTagId('')).toBe(false)
  })
})

describe('agencyTeamUserTextRule', () => {
  it('matches builtin and custom team tags in prose and preserves exact ranges', () => {
    const text = `请用 <agency-team id="team-technical" />\n\n再参考 <agency-team id="${CUSTOM_ID}" /> 评审`
    const nodes = evaluateAll(agencyTeamUserTextRule, text)
    expect(nodes).toEqual([
      {
        id: AGENCY_TEAM_USER_TEXT_ID,
        start: text.indexOf('<agency-team id="team-technical" />'),
        end: text.indexOf('<agency-team id="team-technical" />') + '<agency-team id="team-technical" />'.length,
        data: { teamId: 'team-technical' },
      },
      {
        id: AGENCY_TEAM_USER_TEXT_ID,
        start: text.indexOf(`<agency-team id="${CUSTOM_ID}" />`),
        end: text.indexOf(`<agency-team id="${CUSTOM_ID}" />`) + `<agency-team id="${CUSTOM_ID}" />`.length,
        data: { teamId: CUSTOM_ID },
      },
    ])
  })

  it('skips invalid tags without swallowing subsequent valid tags', () => {
    const text = `<agency-team id="team-fake" /> and <agency-team id="team-product" />`
    const nodes = evaluateAll(agencyTeamUserTextRule, text)
    expect(nodes).toHaveLength(1)
    expect(nodes[0]?.data).toEqual({ teamId: 'team-product' })
  })

  it('does not match unclosed or altered tag spellings', () => {
    expect(evaluateAll(agencyTeamUserTextRule, '<agency-team id="team-product"')).toEqual([])
    expect(evaluateAll(agencyTeamUserTextRule, '<agency-team id="team-product"  />')).toEqual([])
    expect(evaluateAll(agencyTeamUserTextRule, `<agency-team id='team-product' />`)).toEqual([])
    expect(evaluateAll(agencyTeamUserTextRule, '<agency-team id="team-product" extra="1" />')).toEqual([])
  })

  it('respects the from offset during forward scanning', () => {
    const first = '<agency-team id="team-product" />'
    const second = '<agency-team id="team-technical" />'
    const text = `${first} ${second}`
    const match = agencyTeamUserTextRule.match(text, 1, { read: () => undefined } as never)
    expect(match?.data).toEqual({ teamId: 'team-technical' })
  })
})

describe('resolveAgencyTeamChipLabel', () => {
  it('shows localized builtin name even before the snapshot finishes loading', () => {
    expect(resolveAgencyTeamChipLabel('team-technical', null, 'zh', '专家团')).toBe('专家团 · 技术方案评审团')
    expect(resolveAgencyTeamChipLabel('team-technical', null, 'en', 'Expert teams')).toBe('Expert teams · Technical Review Team')
    expect(resolveAgencyTeamChipLabel('team-product', null, 'es', 'Equipos de especialistas')).toContain('Equipos de especialistas · ')
    expect(resolveAgencyTeamChipLabel('team-product', null, 'pt', 'Equipes de especialistas')).toContain('Equipes de especialistas · ')
  })

  it('falls back to the generic prefix for loading or deleted custom teams', () => {
    expect(resolveAgencyTeamChipLabel(CUSTOM_ID, null, 'zh', '专家团')).toBe('专家团')
    expect(resolveAgencyTeamChipLabel(CUSTOM_ID, makeSnapshot(BUILTIN_TEAMS), 'zh', '专家团')).toBe('专家团')
  })

  it('prefers snapshot names for both custom and builtin teams and keeps custom names untranslated', () => {
    const customTeam = {
      ...BUILTIN_TEAMS[0]!,
      id: CUSTOM_ID,
      builtin: false,
      name: '我的自定义团队',
    }
    const snapshot = makeSnapshot([...BUILTIN_TEAMS, customTeam], 2)
    expect(resolveAgencyTeamChipLabel(CUSTOM_ID, snapshot, 'en', 'Expert teams')).toBe('Expert teams · 我的自定义团队')
    expect(resolveAgencyTeamChipLabel(CUSTOM_ID_2, snapshot, 'zh', '专家团')).toBe('专家团')
  })
})

describe('registerAgencyTeamUserText', () => {
  it('registers slot renderer before rule, renders native ReferenceChip, and subscribes to team cache and raw locale changes', () => {
    const events: string[] = []
    const rules: UserTextRule<string>[] = []
    const slotComponents = new Map<string, React.ComponentType<any>>()
    let ruleDisposed = false
    let slotDisposed = false

    const remote = makeRemote()
    expect(teamState(remote)).toBeNull()

    const dicts: Record<string, Record<string, string>> = { zh, en, fr, de, es, pt, ja, ru }
    let rawLocale = 'fr'
    const localeListeners = new Set<() => void>()
    const setLocale = (next: string) => {
      rawLocale = next
      for (const listener of localeListeners) listener()
    }

    const dispose = registerAgencyTeamUserText({
      uiConversation: {
        userText: {
          register(rule) {
            events.push(`rule:${rule.id}`)
            rules.push(rule)
            return () => {
              ruleDisposed = true
            }
          },
        },
      },
      slots: {
        inject(slotName, callback) {
          events.push(`inject:${slotName}`)
          const off = callback()
          return () => {
            slotDisposed = true
            off()
          }
        },
        register(options, component) {
          events.push(`slot:${options.key}`)
          slotComponents.set(options.key, component)
          return () => {
            slotComponents.delete(options.key)
          }
        },
      },
      remote,
      getRawLocale: () => rawLocale,
      getTeamLocale: () => (rawLocale === 'zh' ? 'zh' : rawLocale === 'es' ? 'es' : rawLocale === 'pt' ? 'pt' : 'en'),
      subscribeLocale: listener => {
        localeListeners.add(listener)
        return () => { localeListeners.delete(listener) }
      },
      t: key => dicts[rawLocale]?.[key] ?? key,
    })

    // 必须先挂渲染器再注册匹配规则，避免首帧闪出原始标签。
    expect(events).toEqual([
      'inject:conversation.user.text.node',
      'slot:agency-team',
      'rule:agency-team',
    ])
    expect(rules).toHaveLength(1)

    const Chip = slotComponents.get(AGENCY_TEAM_USER_TEXT_ID)!
    expect(Chip).toBeDefined()

    const rawTag = `<agency-team id="${CUSTOM_ID}" />`
    const renderChip = () => renderToStaticMarkup(React.createElement(Chip, {
      node: { id: AGENCY_TEAM_USER_TEXT_ID, start: 0, end: rawTag.length, data: { teamId: CUSTOM_ID } },
      raw: rawTag,
      interactive: false,
    }))

    // 捕获 useSyncExternalStore 订阅并校验 fr -> de 及缓存变更都会触发刷新信号且快照不同。
    const subscriptions: Array<{
      subscribe: (onChange: () => void) => () => void
      getSnapshot: () => unknown
      fired: number
      cleanup: () => void
    }> = []
    const originalUseSync = React.useSyncExternalStore
    const spy = vi.spyOn(React, 'useSyncExternalStore').mockImplementation((subscribe, getSnapshot, getServerSnapshot) => {
      const entry = {
        subscribe,
        getSnapshot,
        fired: 0,
        cleanup: (() => undefined) as () => void,
      }
      entry.cleanup = subscribe(() => { entry.fired += 1 })
      subscriptions.push(entry)
      return (getServerSnapshot ?? getSnapshot)()
    })

    try {
      const htmlBefore = renderChip()
      expect(htmlBefore).toBe(`<span data-ref-chip="session" title="${fr['tabs.teams']}">${fr['tabs.teams']}</span>`)
      expect(htmlBefore).not.toContain('<agency-team')
      expect(subscriptions).toHaveLength(2)

      const teamSub = subscriptions[0]!
      const localeSub = subscriptions[1]!

      // 切换同样归一化为 en 的语言（fr -> de），快照值必须变化且通知订阅者。
      const beforeDe = localeSub.getSnapshot()
      setLocale('de')
      expect(localeSub.fired).toBe(1)
      expect(Object.is(beforeDe, localeSub.getSnapshot())).toBe(false)
      expect(renderChip()).toBe(`<span data-ref-chip="session" title="${de['tabs.teams']}">${de['tabs.teams']}</span>`)

      // 团队缓存异步加载完成后，通知订阅者并显示自定义团名；删除后再次通知并回退。
      const beforeLoad = teamSub.getSnapshot()
      acceptTeams(remote, makeSnapshot([
        ...BUILTIN_TEAMS,
        { ...BUILTIN_TEAMS[0]!, id: CUSTOM_ID, builtin: false, name: '发布护航团' },
      ], 2))
      expect(teamSub.fired).toBe(1)
      expect(Object.is(beforeLoad, teamSub.getSnapshot())).toBe(false)
      expect(renderChip()).toBe(`<span data-ref-chip="session" title="${de['tabs.teams']} · 发布护航团">${de['tabs.teams']} · 发布护航团</span>`)

      setLocale('zh')
      expect(renderChip()).toBe('<span data-ref-chip="session" title="专家团 · 发布护航团">专家团 · 发布护航团</span>')

      acceptTeams(remote, makeSnapshot(BUILTIN_TEAMS, 3))
      expect(teamSub.fired).toBe(2)
      expect(renderChip()).toBe('<span data-ref-chip="session" title="专家团">专家团</span>')
    } finally {
      for (const entry of subscriptions) entry.cleanup()
      spy.mockRestore()
    }
    expect(React.useSyncExternalStore).toBe(originalUseSync)

    dispose()
    expect(ruleDisposed).toBe(true)
    expect(slotDisposed).toBe(true)
    expect(slotComponents.size).toBe(0)
  })

  it('cleans up slot registration if rule registration throws', () => {
    let slotDisposed = false
    expect(() => registerAgencyTeamUserText({
      uiConversation: {
        userText: {
          register() {
            throw new Error('duplicate rule')
          },
        },
      },
      slots: {
        inject(_name, callback) {
          const off = callback()
          return () => {
            slotDisposed = true
            off()
          }
        },
        register() {
          return () => undefined
        },
      },
      remote: makeRemote(),
      getRawLocale: () => 'zh',
      getTeamLocale: () => 'zh',
      subscribeLocale: () => () => undefined,
      t: key => zh[key as keyof typeof zh] ?? key,
    })).toThrow('duplicate rule')
    expect(slotDisposed).toBe(true)
  })

  it('still disposes slot registration if disposeRule throws and stays idempotent', () => {
    let slotDisposeCalls = 0
    let ruleDisposeCalls = 0
    const dispose = registerAgencyTeamUserText({
      uiConversation: {
        userText: {
          register() {
            return () => {
              ruleDisposeCalls += 1
              throw new Error('rule dispose failed')
            }
          },
        },
      },
      slots: {
        inject(_name, callback) {
          const off = callback()
          return () => {
            slotDisposeCalls += 1
            off()
          }
        },
        register() {
          return () => undefined
        },
      },
      remote: makeRemote(),
      getRawLocale: () => 'zh',
      getTeamLocale: () => 'zh',
      subscribeLocale: () => () => undefined,
      t: key => zh[key as keyof typeof zh] ?? key,
    })

    expect(() => dispose()).toThrow('rule dispose failed')
    expect(ruleDisposeCalls).toBe(1)
    expect(slotDisposeCalls).toBe(1)
    // 二次调用应为幂等空操作。
    expect(() => dispose()).not.toThrow()
    expect(ruleDisposeCalls).toBe(1)
    expect(slotDisposeCalls).toBe(1)
  })

  it('reconciles through host UserTextDocument without gaps or overlaps', async () => {
    const mod = await import(
      '@deepseek-ai/dsh-client-ui-conversation/src/client/conversation/user-text-document.ts' as string
    ) as { UserTextDocument: new () => { evaluate(input: { text: string; facts: Record<string, unknown> }, rules: readonly UserTextRule<string>[]): readonly UserTextNode[] } }
    const doc = new mod.UserTextDocument()
    const text = `前文 <agency-team id="team-fake" /> <agency-team id="team-technical" /><agency-team id="${CUSTOM_ID}" /> 后文`
    const nodes = doc.evaluate({ text, facts: {} }, [agencyTeamUserTextRule])

    expect(nodes.map(node => ({ id: node.id, raw: text.slice(node.start, node.end) }))).toEqual([
      { id: 'text', raw: '前文 <agency-team id="team-fake" /> ' },
      { id: AGENCY_TEAM_USER_TEXT_ID, raw: '<agency-team id="team-technical" />' },
      { id: AGENCY_TEAM_USER_TEXT_ID, raw: `<agency-team id="${CUSTOM_ID}" />` },
      { id: 'text', raw: ' 后文' },
    ])
    // 严格校验分段连续覆盖原文，不丢失也不重复字符。
    expect(nodes.map(node => text.slice(node.start, node.end)).join('')).toBe(text)
    // 规则移除后应回退为整段原文 text 节点。
    expect(doc.evaluate({ text, facts: {} }, [])).toEqual([
      { id: 'text', start: 0, end: text.length, data: { text } },
    ])
  })

  it('wires uiConversation registration and teardown through apply()', async () => {
    const events: string[] = []
    const scopeDisposers: Array<() => void> = []
    let registeredRule: UserTextRule<string> | undefined
    let registeredSlot: React.ComponentType<any> | undefined
    const remote = {
      getCatalog: async () => ({ ok: true as const, value: { experts: [], enabled: [], revision: 1 } }),
      getTeams: async () => ({ ok: true as const, value: makeSnapshot(BUILTIN_TEAMS, 1) }),
      getLatestProposal: async () => ({ ok: true as const, value: null }),
    }
    const ctx = {
      effect(fn: () => void | (() => void), name?: string) {
        if (name === 'agency-agents: team user-text') {
          const off = fn()
          if (typeof off === 'function') scopeDisposers.push(off)
        }
      },
      inject(deps: readonly string[], callback: (scope: Record<string, unknown>) => void) {
        events.push(`inject:${deps.join(',')}`)
        if (deps.includes('uiConversation')) {
          callback({
            uiConversation: {
              userText: {
                register(rule: UserTextRule<string>) {
                  events.push(`rule:${rule.id}`)
                  registeredRule = rule
                  return () => {
                    events.push('dispose:rule')
                    registeredRule = undefined
                  }
                },
              },
            },
            effect(fn: () => void | (() => void), name?: string) {
              events.push(`scope.effect:${name ?? ''}`)
              const off = fn()
              if (typeof off === 'function') scopeDisposers.push(off)
            },
          })
        }
      },
      get(key: string) {
        if (key === 'remote.agencyAgents') return remote
        return undefined
      },
      remote: { $mount: async () => () => undefined },
      locale: {
        register: () => () => undefined,
        bind: () => (key: string) => zh[key as keyof typeof zh] ?? key,
        getSnapshot: () => ({ active: 'zh' }),
        subscribe: () => () => undefined,
      },
      slots: {
        inject(slotName: string, callback: () => () => void) {
          events.push(`slots.inject:${slotName}`)
          const off = callback()
          return () => {
            events.push('dispose:slot')
            off()
          }
        },
        register(options: { name: string; key?: string }, component: React.ComponentType<any>) {
          if (options.name === 'conversation.user.text.node' && options.key === AGENCY_TEAM_USER_TEXT_ID) {
            events.push(`slot:${options.key}`)
            registeredSlot = component
          }
          return () => {
            if (options.name === 'conversation.user.text.node' && options.key === AGENCY_TEAM_USER_TEXT_ID) {
              registeredSlot = undefined
            }
          }
        },
      },
      inputTriggers: { registerSource: () => () => undefined },
      sessions: {},
      conversation: {},
    }

    const disposeApply = await apply(ctx as never)
    expect(events).toContain('inject:uiConversation')
    const slotIdx = events.indexOf('slot:agency-team')
    const ruleIdx = events.indexOf('rule:agency-team')
    expect(slotIdx).toBeGreaterThan(-1)
    expect(ruleIdx).toBeGreaterThan(slotIdx)
    expect(registeredRule).toBe(agencyTeamUserTextRule)
    expect(registeredSlot).toBeDefined()

    const html = renderToStaticMarkup(React.createElement(registeredSlot!, {
      node: { id: AGENCY_TEAM_USER_TEXT_ID, start: 0, end: 35, data: { teamId: 'team-technical' } },
      raw: '<agency-team id="team-technical" />',
      interactive: false,
    }))
    expect(html).toBe('<span data-ref-chip="session" title="专家团 · 技术方案评审团">专家团 · 技术方案评审团</span>')

    for (const off of scopeDisposers.reverse()) off()
    disposeApply()
    expect(registeredRule).toBeUndefined()
    expect(registeredSlot).toBeUndefined()
    expect(events).toContain('dispose:rule')
    expect(events).toContain('dispose:slot')
  })
})
