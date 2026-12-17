import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test, expect } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Input, Modal, documentUiLocale } from './plugin-ui.js'
import { LibraryCard, LibraryConfirm } from './library-ui.js'
import { PromptDialog } from './prompt-dialog.js'
import { TeamDialog } from './team-shared.js'
import { TEAM_CSS } from './team-style.js'

test('团队弹窗不会把按钮样式改坏', () => {
  assert.doesNotMatch(TEAM_CSS, /\.agt-dialog button:not\(/)
  assert.match(TEAM_CSS, /\.agt-dialog button\.agt-plain-btn\{/)
  assert.match(TEAM_CSS, /\.agt-picker-row\{[^}]*border-radius:0/)
  assert.match(TEAM_CSS, /\.agt-picker-row\{[^}]*overflow:hidden/)
  assert.doesNotMatch(TEAM_CSS, /aria-pressed=true/)
  assert.doesNotMatch(TEAM_CSS, /\.agt-dialog input/)
  assert.doesNotMatch(TEAM_CSS, /\.agt-dialog textarea/)
  assert.match(TEAM_CSS, /\.agt-compact>\.aag-host-input\{/)
})

test('宿主输入框声明 border-box，避免 width: 100% 溢出容器', async () => {
  const { PLUGIN_UI_CSS } = await import('./plugin-ui.js')
  const { DISCOVERY_CSS } = await import('./expert-discovery.js')
  assert.match(PLUGIN_UI_CSS, /\.aag-host-input\{[^}]*box-sizing:border-box/)
  assert.doesNotMatch(PLUGIN_UI_CSS, /\.aag-input-clearable/)
  assert.match(DISCOVERY_CSS, /\.aag-discovery-tools\{[^}]*box-sizing:border-box/)
  assert.match(DISCOVERY_CSS, /\.aag-discovery-tools\{[^}]*padding:8px 2px 6px/)
  assert.match(DISCOVERY_CSS, /\.aag-discovery-tools \.aag-host-input\{[^}]*box-sizing:border-box/)
})

test('专家选择浮层使用宿主模态窗口标准层级背景与面板圆角', async () => {
  const { COMPOSER_CSS } = await import('./index.js')
  assert.match(COMPOSER_CSS, /\.aag-menu\{[^}]*background:var\(--dsw-alias-bg-layer-2\)/)
  assert.match(COMPOSER_CSS, /\.aag-menu\{[^}]*border-radius:var\(--dsw-radius-panel/)
  assert.match(COMPOSER_CSS, /\.aag-menu\{[^}]*--dsw-elevation-stroke-color:var\(--dsw-alias-border-l1\)/)
  assert.doesNotMatch(COMPOSER_CSS, /\.aag-menu\{[^}]*backdrop-filter:/)
  const clientIndex = readFileSync(new URL('./index.ts', import.meta.url), 'utf8')
  assert.match(clientIndex, /className:\s*'aag-menu aag-discovery'[^}]*role:\s*'dialog'[^}]*'aria-modal':\s*'true'/)
  assert.match(clientIndex, /createPortal/)
  assert.match(clientIndex, /document\.body/)
})

test('computeExpertMenuCoords 准确计算弹出菜单视口位置并自适应高度', async () => {
  const { computeExpertMenuCoords } = await import('./index.js')
  const mockElement = {
    getBoundingClientRect: () => ({
      top: 600,
      bottom: 632,
      left: 100,
      right: 132,
      width: 32,
      height: 32,
    }),
  } as unknown as HTMLElement

  const originalWindow = (globalThis as any).window
  try {
    (globalThis as any).window = {
      innerHeight: 800,
      innerWidth: 1200,
    }
    const result = computeExpertMenuCoords(mockElement)
    expect(result.position.placement).toBe('above')
    expect(result.coords.placement).toBe('above')
    expect(result.coords.left).toBe(100)
    expect(result.coords.bottom).toBe(800 - 600 + 4)
    expect(result.coords.maxHeight).toBeLessThanOrEqual(360)
  } finally {
    (globalThis as any).window = originalWindow
  }
})

test('computeExpertMenuCoords 在软键盘压缩 visualViewport 时仍用布局视口计算 fixed bottom 并按可见带限高', async () => {
  const { computeExpertMenuCoords } = await import('./index.js')
  const originalWindow = (globalThis as any).window
  const originalDocument = (globalThis as any).document
  try {
    (globalThis as any).document = {
      documentElement: { clientHeight: 844, clientWidth: 390 },
    }
    ;(globalThis as any).window = {
      innerHeight: 844,
      innerWidth: 390,
      scrollX: 0,
      scrollY: 0,
      visualViewport: { width: 390, height: 430, offsetTop: 0, offsetLeft: 0 },
    }
    const liftedTrigger = {
      getBoundingClientRect: () => ({
        top: 380,
        bottom: 410,
        left: 100,
        right: 134,
        width: 34,
        height: 30,
      }),
    } as unknown as HTMLElement
    const lifted = computeExpertMenuCoords(liftedTrigger)
    expect(lifted.coords.placement).toBe('above')
    // position: fixed 的 bottom 必须相对布局视口底边 844，不能减 430（否则掉到键盘背后）。
    expect(lifted.coords.bottom).toBe(844 - 380 + 4)
    expect(lifted.coords.maxHeight).toBe(360)

    const tightTrigger = {
      getBoundingClientRect: () => ({
        top: 240,
        bottom: 270,
        left: 100,
        right: 134,
        width: 34,
        height: 30,
      }),
    } as unknown as HTMLElement
    const tight = computeExpertMenuCoords(tightTrigger)
    expect(tight.coords.placement).toBe('above')
    expect(tight.coords.bottom).toBe(844 - 240 + 4)
    expect(tight.coords.maxHeight).toBe(240 - 4 - 12)

    const topTrigger = {
      getBoundingClientRect: () => ({
        top: 40,
        bottom: 70,
        left: 100,
        right: 134,
        width: 34,
        height: 30,
      }),
    } as unknown as HTMLElement
    const below = computeExpertMenuCoords(topTrigger)
    expect(below.coords.placement).toBe('below')
    expect(below.coords.top).toBe(70 + 4)
    expect(below.coords.maxHeight).toBe(430 - 70 - 4 - 12)

    ;(globalThis as any).window.visualViewport.height = 300
    const belowTight = computeExpertMenuCoords(topTrigger)
    expect(belowTight.coords.placement).toBe('below')
    expect(belowTight.coords.maxHeight).toBe(300 - 70 - 4 - 12)

    // 可见带平移：offsetTop=120, scrollY=0 时应扣除 120px 顶部偏移；两者同步滚动为 120 时不重复扣减。
    ;(globalThis as any).window.visualViewport = { width: 300, height: 430, offsetTop: 120, offsetLeft: 40 }
    ;(globalThis as any).window.scrollY = 0
    ;(globalThis as any).window.scrollX = 0
    const panned = computeExpertMenuCoords({
      getBoundingClientRect: () => ({
        top: 380,
        bottom: 410,
        left: 10,
        right: 44,
        width: 34,
        height: 30,
      }),
    } as unknown as HTMLElement)
    expect(panned.coords.placement).toBe('above')
    expect(panned.coords.bottom).toBe(844 - 380 + 4)
    expect(panned.coords.maxHeight).toBe(380 - 4 - (120 + 12))
    expect(panned.coords.left).toBe(40 + 12)

    ;(globalThis as any).window.scrollY = 120
    ;(globalThis as any).window.scrollX = 40
    const syncedScroll = computeExpertMenuCoords({
      getBoundingClientRect: () => ({
        top: 380,
        bottom: 410,
        left: 10,
        right: 44,
        width: 34,
        height: 30,
      }),
    } as unknown as HTMLElement)
    expect(syncedScroll.coords.placement).toBe('above')
    expect(syncedScroll.coords.bottom).toBe(844 - 380 + 4)
    expect(syncedScroll.coords.maxHeight).toBe(360)
    expect(syncedScroll.coords.left).toBe(12)
  } finally {
    (globalThis as any).window = originalWindow
    ;(globalThis as any).document = originalDocument
  }
})

test('输入框使用宿主原生 Input 原语，不污染 allowClear 属性到 DOM，不手写清除按钮', () => {
  const html = renderToStaticMarkup(React.createElement(Input, {
    value: 'review',
    allowClear: { clearIcon: React.createElement('span', { 'aria-label': '清除搜索' }) },
    onChange: () => undefined,
  }))
  assert.doesNotMatch(html, /allowClear/)
  assert.doesNotMatch(html, /aag-input-clearable/)
  assert.doesNotMatch(html, /<button/)
})

test('弹窗关闭按钮使用调用方文案，不再接收宿主没有的宽度和遮罩参数', () => {
  const html = renderToStaticMarkup(React.createElement(Modal, {
    open: true,
    title: '编辑专家',
    closeLabel: '关闭',
    onClose: () => undefined,
  }))
  assert.match(html, /class="[^"]*dsh-modal-close[^"]*"[^>]*aria-label="关闭"|aria-label="关闭"[^>]*class="[^"]*dsh-modal-close/)
  const sources = ['plugin-ui.ts', 'library-ui.tsx', 'prompt-dialog.ts', 'custom-editor.ts', 'team-shared.tsx']
    .map((name) => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8'))
    .join('\n')
  assert.doesNotMatch(sources, /\b(zIndex|maskClosable|keyboard)\s*[:=]/)
  assert.doesNotMatch(sources, /\bclosable\s*[:=]/)
  assert.doesNotMatch(sources, /\bwidth:\s*['"]min\(/)
  assert.doesNotMatch(sources, /width:min\(680px/)
})

test('专家开关把名称交给宿主 label，读屏能读到专家名', () => {
  const html = renderToStaticMarkup(React.createElement(LibraryCard, {
    name: '评审专家',
    avatar: null,
    metadata: '工程',
    description: '说明',
    enabled: true,
    enabledLabel: '已启用',
    disabledLabel: '未启用',
    toggle: () => undefined,
    actions: null,
    moreItems: [],
  }))
  assert.match(html, /role="switch"[^>]*aria-label="评审专家：已启用"|aria-label="评审专家：已启用"[^>]*role="switch"/)
})

test('弹窗右上角的关闭按钮与页脚动作不同名，避免同名二义', () => {
  // 宿主把 closeLabel 直接作为 × 的 aria-label；复用例文会让一个可访问名对应两个按钮。
  const nameCount = (html: string, name: string): number =>
    (html.match(new RegExp(`aria-label="${name}"`, 'g')) ?? []).length
    + (html.match(new RegExp(`>${name}</button>`, 'g')) ?? []).length
  const confirm = renderToStaticMarkup(React.createElement(LibraryConfirm, {
    title: '放弃修改',
    confirmLabel: '放弃',
    cancelLabel: '继续编辑',
    confirm: () => undefined,
    close: () => undefined,
  }))
  assert.equal(nameCount(confirm, '继续编辑'), 1, '× 不应复用取消文案')
  assert.match(confirm, /aria-label="Close dialog"/)
  const originalDocument = (globalThis as any).document
  try {
    for (const [lang, expectedLocale, expectedLabel] of [
      ['zh-CN', 'zh', '关闭弹窗'],
      ['es', 'en', 'Close dialog'],
      ['ja', 'en', 'Close dialog'],
      ['en-US', 'en', 'Close dialog'],
      ['', 'en', 'Close dialog'],
    ] as const) {
      ;(globalThis as any).document = { documentElement: { lang } }
      expect(documentUiLocale()).toBe(expectedLocale)
      const localizedConfirm = renderToStaticMarkup(React.createElement(LibraryConfirm, {
        title: 'Confirm',
        confirmLabel: 'OK',
        cancelLabel: 'Cancel',
        confirm: () => undefined,
        close: () => undefined,
      }))
      assert.match(localizedConfirm, new RegExp(`aria-label="${expectedLabel}"`))
    }
  } finally {
    ;(globalThis as any).document = originalDocument
  }
  const described = renderToStaticMarkup(React.createElement(LibraryConfirm, {
    title: '删除专家',
    description: '删除后不能恢复。',
    confirmLabel: '删除',
    cancelLabel: '取消',
    danger: true,
    confirm: () => undefined,
    close: () => undefined,
  }))
  assert.match(described, /class="dsh-modal-description">删除后不能恢复。/)
  assert.doesNotMatch(described, /dsh-modal-body/)
  assert.doesNotMatch(described, /dsh-button-primary/)
  assert.match(described, /is-danger/)
  const prompt = renderToStaticMarkup(React.createElement(PromptDialog, {
    value: { name: '专家', prompt: '正文' },
    title: '提示词',
    closeLabel: '关闭',
    returnFocus: undefined as unknown as HTMLElement,
    onClose: () => undefined,
  }))
  assert.equal(nameCount(prompt, '关闭'), 1, '× 不应复用页脚关闭文案')
})

test('团队弹窗内容样式不改宿主关闭按钮，也不给宿主输入内层再加边框', () => {
  const html = renderToStaticMarkup(React.createElement(TeamDialog, {
    title: '编辑专家团',
    close: () => undefined,
    className: 'agt-editor',
    children: '正文',
  }))
  const closeAt = html.indexOf('dsh-modal-close')
  assert.ok(closeAt > 0)
  assert.equal(html.slice(0, closeAt).includes('agt-dialog'), false)
  assert.match(html, /agt-dialog/)
  assert.doesNotMatch(TEAM_CSS, /\.agt-dialog input,/)
})

test('输入栏专家按钮真实渲染输出 aria-label，文字收起后仍保留可访问名称', async () => {
  const { AgentsButton } = await import('./index.js')
  const { zh, en } = await import('./locales.js')
  const emptyCatalog = {
    experts: [],
    enabled: [],
    revision: 0,
  }
  const stubRemote = {
    getCatalog: async () => ({ ok: true as const, value: emptyCatalog }),
    getEnabled: async () => ({ ok: true as const, value: { enabled: [], revision: 0 } }),
    setEnabled: async () => ({ ok: true as const, value: { enabled: [], revision: 0 } }),
    getPrompt: async () => ({ ok: true as const, value: { name: '', prompt: '' } }),
    getCustomExpert: async () => { throw new Error('unused') },
    saveCustomExpert: async () => { throw new Error('unused') },
    deleteCustomExpert: async () => { throw new Error('unused') },
    getPendingProposal: async () => ({ ok: true as const, value: null }),
    getLatestProposal: async () => ({ ok: true as const, value: null }),
  }
  const zhHtml = renderToStaticMarkup(React.createElement(AgentsButton, {
    remote: stubRemote,
    getActive: () => 'zh' as const,
    t: (key) => (zh as Record<string, string>)[key] ?? key,
  }))
  const enHtml = renderToStaticMarkup(React.createElement(AgentsButton, {
    remote: stubRemote,
    getActive: () => 'en' as const,
    t: (key) => (en as Record<string, string>)[key] ?? key,
  }))
  assert.match(zhHtml, /<button[^>]*aria-label="专家"[^>]*>.*<span class="aag-btn-label">专家<\/span>/)
  assert.match(enHtml, /<button[^>]*aria-label="Experts"[^>]*>.*<span class="aag-btn-label">Experts<\/span>/)
})

test('客户端非 zh 语言（含 ru/es/ja/en-US/未设置）回退为英文专家名，并使用 8 语分类与界面词条', async () => {
  const { apply, AgencySettingsPanel, AgentsButton } = await import('./index.js')
  const { ExpertDiscovery } = await import('./expert-discovery.js')
  const { CustomExpertEditor } = await import('./custom-editor.js')
  const { zh, en, ja, es, fr, de, ru, pt } = await import('./locales.js')
  const dictionaries = { zh, en, ja, es, fr, de, ru, pt } as const
  const stockExpert = {
    slug: 'engineering-frontend-developer',
    name: '前端开发者',
    nameEn: 'Frontend Developer',
    description: '中文前端简介',
    descriptionEn: 'English frontend specialist summary',
    emoji: '🖥️',
    division: 'engineering',
    divisionZh: '工程',
    divisionEn: 'Engineering',
    custom: false,
  }

  for (const [activeLocale, expectedLocale, expectedName, expectedSection, expectedTeamsLabel] of [
    ['ru', 'en', 'Frontend Developer', 'Инженерия и разработка', 'Команды экспертов'],
    ['es', 'en', 'Frontend Developer', 'Ingeniería', 'Equipos de especialistas'],
    ['ja', 'en', 'Frontend Developer', 'エンジニアリング', 'エキスパートチーム'],
    ['fr', 'en', 'Frontend Developer', 'Ingénierie', 'Équipes d’experts'],
    ['de', 'en', 'Frontend Developer', 'Ingenieurwesen', 'Expertenteams'],
    ['pt-BR', 'en', 'Frontend Developer', 'Engenharia', 'Equipes de especialistas'],
    ['en-US', 'en', 'Frontend Developer', 'Engineering', 'Expert teams'],
    [undefined, 'en', 'Frontend Developer', 'Engineering', 'Expert teams'],
    ['zh', 'zh', '前端开发者', '工程', '专家团'],
    ['zh-CN', 'zh', '前端开发者', '工程', '专家团'],
  ] as const) {
    let currentActive: unknown = activeLocale
    const resolveDict = () => {
      const raw = typeof currentActive === 'string' ? currentActive.trim().toLowerCase().split('-', 1)[0] : 'en'
      return dictionaries[(raw in dictionaries ? raw : 'en') as keyof typeof dictionaries]
    }
    const sources: Array<{
      name: string
      candidates: (session: unknown, req: { query?: string }) => Promise<Array<{ name: string; section: string }>>
      subscribeLexicon?: (session: unknown, listener: () => void) => () => void
    }> = []
    let registeredSettings: ((props: any) => React.ReactElement) | undefined
    const registeredSlots = new Map<string, (props: any) => React.ReactElement>()
    const localeListeners = new Set<() => void>()
    const cleanups: Array<() => void> = []
    const originalDocument = (globalThis as any).document
    const originalMutationObserver = (globalThis as any).MutationObserver
    ;(globalThis as any).MutationObserver = class { observe() {} disconnect() {} }
    ;(globalThis as any).document = {
      head: { appendChild: () => undefined },
      body: null,
      documentElement: { lang: typeof activeLocale === 'string' ? activeLocale : '' },
      getElementById: () => null,
      querySelectorAll: () => [],
      createElement: () => ({ dataset: {}, id: '', textContent: '', remove: () => undefined }),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }
    const remote = {
      getCatalog: async () => ({ ok: true as const, value: { experts: [stockExpert], enabled: [stockExpert.slug], revision: 1 } }),
      getEnabled: async () => ({ ok: true as const, value: { enabled: [stockExpert.slug], revision: 1 } }),
      setEnabled: async () => ({ ok: true as const, value: { enabled: [stockExpert.slug], revision: 1 } }),
      getPrompt: async () => ({ ok: true as const, value: { prompt: 'persona' } }),
      getCustomExpert: async () => { throw new Error('unused') },
      saveCustomExpert: async () => { throw new Error('unused') },
      deleteCustomExpert: async () => { throw new Error('unused') },
      getPendingProposal: async () => ({ ok: true as const, value: null }),
      getLatestProposal: async () => ({ ok: true as const, value: null }),
      getTeams: async () => ({ ok: true as const, value: { teams: [], enabledTeams: [], revision: 1 } }),
    }
    const bindT = () => (key: string) => (resolveDict() as Record<string, string>)[key] ?? key
    const configForms = {
      get: () => ({
        getSnapshot: () => ({
          status: 'ready',
          value: { entryLocation: 'both', composerRecommend: true },
          base: {},
          user: {},
          revision: 1,
          writable: true,
        }),
        subscribe: () => () => {},
        set: async () => true,
        unset: async () => true,
        mutate: async () => true,
      }),
    }
    const ctx = {
      effect(fn: () => void | (() => void)) {
        const dispose = fn()
        if (typeof dispose === 'function') cleanups.push(dispose)
      },
      get(key: string) {
        if (key === 'remote.agencyAgents') return remote
        if (key === 'configForms') return configForms
        return undefined
      },
      locale: {
        register: () => () => undefined,
        bind: bindT,
        getSnapshot: () => ({ active: currentActive }),
        subscribe: (listener: () => void) => {
          localeListeners.add(listener)
          return () => { localeListeners.delete(listener) }
        },
      },
      remote: {
        $mount: async () => async () => undefined,
      },
      slots: {
        inject(_name: string, fn: () => () => void) {
          return fn()
        },
        register(options: { name: string }, component: (props: any) => React.ReactElement) {
          if (options.name === 'settings.section') registeredSettings = component
          registeredSlots.set(options.name, component)
          return () => undefined
        },
      },
      inputTriggers: {
        registerSource(source: { name: string; candidates: (session: unknown, req: { query?: string }) => Promise<Array<{ name: string; section: string }>> }) {
          sources.push(source)
          return () => undefined
        },
      },
      sessions: {},
      conversation: {},
    }

    let disposeApply: (() => void) | undefined
    try {
      disposeApply = await apply(ctx as never)
      await new Promise(resolve => setTimeout(resolve, 0))
      const engineeringSource = sources.find((s) => s.name.endsWith(':engineering'))
      expect(engineeringSource, `missing engineering source for ${String(activeLocale)}`).toBeDefined()
      const candidates = await engineeringSource!.candidates(null, { query: '' })
      expect(candidates).toEqual([{ name: expectedName, hint: stockExpert.slug, section: expectedSection }])
      const teamsSource = sources.find((s) => s.name.endsWith(':teams'))
      expect(teamsSource).toBeDefined()
      const teamCandidates = await teamsSource!.candidates(null, { query: '' })
      expect(teamCandidates).toEqual([])

      const heroRender = registeredSlots.get('conversation.hero.options')
      const dockRender = registeredSlots.get('conversation.input.dock')
      expect(heroRender).toBeDefined()
      expect(dockRender).toBeDefined()
      const heroEl = heroRender!({ input: { draft: 'frontend', occurrences: [] } })
      const dockEl = dockRender!({ input: { draft: 'frontend', occurrences: [] }, session: { getSnapshot: () => ({ blank: false }) } })
      expect(heroEl?.props?.t).toBeTypeOf('function')
      expect(dockEl?.props?.t).toBeTypeOf('function')
      expect(heroEl.props.t('recommend.trigger')).toBe(bindT()('recommend.trigger'))
      expect(dockEl.props.t('recommend.trigger')).toBe(bindT()('recommend.trigger'))

      if (activeLocale === 'ru') {
        const registerCountBefore = sources.length
        let lexiconRefreshCount = 0
        const offLexicon = engineeringSource!.subscribeLexicon?.(null, () => { lexiconRefreshCount += 1 })
        try {
          currentActive = 'es'
          for (const listener of localeListeners) listener()
          expect(sources.length).toBe(registerCountBefore)
          expect(lexiconRefreshCount).toBe(0)
          expect(await engineeringSource!.candidates(null, { query: '' })).toEqual([
            { name: 'Frontend Developer', hint: stockExpert.slug, section: 'Ingeniería' },
          ])

          currentActive = 'zh'
          for (const listener of localeListeners) listener()
          expect(sources.length).toBe(registerCountBefore)
          expect(lexiconRefreshCount).toBe(1)
          expect(await engineeringSource!.candidates(null, { query: '' })).toEqual([
            { name: '前端开发者', hint: stockExpert.slug, section: '工程' },
          ])
        } finally {
          currentActive = activeLocale
          offLexicon?.()
        }
      }
      expect(registeredSettings).toBeDefined()
      const settingsElement = registeredSettings!({ t: bindT() })
      expect(settingsElement.props.getActive()).toBe(expectedLocale)

      const t = bindT()
      const settingsHtml = renderToStaticMarkup(React.createElement(AgencySettingsPanel, {
        ...settingsElement.props,
        t: t as never,
      }))
      expect(settingsHtml).toContain(expectedTeamsLabel)

      const buttonHtml = renderToStaticMarkup(React.createElement(AgentsButton, {
        remote: remote as never,
        getActive: settingsElement.props.getActive,
        t: t as never,
      }))
      expect(buttonHtml).toContain(t('settings.nav'))

      const discoveryHtml = renderToStaticMarkup(React.createElement(ExpertDiscovery, {
        experts: [stockExpert],
        enabled: new Set([stockExpert.slug]),
        locale: expectedLocale,
        t: t as never,
        query: '',
        busy: false,
        hasMore: false,
        onQuery: () => undefined,
        onPick: () => undefined,
        avatarSrc: () => '',
      }))
      expect(discoveryHtml).toContain(`class="aag-menu-title">${expectedSection}<`)

      const editorHtml = renderToStaticMarkup(React.createElement(CustomExpertEditor, {
        expert: { name: '', description: '', division: 'engineering', prompt: '', emoji: '🧩', avatar: 0 },
        enabled: false,
        revision: 1,
        divisions: ['engineering'],
        remote: remote as never,
        t: t as never,
        locale: expectedLocale,
        onSaved: () => undefined,
        onClose: () => undefined,
      }))
      expect(editorHtml).toContain(expectedSection)
    } finally {
      for (const cleanup of cleanups.reverse()) cleanup()
      disposeApply?.()
      ;(globalThis as any).document = originalDocument
      ;(globalThis as any).MutationObserver = originalMutationObserver
    }
  }
})

test('PromptDialog 与 LibraryConfirm 在传入 closeDialogLabel 时输出 8 语关闭标签', async () => {
  const { ru } = await import('./locales.js')
  const confirmHtml = renderToStaticMarkup(React.createElement(LibraryConfirm, {
    title: 'Подтвердить',
    confirmLabel: 'OK',
    cancelLabel: 'Отмена',
    closeDialogLabel: ru['modal.close'],
    confirm: () => undefined,
    close: () => undefined,
  }))
  assert.match(confirmHtml, /aria-label="Закрыть окно"/)
  const promptHtml = renderToStaticMarkup(React.createElement(PromptDialog, {
    value: { name: 'Эксперт', prompt: 'Текст' },
    title: 'Промпт',
    closeLabel: ru['settings.promptClose'],
    closeDialogLabel: ru['modal.close'],
    returnFocus: undefined as unknown as HTMLElement,
    onClose: () => undefined,
  }))
  assert.match(promptHtml, /aria-label="Закрыть окно"/)
})
