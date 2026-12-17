/**
 * 插件 UI 开关的原生设置契约与纯归一化工具。
 *
 * 自接入 DSH 原生设置体系（`Config` + `ctx.settings` / `configForms`）起，
 * 插件不再读写独立状态文件或暴露自定义 HTTP 设置路由；
 * 本模块保留跨宿主与客户端共用的命名空间常量、字段名、枚举及默认值规则。
 */

export const AGENCY_SETTINGS_NAMESPACE = 'agency-agents'
export const ENTRY_LOCATION_FIELD = 'entryLocation'
export const SIDEBAR_ENTRY_FIELD = 'sidebarEntry'
export const COMPOSER_RECOMMEND_FIELD = 'composerRecommend'

export const ENTRY_LOCATIONS = ['both', 'sidebar', 'settings'] as const
export type EntryLocation = (typeof ENTRY_LOCATIONS)[number]
export const DEFAULT_ENTRY_LOCATION: EntryLocation = 'both'
export const DEFAULT_COMPOSER_RECOMMEND = false

export interface AgencyUiSettings {
  entryLocation: EntryLocation
  composerRecommend: boolean
}

/** 归一化入口展示位置；无效值回退默认 `"both"`。 */
export function normalizeEntryLocation(value: unknown): EntryLocation {
  if (value === 'both' || value === 'sidebar' || value === 'settings') return value
  return DEFAULT_ENTRY_LOCATION
}

/**
 * 结合新版 `entryLocation` 与旧版 `sidebarEntry` 推导展示位置：
 * - 显式提供合法 `entryLocation` 时优先采纳；
 * - 仅残留旧字段 `sidebarEntry: true` → `'both'`，`false` → `'settings'`；
 * - 均未配置时默认 `'both'`（两边显示）。
 */
export function resolveEntryLocation(values?: { entryLocation?: unknown; sidebarEntry?: unknown } | null): EntryLocation {
  if (values && typeof values === 'object') {
    const loc = values.entryLocation
    if (loc === 'both' || loc === 'sidebar' || loc === 'settings') return loc
    if (values.sidebarEntry === true) return 'both'
    if (values.sidebarEntry === false) return 'settings'
  }
  return DEFAULT_ENTRY_LOCATION
}

/** 归一化「任务智能推荐」开关；非布尔值回退默认 `false`。 */
export function normalizeComposerRecommend(value: unknown): boolean {
  return typeof value === 'boolean' ? value : DEFAULT_COMPOSER_RECOMMEND
}

/** 将任意配置对象归一化为完整 UI 设置结构。 */
export function normalizeAgencyUiSettings(value: unknown): AgencyUiSettings {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return {
      entryLocation: DEFAULT_ENTRY_LOCATION,
      composerRecommend: DEFAULT_COMPOSER_RECOMMEND,
    }
  }
  const item = value as Record<string, unknown>
  return {
    entryLocation: resolveEntryLocation(item),
    composerRecommend: normalizeComposerRecommend(item.composerRecommend),
  }
}
