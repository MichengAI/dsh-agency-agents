import assert from 'node:assert/strict'
import { describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { apply, Config, inject } from './index.js'
import {
  AGENCY_SETTINGS_NAMESPACE,
  COMPOSER_RECOMMEND_FIELD,
  DEFAULT_COMPOSER_RECOMMEND,
  DEFAULT_ENTRY_LOCATION,
  ENTRY_LOCATION_FIELD,
  normalizeAgencyUiSettings,
  normalizeComposerRecommend,
  normalizeEntryLocation,
  resolveEntryLocation,
} from './plugin-settings.js'
import { getAgencyEntryLocation, isLiveValue, readAgencySettings } from './settings-compat.js'
import { setupSidebarEntry } from './client/bundle-config.js'

describe('agency-agents 原生设置契约与全链路集成', () => {
  it('纯归一化工具严格遵循 both 与 false 默认口径及旧版 sidebarEntry 兼容', () => {
    expect(AGENCY_SETTINGS_NAMESPACE).toBe('agency-agents')
    expect(DEFAULT_ENTRY_LOCATION).toBe('both')
    expect(DEFAULT_COMPOSER_RECOMMEND).toBe(false)

    expect(normalizeEntryLocation(undefined)).toBe('both')
    expect(normalizeEntryLocation('invalid')).toBe('both')
    expect(normalizeEntryLocation('sidebar')).toBe('sidebar')
    expect(normalizeEntryLocation('settings')).toBe('settings')

    expect(resolveEntryLocation(undefined)).toBe('both')
    expect(resolveEntryLocation({ sidebarEntry: false })).toBe('settings')
    expect(resolveEntryLocation({ sidebarEntry: true })).toBe('both')
    expect(resolveEntryLocation({ entryLocation: 'sidebar', sidebarEntry: false })).toBe('sidebar')

    expect(normalizeComposerRecommend(undefined)).toBe(false)
    expect(normalizeComposerRecommend('true')).toBe(false)
    expect(normalizeComposerRecommend(true)).toBe(true)

    expect(normalizeAgencyUiSettings(null)).toEqual({
      entryLocation: 'both',
      composerRecommend: false,
    })
    expect(normalizeAgencyUiSettings({
      sidebarEntry: false,
      composerRecommend: true,
    })).toEqual({
      entryLocation: 'settings',
      composerRecommend: true,
    })
  })

  it('Config schema 校验 entryLocation 枚举与 composerRecommend 默认值，且 readAgencySettings 不依赖本地 JSON 文件', () => {
    const resolvedDefault = z.resolve({}, Config, {})[0] as Record<string, unknown>
    expect(isLiveValue(resolvedDefault.composerRecommend)).toBe(true)
    expect((resolvedDefault.composerRecommend as { get: () => unknown }).get()).toBe(false)
    expect(() => z.resolve({ entryLocation: 'bad-value' }, Config, {})).toThrow()
    const resolvedSidebar = z.resolve({ entryLocation: 'sidebar' }, Config, {})[0] as Record<string, unknown>
    expect((resolvedSidebar.entryLocation as { get: () => unknown }).get()).toBe('sidebar')

    expect(readAgencySettings({})).toMatchObject({
      entryLocation: 'both',
      sidebarEntry: true,
    })
    expect(readAgencySettings({ sidebarEntry: { get: () => false } })).toMatchObject({
      entryLocation: 'settings',
      sidebarEntry: false,
    })
    expect(getAgencyEntryLocation({})).toBe('both')
    expect(getAgencyEntryLocation({ sidebarEntry: false })).toBe('settings')
    expect(getAgencyEntryLocation({ entryLocation: 'sidebar', sidebarEntry: false })).toBe('sidebar')
  })

  it('宿主 apply 声明无 webServer，注册 settings auto:false 策略并等待异步清理', async () => {
    expect(inject.includes('webServer' as any)).toBe(false)

    const registerRoute = vi.fn(() => () => {})
    const provideBaseServices = (ctx: any) => {
      ctx.provide('tools', { register: () => () => {} })
      ctx.provide('subagents', {})
      ctx.provide('systemPrompt', { section: () => () => {} })
      ctx.provide('webServer', { register: registerRoute })
    }

    const ctx = new Context() as any
    const configureCalls: Array<{ policy: unknown; owner: unknown }> = []
    let asyncDisposed = false
    provideBaseServices(ctx)
    ctx.provide('settings', {
      describe: () => [{ ns: 'agency-agents', revision: 1 }],
      configure(policy: unknown, owner: unknown) {
        configureCalls.push({ policy, owner })
        return async () => {
          await new Promise((resolve) => setTimeout(resolve, 10))
          asyncDisposed = true
        }
      },
    })

    const resolvedConfig = z.resolve({}, Config, {})[0] as any
    const liveConfig = {
      ...resolvedConfig,
      enabled: { get: () => [] },
      customExperts: { get: () => [] },
      customTeams: { get: () => [] },
      enabledTeams: { get: () => [] },
      entryLocation: { get: () => undefined },
      sidebarEntry: { get: () => undefined },
      composerRecommend: { get: () => false },
    }
    const fiber = ctx.plugin({ inject, apply: (pluginCtx: any) => apply(pluginCtx, liveConfig) })
    await fiber

    expect(registerRoute).not.toHaveBeenCalled()
    expect(configureCalls).toHaveLength(1)
    assert.deepEqual(configureCalls[0]!.policy, { auto: false })
    expect(configureCalls[0]!.owner).toBe(fiber.ctx.fiber)

    await ctx.fiber.dispose()
    expect(asyncDisposed).toBe(true)

    // settings 缺失 configure 时仍可正常启动与卸载
    const ctxMinimal = new Context() as any
    provideBaseServices(ctxMinimal)
    ctxMinimal.provide('settings', {})
    await ctxMinimal.plugin({ inject, apply: (pluginCtx: any) => apply(pluginCtx, liveConfig) })
    await ctxMinimal.fiber.dispose()
  })

  it('真实 Cordis Context 中 configForms 延迟挂载、写入同步与只读卸载恢复', async () => {
    const rootCtx = new Context() as any
    rootCtx.provide('locale', { bind: () => (key: string) => key })
    rootCtx.provide('slots', {
      inject: () => () => {},
      register: () => () => {},
    })

    const observedLocations: string[] = []
    const observedRecommend: boolean[] = []
    const ctrl = setupSidebarEntry(rootCtx, {
      renderPanel: () => null,
      ns: 'agency',
      onLocationChange: (loc) => observedLocations.push(loc),
      onComposerRecommendChange: (enabled) => observedRecommend.push(enabled),
    })

    // 未挂载 configForms 前处于默认 both/false 但不可写
    expect(ctrl.getLocation()).toBe('both')
    expect(ctrl.isComposerRecommendEnabled()).toBe(false)
    expect(ctrl.isWritable()).toBe(false)
    await expect(ctrl.setLocation('settings')).rejects.toThrow(/unavailable|read-only/)
    await expect(ctrl.setComposerRecommend(true)).rejects.toThrow(/unavailable|read-only/)

    // 构造延迟挂载的 configForms 服务
    let currentValues: Record<string, unknown> = {
      [ENTRY_LOCATION_FIELD]: 'sidebar',
      [COMPOSER_RECOMMEND_FIELD]: true,
    }
    const listeners = new Set<() => void>()
    const setCalls: Array<{ field: string; value: unknown }> = []
    const forms = {
      get: () => ({
        getSnapshot: () => ({
          status: 'ready',
          value: { ...currentValues },
          base: {},
          user: { ...currentValues },
          revision: 1,
          writable: true,
        }),
        subscribe(fn: () => void) {
          listeners.add(fn)
          return () => { listeners.delete(fn) }
        },
        mutate: async () => true,
        set: async (field: string, value: unknown) => {
          setCalls.push({ field, value })
          currentValues = { ...currentValues, [field]: value }
          for (const listener of [...listeners]) listener()
          return true
        },
        unset: async () => true,
      }),
    }

    const disposeForms = rootCtx.provide('configForms', forms)
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(ctrl.isWritable()).toBe(true)
    expect(ctrl.getLocation()).toBe('sidebar')
    expect(ctrl.isComposerRecommendEnabled()).toBe(true)
    expect(observedLocations).toEqual(['sidebar'])
    expect(observedRecommend).toEqual([true])

    await ctrl.setLocation('settings')
    await ctrl.setComposerRecommend(false)
    expect(setCalls).toEqual([
      { field: ENTRY_LOCATION_FIELD, value: 'settings' },
      { field: COMPOSER_RECOMMEND_FIELD, value: false },
    ])

    // 卸载 configForms 后恢复只读，且 destroy 不泄漏订阅
    disposeForms()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(ctrl.isWritable()).toBe(false)

    ctrl.destroy()
    expect(listeners.size).toBe(0)
  })
})
