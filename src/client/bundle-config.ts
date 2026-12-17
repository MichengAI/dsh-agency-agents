import React from 'react'
import * as primitives from '@deepseek-ai/dsh-client-ui-primitives'
import type { ConfigForm, ConfigFormSnapshot, ConfigForms } from '@deepseek-ai/dsh-client-ui-settings/client'
import {
  AGENCY_SETTINGS_NAMESPACE,
  COMPOSER_RECOMMEND_FIELD,
  DEFAULT_COMPOSER_RECOMMEND,
  DEFAULT_ENTRY_LOCATION,
  ENTRY_LOCATION_FIELD,
  normalizeComposerRecommend,
  resolveEntryLocation,
  type EntryLocation,
} from '../plugin-settings.js'

export const BUNDLE_KEY = '@michengai/dsh-agency-agents'
export const SIDEBAR_PANEL_ID = 'agency-agents'
export const SIDEBAR_PANEL_ORDER = 4

export function AgencySidebarIcon(props?: { size?: number }): React.ReactElement {
  const size = props && typeof props.size === 'number' ? props.size : 16
  return React.createElement('svg', {
    viewBox: '0 0 16 16',
    width: size,
    height: size,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.3,
    'aria-hidden': 'true',
  },
    React.createElement('circle', { cx: 8, cy: 4.8, r: 3.2 }),
    React.createElement('path', { d: 'M2.5 14c0-3 2.5-5 5.5-5s5.5 2 5.5 5', strokeLinecap: 'round' }),
  )
}

export interface AgencyBundleConfigCardProps {
  t: (key: string) => string
  location?: EntryLocation
  onLocationChange?: (location: EntryLocation) => void
  errorMessage?: string | null
  enabled?: boolean
  onToggle?: (enabled: boolean) => void
  disabled?: boolean
  composerRecommendEnabled?: boolean
  onToggleComposerRecommend?: (enabled: boolean) => void
  composerRecommendDisabled?: boolean
  composerRecommendErrorMessage?: string | null
}

export function AgencyBundleConfigCard(props: AgencyBundleConfigCardProps): React.ReactElement {
  const {
    t,
    location: propLocation,
    onLocationChange,
    errorMessage,
    enabled = true,
    onToggle,
    disabled = false,
    composerRecommendEnabled = DEFAULT_COMPOSER_RECOMMEND,
    onToggleComposerRecommend,
    composerRecommendDisabled = false,
    composerRecommendErrorMessage,
  } = props

  const PrimitiveSwitch = primitives.Switch
  const PrimitiveSegmented = primitives.SegmentedControl
  const effectiveLocation: EntryLocation = propLocation ?? (enabled ? 'both' : 'settings')

  const handleLocationChange = (next: string) => {
    if (next === 'both' || next === 'sidebar' || next === 'settings') {
      if (typeof onLocationChange === 'function') {
        onLocationChange(next)
      } else if (typeof onToggle === 'function') {
        onToggle(next !== 'settings')
      }
    }
  }

  return React.createElement('div', { className: 'aag-bundle-card' },
    React.createElement('div', { key: 'entry-location', className: 'aag-bundle-row' },
      React.createElement('div', { className: 'aag-bundle-label-box' },
        React.createElement('span', { className: 'aag-bundle-title' }, t('entry.location.title') || t('bundle.sidebar.title')),
        React.createElement('span', { className: 'aag-bundle-desc' }, t('entry.location.desc') || t('bundle.sidebar.desc')),
        errorMessage ? React.createElement('span', { className: 'aag-bundle-error', role: 'alert' }, errorMessage) : null,
      ),
      PrimitiveSegmented
        ? React.createElement(PrimitiveSegmented, {
          id: 'aag-bundle-entry-location',
          value: effectiveLocation,
          onChange: handleLocationChange,
          disabled,
          label: t('entry.location.title') || t('bundle.sidebar.title'),
          options: [
            { value: 'both', label: t('entry.location.both') || '两边显示' },
            { value: 'sidebar', label: t('entry.location.sidebar') || '仅侧边栏' },
            { value: 'settings', label: t('entry.location.settings') || '仅设置' },
          ],
        })
        : (PrimitiveSwitch ? React.createElement(PrimitiveSwitch, {
          checked: effectiveLocation !== 'settings',
          onChange: (next: boolean) => handleLocationChange(next ? 'both' : 'settings'),
          disabled,
          label: t('bundle.sidebar.toggle'),
        }) : null),
    ),
    typeof onToggleComposerRecommend === 'function' && React.createElement('div', { key: 'composer-recommend', className: 'aag-bundle-row' },
      React.createElement('div', { className: 'aag-bundle-label-box' },
        React.createElement('span', { className: 'aag-bundle-title' }, t('bundle.recommend.title')),
        React.createElement('span', { className: 'aag-bundle-desc' }, t('bundle.recommend.desc')),
        composerRecommendErrorMessage ? React.createElement('span', { className: 'aag-bundle-error', role: 'alert' }, composerRecommendErrorMessage) : null,
      ),
      PrimitiveSwitch
        ? React.createElement(PrimitiveSwitch, {
          checked: composerRecommendEnabled,
          onChange: onToggleComposerRecommend,
          disabled: composerRecommendDisabled,
          label: t('bundle.recommend.toggle'),
        })
        : null,
    ),
  )
}

export interface AgencyBundleConfigWrapperProps {
  t: (key: string) => string
  getLocation: () => EntryLocation
  setLocation: (location: EntryLocation) => Promise<EntryLocation>
  getEnabled?: () => boolean
  setSidebar?: (enabled: boolean) => Promise<boolean>
  getComposerRecommendEnabled?: () => boolean
  setComposerRecommend?: (enabled: boolean) => Promise<boolean>
  isWritable?: () => boolean
  subscribe: (fn: () => void) => () => void
}

export function AgencyBundleConfigCardWrapper(props: AgencyBundleConfigWrapperProps): React.ReactElement {
  const [location, setLocation] = React.useState<EntryLocation>(props.getLocation)
  const [composerRecommendEnabled, setComposerRecommendEnabled] = React.useState(props.getComposerRecommendEnabled ? props.getComposerRecommendEnabled() : DEFAULT_COMPOSER_RECOMMEND)
  const [writable, setWritable] = React.useState<boolean>(() => props.isWritable ? props.isWritable() : true)
  const [savingLocation, setSavingLocation] = React.useState(false)
  const [savingRecommend, setSavingRecommend] = React.useState(false)
  const [locationError, setLocationError] = React.useState<string | null>(null)
  const [recommendError, setRecommendError] = React.useState<string | null>(null)

  const syncFromStore = () => {
    setLocation(props.getLocation())
    if (props.getComposerRecommendEnabled) setComposerRecommendEnabled(props.getComposerRecommendEnabled())
    if (props.isWritable) setWritable(props.isWritable())
  }

  React.useEffect(() => {
    syncFromStore()
    return props.subscribe(syncFromStore)
  }, [props.subscribe, props.getLocation, props.getComposerRecommendEnabled, props.isWritable])

  const onLocationChange = (next: EntryLocation) => {
    setSavingLocation(true)
    setLocationError(null)
    setLocation(next)
    props.setLocation(next)
      .catch((err) => {
        console.error('[agency-agents] 设置入口展示位置失败：', err)
        setLocation(props.getLocation())
        setLocationError(props.t('entry.location.saveFailed'))
      })
      .finally(() => setSavingLocation(false))
  }

  const onToggleComposerRecommend = props.setComposerRecommend ? (next: boolean) => {
    setSavingRecommend(true)
    setRecommendError(null)
    setComposerRecommendEnabled(next)
    props.setComposerRecommend!(next)
      .catch((err) => {
        console.error('[agency-agents] 设置任务智能推荐失败：', err)
        setComposerRecommendEnabled(props.getComposerRecommendEnabled ? props.getComposerRecommendEnabled() : !next)
        setRecommendError(props.t('bundle.recommend.saveFailed'))
      })
      .finally(() => setSavingRecommend(false))
  } : undefined

  return React.createElement(AgencyBundleConfigCard, {
    t: props.t,
    location,
    onLocationChange,
    errorMessage: locationError,
    disabled: savingLocation || !writable,
    composerRecommendEnabled,
    onToggleComposerRecommend,
    composerRecommendDisabled: savingRecommend || !writable,
    composerRecommendErrorMessage: recommendError,
  })
}

export interface SetupSidebarOptions {
  renderPanel: (ownerProps: any) => React.ReactNode
  ns: string
  settingsNamespace?: string
  configForms?: ConfigForms
  injectProps?: (() => Record<string, unknown>) | Record<string, unknown>
  onComposerRecommendChange?: (enabled: boolean) => void
  onLocationChange?: (location: EntryLocation) => void
}

export interface SidebarController {
  getLocation: () => EntryLocation
  setLocation: (next: EntryLocation) => Promise<EntryLocation>
  isSettingsSectionEnabled: () => boolean
  onLocationChange?: (fn: (location: EntryLocation) => void) => () => void
  isEnabled: () => boolean
  isSupported: () => boolean
  setEnabled: (next: boolean) => Promise<boolean>
  isComposerRecommendEnabled: () => boolean
  setComposerRecommend: (next: boolean) => Promise<boolean>
  isWritable: () => boolean
  destroy: () => void
}

type FormValues = Record<string, unknown>

export function setupSidebarEntry(ctx: any, options: SetupSidebarOptions): SidebarController {
  if (!ctx?.locale) {
    return {
      getLocation: () => DEFAULT_ENTRY_LOCATION,
      setLocation: async () => DEFAULT_ENTRY_LOCATION,
      isSettingsSectionEnabled: () => true,
      onLocationChange: () => () => {},
      isEnabled: () => true,
      isSupported: () => false,
      setEnabled: async () => true,
      isComposerRecommendEnabled: () => DEFAULT_COMPOSER_RECOMMEND,
      setComposerRecommend: async () => DEFAULT_COMPOSER_RECOMMEND,
      isWritable: () => false,
      destroy: () => {},
    }
  }

  const { renderPanel, ns } = options
  const settingsNamespace = options.settingsNamespace ?? AGENCY_SETTINGS_NAMESPACE

  let disposed = false
  let entryLocation: EntryLocation = DEFAULT_ENTRY_LOCATION
  let composerRecommendEnabled = DEFAULT_COMPOSER_RECOMMEND
  let writable = false
  let sidebarSupported = false
  let mainSupported = false
  let offPanel: (() => void) | null = null
  let offRow: (() => void) | null = null
  let layoutService: any
  let activeForms: ConfigForms | undefined
  let activeForm: ConfigForm<FormValues> | undefined
  let latestSnapshot: ConfigFormSnapshot<FormValues> | undefined
  let unsubscribeForm: (() => void) | undefined
  let disposeConfigFormsInject: (() => void) | undefined
  let disposeLayoutInject: (() => void) | undefined
  let offInternalService: (() => void) | undefined
  let pendingLocationWrites = 0
  let pendingRecommendWrites = 0
  const slotDisposers: Array<() => void> = []
  const listeners = new Set<() => void>()
  const locationListeners = new Set<(location: EntryLocation) => void>()

  const isSidebarEnabled = () => entryLocation === 'both' || entryLocation === 'sidebar'
  const isSettingsSectionEnabled = () => entryLocation === 'both' || entryLocation === 'settings'

  const notifyUi = () => {
    for (const listener of listeners) {
      try { listener() } catch {}
    }
  }

  const notifyLocation = () => {
    for (const listener of locationListeners) {
      try { listener(entryLocation) } catch {}
    }
  }

  const notify = (locationChanged = false) => {
    notifyUi()
    if (locationChanged) notifyLocation()
  }

  const emitLocationChange = (next: EntryLocation) => {
    if (typeof options.onLocationChange === 'function') {
      try { options.onLocationChange(next) } catch {}
    }
  }

  const emitRecommendChange = (next: boolean) => {
    if (typeof options.onComposerRecommendChange === 'function') {
      try { options.onComposerRecommendChange(next) } catch {}
    }
  }

  const sync = () => {
    if (disposed || typeof ctx.slots?.register !== 'function') return
    if (isSidebarEnabled()) {
      if (mainSupported && !offPanel) {
        try {
          const res = ctx.slots.register({
            name: 'main',
            key: SIDEBAR_PANEL_ID,
            locale: ns,
            inject: () => {
              const extra = typeof options.injectProps === 'function' ? options.injectProps() : options.injectProps
              return Object.assign({ t: ctx.locale?.bind ? ctx.locale.bind(ns) : undefined }, extra)
            },
          }, (ownerProps: any) => React.createElement('div', { className: 'aag-main-panel' }, renderPanel(ownerProps)))
          offPanel = typeof res === 'function' ? res : () => {}
        } catch {}
      }
      if (sidebarSupported && !offRow) {
        try {
          const res = ctx.slots.register({
            name: 'sidebar.panellist',
            id: SIDEBAR_PANEL_ID,
            order: SIDEBAR_PANEL_ORDER,
            label: () => ctx.locale.bind(ns)('settings.title'),
            locale: ns,
          }, (ownerProps: any) => React.createElement(AgencySidebarIcon, ownerProps))
          offRow = typeof res === 'function' ? res : () => {}
        } catch {}
      }
    } else {
      if (layoutService?.panelInfo && typeof layoutService.selectPanel === 'function') {
        try {
          if (layoutService.panelInfo.getSnapshot().activePanelId === SIDEBAR_PANEL_ID) {
            layoutService.selectPanel(null)
          }
        } catch {}
      }
      if (offRow) {
        try { offRow() } catch {}
        offRow = null
      }
      if (offPanel) {
        try { offPanel() } catch {}
        offPanel = null
      }
    }
  }

  const adoptSnapshot = (snapshot: ConfigFormSnapshot<FormValues> | undefined) => {
    if (disposed) return
    const prevLocation = entryLocation
    latestSnapshot = snapshot
    writable = snapshot?.writable === true
    const value = snapshot?.value
    if (pendingLocationWrites === 0 && value !== undefined) {
      const nextLoc = resolveEntryLocation(value as { entryLocation?: unknown; sidebarEntry?: unknown })
      if (nextLoc !== entryLocation) {
        entryLocation = nextLoc
        sync()
        emitLocationChange(entryLocation)
      }
    }
    if (pendingRecommendWrites === 0 && value !== undefined) {
      const nextRecommend = normalizeComposerRecommend(value[COMPOSER_RECOMMEND_FIELD])
      if (nextRecommend !== composerRecommendEnabled) {
        composerRecommendEnabled = nextRecommend
        emitRecommendChange(composerRecommendEnabled)
      }
    }
    notify(entryLocation !== prevLocation)
  }

  const detachForm = () => {
    const hadFormOrWritable = activeForm !== undefined || writable
    if (unsubscribeForm) {
      try { unsubscribeForm() } catch {}
      unsubscribeForm = undefined
    }
    activeForm = undefined
    latestSnapshot = undefined
    writable = false
    if (!disposed && hadFormOrWritable) notify(false)
  }

  const attachConfigForms = (forms: ConfigForms | undefined) => {
    if (disposed) return
    if (forms === undefined || typeof forms.get !== 'function') {
      detachForm()
      activeForms = undefined
      return
    }
    if (activeForms === forms && activeForm !== undefined) return
    detachForm()
    activeForms = forms
    const form = forms.get<FormValues>(settingsNamespace)
    if (!form) return
    activeForm = form
    if (typeof form.getSnapshot === 'function') {
      adoptSnapshot(form.getSnapshot())
    }
    if (typeof form.subscribe === 'function') {
      unsubscribeForm = form.subscribe(() => {
        adoptSnapshot(form.getSnapshot())
      })
    }
  }

  const setLocation = async (next: EntryLocation): Promise<EntryLocation> => {
    if (next !== 'both' && next !== 'sidebar' && next !== 'settings') {
      throw new TypeError("location must be one of 'both', 'sidebar', or 'settings'")
    }
    if (!writable || typeof activeForm?.set !== 'function') {
      throw new Error('settings form unavailable or read-only')
    }
    const previous = entryLocation
    pendingLocationWrites += 1
    try {
      entryLocation = next
      sync()
      notify(next !== previous)
      emitLocationChange(next)
      const accepted = await activeForm.set(ENTRY_LOCATION_FIELD, next)
      if (!accepted) {
        throw new Error('settings form rejected entryLocation update')
      }
      return next
    } catch (err) {
      const beforeRollback = entryLocation
      const restored = pendingLocationWrites === 1 && latestSnapshot?.value
        ? resolveEntryLocation(latestSnapshot.value as { entryLocation?: unknown; sidebarEntry?: unknown })
        : previous
      entryLocation = restored
      try {
        sync()
        emitLocationChange(restored)
      } finally {
        notify(restored !== beforeRollback)
      }
      throw err
    } finally {
      pendingLocationWrites = Math.max(0, pendingLocationWrites - 1)
      if (pendingLocationWrites === 0 && latestSnapshot !== undefined) {
        adoptSnapshot(latestSnapshot)
      }
    }
  }

  const setEnabled = async (next: boolean): Promise<boolean> => {
    await setLocation(next ? 'both' : 'settings')
    return isSidebarEnabled()
  }

  const setComposerRecommend = async (next: boolean): Promise<boolean> => {
    if (!writable || typeof activeForm?.set !== 'function') {
      throw new Error('settings form unavailable or read-only')
    }
    const previous = composerRecommendEnabled
    pendingRecommendWrites += 1
    try {
      composerRecommendEnabled = next
      notify()
      emitRecommendChange(next)
      const accepted = await activeForm.set(COMPOSER_RECOMMEND_FIELD, next)
      if (!accepted) {
        throw new Error('settings form rejected composerRecommend update')
      }
      return next
    } catch (err) {
      console.error('[agency-agents] 保存 composerRecommend 设置失败：', err)
      const restored = pendingRecommendWrites === 1 && latestSnapshot?.value
        ? normalizeComposerRecommend(latestSnapshot.value[COMPOSER_RECOMMEND_FIELD])
        : previous
      composerRecommendEnabled = restored
      try {
        emitRecommendChange(restored)
      } finally {
        notify()
      }
      throw err
    } finally {
      pendingRecommendWrites = Math.max(0, pendingRecommendWrites - 1)
      if (pendingRecommendWrites === 0 && latestSnapshot !== undefined) {
        adoptSnapshot(latestSnapshot)
      }
    }
  }

  if (options.configForms) {
    attachConfigForms(options.configForms)
  } else {
    try {
      const currentForms = typeof ctx.get === 'function' ? ctx.get('configForms') : ctx.configForms
      attachConfigForms(currentForms)
    } catch {}
    if (typeof (ctx as any).inject === 'function') {
      try {
        const res = (ctx as any).inject(['configForms'], (scoped: any) => {
          attachConfigForms(scoped?.configForms)
          return () => detachForm()
        })
        if (typeof res?.dispose === 'function') disposeConfigFormsInject = () => res.dispose()
      } catch {}
    }
    if (!disposeConfigFormsInject && typeof ctx.on === 'function') {
      try {
        const off = ctx.on('internal/service', (serviceName: unknown) => {
          if (serviceName !== 'configForms') return
          try {
            const currentForms = typeof ctx.get === 'function' ? ctx.get('configForms') : ctx.configForms
            attachConfigForms(currentForms)
          } catch {}
        })
        if (typeof off === 'function') offInternalService = off
      } catch {}
    }
  }

  if (typeof (ctx as any).inject === 'function') {
    try {
      const res = (ctx as any).inject(['layout'], (scoped: any) => {
        layoutService = scoped?.layout
      })
      if (typeof res?.dispose === 'function') disposeLayoutInject = () => res.dispose()
    } catch {}
  }

  if (typeof ctx.slots?.inject === 'function') {
    const offMainInject = ctx.slots.inject('main', () => {
      mainSupported = true
      sync()
      return () => {
        mainSupported = false
        if (offPanel) {
          try { offPanel() } catch {}
          offPanel = null
        }
      }
    })
    if (typeof offMainInject === 'function') slotDisposers.push(offMainInject)

    const offSidebarInject = ctx.slots.inject('sidebar.panellist', () => {
      sidebarSupported = true
      sync()
      return () => {
        sidebarSupported = false
        if (offRow) {
          try { offRow() } catch {}
          offRow = null
        }
      }
    })
    if (typeof offSidebarInject === 'function') slotDisposers.push(offSidebarInject)
  } else {
    mainSupported = true
    sidebarSupported = true
    sync()
  }

  if (typeof ctx.slots?.inject === 'function') {
    const offBundleInject = ctx.slots.inject('plugins.bundle.config', () => {
      return ctx.slots.register({
        name: 'plugins.bundle.config',
        key: BUNDLE_KEY,
        locale: ns,
      }, (ownerProps: any) => {
        if (ownerProps && ownerProps.view === 'summary') return null
        return React.createElement(AgencyBundleConfigCardWrapper, {
          t: ctx.locale.bind(ns),
          getLocation: () => entryLocation,
          setLocation,
          getEnabled: () => isSidebarEnabled(),
          setSidebar: setEnabled,
          getComposerRecommendEnabled: () => composerRecommendEnabled,
          setComposerRecommend,
          isWritable: () => writable,
          subscribe: (fn: () => void) => {
            listeners.add(fn)
            return () => { listeners.delete(fn) }
          },
        })
      })
    })
    if (typeof offBundleInject === 'function') slotDisposers.push(offBundleInject)
  }

  return {
    getLocation: () => entryLocation,
    setLocation,
    isSettingsSectionEnabled,
    onLocationChange: (fn: (loc: EntryLocation) => void) => {
      locationListeners.add(fn)
      return () => { locationListeners.delete(fn) }
    },
    isEnabled: () => isSidebarEnabled(),
    isSupported: () => sidebarSupported,
    setEnabled,
    isComposerRecommendEnabled: () => composerRecommendEnabled,
    setComposerRecommend,
    isWritable: () => writable,
    destroy: () => {
      disposed = true
      detachForm()
      activeForms = undefined
      if (offInternalService) {
        try { offInternalService() } catch {}
        offInternalService = undefined
      }
      if (disposeConfigFormsInject) {
        try { disposeConfigFormsInject() } catch {}
        disposeConfigFormsInject = undefined
      }
      if (disposeLayoutInject) {
        try { disposeLayoutInject() } catch {}
        disposeLayoutInject = undefined
      }
      for (const dispose of slotDisposers.splice(0).reverse()) {
        try { dispose() } catch {}
      }
      listeners.clear()
      locationListeners.clear()
      sidebarSupported = false
      mainSupported = false
      if (offRow) {
        try { offRow() } catch {}
        offRow = null
      }
      if (offPanel) {
        try { offPanel() } catch {}
        offPanel = null
      }
    },
  }
}
