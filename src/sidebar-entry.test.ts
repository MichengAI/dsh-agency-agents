import { describe, it, expect, vi } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ConfigForms } from '@deepseek-ai/dsh-client-ui-settings/client'
import { AgencyBundleConfigCard, setupSidebarEntry } from './client/bundle-config.js'
import { en, zh } from './client/locales.js'

function createMockConfigForm(
  initialValues: Record<string, unknown> = {},
  options: { writable?: boolean; failOnSet?: boolean; rejectWith?: Error } = {},
) {
  let values = { ...initialValues }
  let writable = options.writable ?? true
  let revision = 1
  const listeners = new Set<() => void>()
  const setCalls: Array<{ field: string; value: unknown }> = []

  const getSnapshot = () => ({
    status: 'ready' as const,
    value: { ...values },
    base: {},
    user: { ...values },
    revision,
    writable,
  })

  const form = {
    getSnapshot,
    subscribe(fn: () => void) {
      listeners.add(fn)
      return () => { listeners.delete(fn) }
    },
    mutate: vi.fn(async () => true),
    set: vi.fn(async (field: string, value: unknown) => {
      setCalls.push({ field, value })
      if (options.rejectWith) throw options.rejectWith
      if (options.failOnSet) return false
      values = { ...values, [field]: value }
      revision += 1
      for (const listener of [...listeners]) listener()
      return true
    }),
    unset: vi.fn(async () => true),
  }

  const forms = {
    get: vi.fn(() => form),
  } as unknown as ConfigForms

  return {
    forms,
    form,
    setCalls,
    pushExternal(nextValues: Record<string, unknown>, nextWritable = writable) {
      values = { ...nextValues }
      writable = nextWritable
      revision += 1
      for (const listener of [...listeners]) listener()
    },
    listenerCount: () => listeners.size,
  }
}

function createMockCtx(extra: Record<string, unknown> = {}) {
  const slotsMap = new Map<string, { meta: any; component: any }>()
  const injectCallbacks: Record<string, Function> = {}
  const mockLayout = {
    panelInfo: {
      getSnapshot: vi.fn(() => ({ activePanelId: 'agency-agents' })),
    },
    selectPanel: vi.fn(),
  }

  const ctx = {
    locale: {
      bind: () => (key: string) => key,
    },
    slots: {
      register: vi.fn((meta: any, component: any) => {
        const key = meta.name
        slotsMap.set(key, { meta, component })
        return () => {
          slotsMap.delete(key)
        }
      }),
      inject: vi.fn((slotName: string, cb: Function) => {
        injectCallbacks[slotName] = cb
      }),
    },
    get: vi.fn((name: string) => (extra as Record<string, unknown>)[name]),
    inject: vi.fn((deps: string[], cb: Function) => {
      if (deps.includes('layout')) {
        cb({ layout: mockLayout })
      }
      if (deps.includes('configForms') && 'configForms' in extra) {
        cb({ configForms: extra.configForms })
      }
    }),
    on: vi.fn(() => () => {}),
  }

  return { ctx, slotsMap, injectCallbacks, mockLayout }
}

describe('setupSidebarEntry 侧边栏与原生 configForms 同步生命周期', () => {
  it('默认采用 both（两边显示），通过 configForms 切换并同步侧边栏与主面板插槽', async () => {
    const mock = createMockConfigForm({})
    const { ctx, slotsMap, injectCallbacks, mockLayout } = createMockCtx({ configForms: mock.forms })

    const controller = setupSidebarEntry(ctx as any, {
      configForms: mock.forms,
      renderPanel: () => null,
      ns: 'agency',
    })

    // 未配置时默认两边显示（'both'）且任务智能推荐默认关闭
    expect(controller.getLocation()).toBe('both')
    expect(controller.isEnabled()).toBe(true)
    expect(controller.isSettingsSectionEnabled()).toBe(true)
    expect(controller.isComposerRecommendEnabled()).toBe(false)
    expect(controller.isWritable()).toBe(true)

    injectCallbacks['plugins.bundle.config']?.()
    expect(slotsMap.has('plugins.bundle.config')).toBe(true)

    injectCallbacks['main']?.()
    injectCallbacks['sidebar.panellist']?.()
    expect(slotsMap.has('sidebar.panellist')).toBe(true)
    expect(slotsMap.has('main')).toBe(true)

    // 切到 settings：卸载侧边栏入口，并把当前激活面板重置回默认聊天避免白屏
    await controller.setLocation('settings')
    expect(controller.getLocation()).toBe('settings')
    expect(controller.isEnabled()).toBe(false)
    expect(controller.isSettingsSectionEnabled()).toBe(true)
    expect(slotsMap.has('sidebar.panellist')).toBe(false)
    expect(slotsMap.has('main')).toBe(false)
    expect(mockLayout.selectPanel).toHaveBeenCalledWith(null)
    expect(mock.setCalls).toContainEqual({ field: 'entryLocation', value: 'settings' })

    // 切到 sidebar：恢复侧边栏入口并关闭设置页标签
    await controller.setLocation('sidebar')
    expect(controller.isEnabled()).toBe(true)
    expect(controller.isSettingsSectionEnabled()).toBe(false)
    expect(slotsMap.has('sidebar.panellist')).toBe(true)
    expect(slotsMap.has('main')).toBe(true)

    controller.destroy()
    expect(mock.listenerCount()).toBe(0)
  })

  it('旧配置仅有 sidebarEntry: false 时仍解析为 settings 仅设置显示', () => {
    const mock = createMockConfigForm({ sidebarEntry: false })
    const { ctx } = createMockCtx({ configForms: mock.forms })
    const controller = setupSidebarEntry(ctx as any, {
      configForms: mock.forms,
      renderPanel: () => null,
      ns: 'agency',
    })

    expect(controller.getLocation()).toBe('settings')
    expect(controller.isEnabled()).toBe(false)
    controller.destroy()
  })

  it('configForms.set 拒绝或返回 false 时完整回滚乐观状态与插槽', async () => {
    const mock = createMockConfigForm({ entryLocation: 'sidebar', composerRecommend: false }, { failOnSet: true })
    const { ctx, slotsMap, injectCallbacks } = createMockCtx({ configForms: mock.forms })

    const locationEvents: string[] = []
    const recommendEvents: boolean[] = []
    const controller = setupSidebarEntry(ctx as any, {
      configForms: mock.forms,
      renderPanel: () => null,
      ns: 'agency',
      onLocationChange: (loc) => locationEvents.push(loc),
      onComposerRecommendChange: (enabled) => recommendEvents.push(enabled),
    })

    injectCallbacks['main']?.()
    injectCallbacks['sidebar.panellist']?.()
    expect(slotsMap.has('sidebar.panellist')).toBe(true)

    await expect(controller.setLocation('settings')).rejects.toThrow(/rejected/)
    expect(controller.getLocation()).toBe('sidebar')
    expect(slotsMap.has('sidebar.panellist')).toBe(true)
    expect(locationEvents.at(-1)).toBe('sidebar')

    await expect(controller.setComposerRecommend(true)).rejects.toThrow(/rejected/)
    expect(controller.isComposerRecommendEnabled()).toBe(false)
    expect(recommendEvents.at(-1)).toBe(false)

    // 写入失败结束后外部快照仍能正常接管同步
    mock.pushExternal({ entryLocation: 'both', composerRecommend: true })
    expect(controller.getLocation()).toBe('both')
    expect(controller.isComposerRecommendEnabled()).toBe(true)

    controller.destroy()
  })

  it('宿主重载或重建插槽时正确复位并重新注册', () => {
    const mock = createMockConfigForm({ entryLocation: 'both' })
    const { ctx, slotsMap, injectCallbacks } = createMockCtx({ configForms: mock.forms })

    const controller = setupSidebarEntry(ctx as any, {
      configForms: mock.forms,
      renderPanel: () => null,
      ns: 'agency',
    })

    const cleanupMain = injectCallbacks['main']?.()
    const cleanupSidebar = injectCallbacks['sidebar.panellist']?.()

    expect(controller.isEnabled()).toBe(true)
    expect(slotsMap.has('sidebar.panellist')).toBe(true)
    expect(slotsMap.has('main')).toBe(true)

    cleanupSidebar?.()
    expect(slotsMap.has('sidebar.panellist')).toBe(false)

    injectCallbacks['sidebar.panellist']?.()
    expect(slotsMap.has('sidebar.panellist')).toBe(true)

    cleanupMain?.()
    expect(slotsMap.has('main')).toBe(false)

    controller.destroy()
  })

  it('AgencyBundleConfigCard 渲染中英文错误提示且在默认配置下选中 both', () => {
    const htmlZh = renderToStaticMarkup(React.createElement(AgencyBundleConfigCard, {
      t: (key: string) => zh[key as keyof typeof zh] ?? key,
      location: 'both',
      errorMessage: zh['entry.location.saveFailed'],
      composerRecommendEnabled: false,
      onToggleComposerRecommend: () => {},
      composerRecommendErrorMessage: zh['bundle.recommend.saveFailed'],
    }))
    expect(htmlZh).toContain(zh['entry.location.both'])
    expect(htmlZh).toContain('role="alert"')
    expect(htmlZh).toContain(zh['entry.location.saveFailed'])
    expect(htmlZh).toContain(zh['bundle.recommend.saveFailed'])

    const htmlEn = renderToStaticMarkup(React.createElement(AgencyBundleConfigCard, {
      t: (key: string) => en[key as keyof typeof en] ?? key,
      location: 'both',
      errorMessage: en['entry.location.saveFailed'],
      composerRecommendEnabled: false,
      onToggleComposerRecommend: () => {},
    }))
    expect(htmlEn).toContain(en['entry.location.saveFailed'])
  })

  it('configForms 通过 internal/service 卸载时重置 writable 且不误触发位置监听', async () => {
    const mock = createMockConfigForm({ entryLocation: 'both', composerRecommend: false })
    let currentConfigForms: ConfigForms | undefined = mock.forms
    const serviceListeners = new Set<(name: unknown) => void>()

    const ctxWithoutInject = {
      locale: { bind: () => (key: string) => key },
      slots: {
        register: vi.fn(() => () => {}),
        inject: vi.fn(() => () => {}),
      },
      get: vi.fn((name: string) => (name === 'configForms' ? currentConfigForms : undefined)),
      on: vi.fn((event: string, fn: (name: unknown) => void) => {
        if (event === 'internal/service') serviceListeners.add(fn)
        return () => { serviceListeners.delete(fn) }
      }),
    }

    const controller = setupSidebarEntry(ctxWithoutInject as any, {
      renderPanel: () => null,
      ns: 'agency',
    })

    const locationEvents: string[] = []
    controller.onLocationChange?.((loc) => locationEvents.push(loc))

    expect(controller.isWritable()).toBe(true)
    expect(mock.listenerCount()).toBe(1)

    // 修改 composerRecommend 不应触发 locationListeners
    await controller.setComposerRecommend(true)
    expect(controller.isComposerRecommendEnabled()).toBe(true)
    expect(locationEvents).toEqual([])

    // 宿主移除 configForms 服务后应立即卸载表单订阅并复位 writable
    currentConfigForms = undefined
    for (const listener of serviceListeners) listener('configForms')
    expect(controller.isWritable()).toBe(false)
    expect(mock.listenerCount()).toBe(0)
    expect(locationEvents).toEqual([])

    controller.destroy()
  })

  it('并发 setLocation 期间屏蔽中间旧快照且最终收敛到最新目标位置', async () => {
    let snapshotValue: Record<string, unknown> = { entryLocation: 'both' }
    let revision = 1
    const listeners = new Set<() => void>()
    const pendingResolvers: Array<(ok: boolean) => void> = []

    const delayedForm = {
      getSnapshot: () => ({
        status: 'ready' as const,
        value: { ...snapshotValue },
        base: {},
        user: { ...snapshotValue },
        revision,
        writable: true,
      }),
      subscribe: (fn: () => void) => {
        listeners.add(fn)
        return () => { listeners.delete(fn) }
      },
      mutate: vi.fn(async () => true),
      set: vi.fn((field: string, value: unknown) => new Promise<boolean>((resolve) => {
        pendingResolvers.push((ok) => {
          if (ok) {
            snapshotValue = { ...snapshotValue, [field]: value }
            revision += 1
            for (const listener of [...listeners]) listener()
          }
          resolve(ok)
        })
      })),
      unset: vi.fn(async () => true),
    }

    const forms = { get: vi.fn(() => delayedForm) } as unknown as ConfigForms
    const { ctx } = createMockCtx({ configForms: forms })
    const controller = setupSidebarEntry(ctx as any, {
      configForms: forms,
      renderPanel: () => null,
      ns: 'agency',
    })

    const firstWrite = controller.setLocation('sidebar')
    expect(controller.getLocation()).toBe('sidebar')

    // 写入未完成时收到旧快照，不应回弹到 both
    revision += 1
    for (const listener of [...listeners]) listener()
    expect(controller.getLocation()).toBe('sidebar')

    const secondWrite = controller.setLocation('settings')
    expect(controller.getLocation()).toBe('settings')

    // 第一次写入完成时仍有第二次写入在途，不应被回弹为 sidebar
    pendingResolvers.shift()?.(true)
    await firstWrite
    expect(controller.getLocation()).toBe('settings')

    pendingResolvers.shift()?.(true)
    await secondWrite
    expect(controller.getLocation()).toBe('settings')

    controller.destroy()
  })
})
