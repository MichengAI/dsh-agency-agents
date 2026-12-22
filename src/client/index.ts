import { Button, Input } from './plugin-ui.js'
import * as primitives from '@deepseek-ai/dsh-client-ui-primitives'
import { SegmentedControl, SegmentedTabs } from '@deepseek-ai/dsh-client-ui-primitives'
import { LibraryCard, LibraryConfirm } from './library-ui.js'
import { Button as PrimitiveButton } from '@deepseek-ai/dsh-client-ui-primitives'
import type { AgencyTeamsRemote } from './remote.js'
import { TeamsPanel, unwrap, type TeamRemote } from './team-ui.js'
import { TEAM_CSS } from './team-style.js'
import { TeamMenu } from './team-composer.js'
import { TEAM_REFERENCE_SOURCE, insertTeamReference, teamReference } from './team-reference.js'
import { registerAgencyTeamUserText, type UserTextRegistrationOptions } from './team-user-text.js'
import { TeamLocaleContext } from './team-locale.js'
import { localizeTeam } from '../team-content-en.js'
import { teamText, type TeamLocale } from '../team-i18n.js'
import { BUILTIN_TEAMS, TEAM_CUSTOM_ID, type ExpertTeam } from '../team-contract.js'
import { PromptDialog } from "./prompt-dialog.js";
import React from 'react'
import { createPortal } from 'react-dom'
import { CategorySelect } from './category-select.js'
import { BulkActionMenu, type BulkActionMenuItem } from './bulk-action-menu.js'
import { ExpertDiscovery, DISCOVERY_CSS } from './expert-discovery.js'
import { expertTaskExample } from './task-examples.js'
import type { Context as CordisClientContext } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-client-connection/client'
import type { InputTriggerSource, ReferenceInsert, TokenSpan } from '@deepseek-ai/dsh-client-ui-input-trigger/client'
// Type-only: 拉入 api-remotes 的 ctx.remote 合并（client 侧 TypertClientRemote）。
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type { PropsLocale, SlotCore, SlotMap, TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
// Type-only: 拉入 ctx.locale 的 Context merge（跨插件协作只走服务，不做值导入）。
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import { ZH_NAME, ZH_DIVISION, EN_DIVISION } from '../names.js'
import { EXPERT_AVATAR_URLS } from './avatars.js'
import { ROSTER } from './roster.js'
import { de, en, es, fr, ja, pt, ru, zh, NS, resolveSummaryTotalKey, translateDivision, type AgencyKey } from './locales.js'
import { TYPERT_REMOTE, type AgencyAgentsEnabledState, type AgencyAgentsPrompt } from './remote.js'
import { setupSidebarEntry } from './bundle-config.js'
import { DEFAULT_EXPERT_EMOJI, type CustomExpertInput, type CatalogSnapshot } from '../expert-contract.js'
import { CustomExpertEditor, CustomDeleteDialog, CUSTOM_EDITOR_CSS } from './custom-editor.js'
import { openGlobalDraftEditor } from './global-draft-dialog.js'
import { CreateActionMenu } from './create-action-menu.js'
import { triggerChatCreation, subscribeChatPrefill, takeChatPrefill, peekChatPrefill, applyPrefillToDom } from './prefill.js'
import { acceptEnabled, acceptCatalog, catalogState, refreshCatalog, subscribeCatalog } from './catalog.js'
import { refreshTeams, teamState } from './team-cache.js'
import { installNativeTeamNames } from './native-team-names.js'
import { AgentsNavIcon, installSettingsNavIcon } from './settings-nav-icon.js'
import type { AgencyCatalogRemote, AgencyCreationRemote } from './remote.js'
import type { StoredProposal } from '../creation-tools.js'
import { normalizeAgencyLocale, personaLocale, type AgencyLocale } from '../agency-locale.js'
import { isPositiveDraftLabel, parseDraftAction, parseDraftMarker, type DraftKind } from '../creation-locale.js'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** agency-agents 客户端词条命名空间。 */
    agency: AgencyKey
  }
}

const PLUGIN_ID = '@michengai/dsh-agency-agents'

interface LineIconProps {
  readonly className?: string
  readonly size?: number
  readonly strokeWidth?: number
  readonly 'aria-hidden'?: boolean
}

function lineIcon(props: LineIconProps, ...children: React.ReactNode[]): React.ReactElement {
  const { size = 24, strokeWidth = 2, ...rest } = props
  return React.createElement('svg', {
    ...rest,
    viewBox: '0 0 24 24',
    width: size,
    height: size,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    focusable: false,
  }, ...children)
}

function Copy(props: LineIconProps): React.ReactElement {
  return lineIcon(props,
    React.createElement('rect', { x: 9, y: 9, width: 13, height: 13, rx: 2 }),
    React.createElement('path', { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' }))
}

function EditIcon(props: LineIconProps): React.ReactElement {
  return lineIcon(props,
    React.createElement('path', { d: 'M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z' }),
    React.createElement('path', { d: 'm15 5 4 4' }))
}

function TrashIcon(props: LineIconProps): React.ReactElement {
  return lineIcon(props,
    React.createElement('path', { d: 'M3 6h18' }),
    React.createElement('path', { d: 'M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6' }),
    React.createElement('path', { d: 'M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2' }))
}

function Eye(props: LineIconProps): React.ReactElement {
  return lineIcon(props,
    React.createElement('path', { d: 'M2.06 12a10.7 10.7 0 0 1 19.88 0 10.7 10.7 0 0 1-19.88 0' }),
    React.createElement('circle', { cx: 12, cy: 12, r: 3 }))
}

function Search(props: LineIconProps): React.ReactElement {
  return lineIcon(props,
    React.createElement('circle', { cx: 11, cy: 11, r: 8 }),
    React.createElement('path', { d: 'm21 21-4.3-4.3' }))
}

/**
 * RC Runtime 与 alpha UI 包会各自解析 dsh-client-ui-slots 的类型副本。
 * 仅收窄本插件实际使用的服务面，避免旧 Runtime 声明覆盖 alpha 槽位表。
 */
type ClientSlots = Pick<SlotCore, 'register'> & {
  inject(key: keyof SlotMap & string, callback: () => () => void): () => void
}

type ClientContext = CordisClientContext & {
  readonly slots: ClientSlots
  readonly sessions: unknown
  inject?(deps: readonly string[], callback: (scope: {
    readonly uiConversation?: UserTextRegistrationOptions['uiConversation']
    readonly effect?: CordisClientContext['effect']
  }) => void): void
}

/** 设置页标题旁的公开项目入口，和归档管理器保持一致。 */
export const SETTINGS_GITHUB_LINKS = [
  {
    href: 'https://github.com/MichengAI/dsh-agency-agents',
    labelKey: 'settings.viewProject',
    icon: 'github',
  },
  {
    href: 'https://github.com/MichengAI/dsh-agency-agents/issues',
    labelKey: 'settings.feedback',
    icon: 'feedback',
  },
] as const satisfies ReadonlyArray<{
  readonly href: string
  readonly labelKey: AgencyKey
  readonly icon: 'github' | 'feedback'
}>

const DIVISION_ORDER = [
  'company', 'design', 'engineering', 'finance', 'game-development', 'gis',
  'healthcare', 'hr', 'legal', 'marketing', 'paid-media', 'product', 'project-management',
  'research', 'sales', 'security', 'spatial-computing', 'specialized', 'support', 'testing',
  'supply-chain', 'academic',
]

type AvatarCategory = 'development' | 'design' | 'product' | 'research' | 'writing'

/** 头像只按视觉领域分池，设置页筛选始终使用完整的 22 个原始分区。 */
const AVATAR_CATEGORY_DIVISIONS: Readonly<Record<AvatarCategory, ReadonlySet<string>>> = {
  development: new Set(['engineering', 'game-development', 'gis', 'security', 'spatial-computing', 'testing']),
  design: new Set(['design']),
  product: new Set(['company', 'hr', 'product', 'project-management', 'sales', 'supply-chain', 'support']),
  research: new Set(['academic', 'finance', 'healthcare', 'legal', 'research']),
  writing: new Set(['marketing', 'paid-media', 'specialized']),
}

interface ExpertView {
  readonly slug: string
  readonly name: string
  readonly nameEn: string
  readonly emoji: string
  readonly division: string
  readonly divisionZh: string
  readonly divisionEn: string
  readonly description: string
  readonly descriptionEn: string
  readonly conflict?: boolean
  readonly custom?: boolean
  readonly avatar?: number
}

interface ExpertGroup<T extends ExpertView> {
  readonly division: string
  readonly divisionZh: string
  readonly experts: T[]
}

const EXPERTS: ReadonlyArray<ExpertView> = ROSTER
  .map((e) => ({
    slug: e.slug,
    name: ZH_NAME[e.slug] ?? e.nameEn,
    nameEn: e.nameEn,
    emoji: e.emoji,
    division: e.division,
    divisionZh: ZH_DIVISION[e.division] ?? e.division,
    divisionEn: EN_DIVISION[e.division] ?? e.division,
    description: e.description,
    descriptionEn: e.descriptionEn,
  }))
  .sort((a, b) => a.division.localeCompare(b.division) || a.slug.localeCompare(b.slug))

/** 按当前语言比较专家显示名，供设置页和菜单分组排序。 */
export function compareExpertName(
  a: { readonly name: string; readonly nameEn: string },
  b: { readonly name: string; readonly nameEn: string },
  active: 'zh' | 'en',
): number {
  const left = active === 'en' ? a.nameEn : a.name
  const right = active === 'en' ? b.nameEn : b.name
  return left.localeCompare(right, active === 'en' ? 'en' : 'zh')
}

function groupByDivision<T extends ExpertView>(list: ReadonlyArray<T>, active: 'zh' | 'en'): ExpertGroup<T>[] {
  const groups = new Map<string, T[]>()
  for (const e of list) {
    const arr = groups.get(e.division) ?? []
    arr.push(e)
    groups.set(e.division, arr)
  }
  return [...new Set([...DIVISION_ORDER, ...groups.keys()])].filter((d) => groups.has(d)).map((d) => ({
    division: d,
    divisionZh: ZH_DIVISION[d] ?? d,
    experts: (groups.get(d) ?? []).slice().sort((a, b) => compareExpertName(a, b, active)),
  }))
}

/** 设置页检索用的专家字段，避免把完整视图类型泄漏到筛选逻辑。 */
export interface ExpertSearchable {
  readonly slug: string
  readonly name: string
  readonly nameEn: string
  readonly division: string
  readonly divisionZh: string
  readonly divisionEn: string
  readonly description: string
  readonly descriptionEn: string
}

/** 规范化检索词：兼容全角字符，合并空白并转小写，便于中英文统一匹配。 */
export function normalizeExpertQuery(query: string): string {
  return query.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase()
}

/** 按标识、名称、分区或简介做多关键词包含匹配；空检索视为全部命中。 */
export function matchExpertQuery(expert: ExpertSearchable, query: string): boolean {
  const q = normalizeExpertQuery(query)
  if (q === '') return true
  const fields = [
    ...(!expert.slug.startsWith('custom-') ? [expert.slug] : []),
    expert.name,
    expert.nameEn,
    expert.division,
    expert.divisionZh,
    expert.divisionEn,
    expert.description,
    expert.descriptionEn,
  ].map(normalizeExpertQuery)
  return q.split(' ').every((term) => fields.some((field) => /^[a-z0-9]+$/u.test(term)
    ? (field.match(/[a-z0-9]+/gu) ?? []).some(word => term.length <= 2 ? word === term : word.startsWith(term))
    : field.includes(term)))
}

/** 先按分区收窄，再按检索词过滤。division 为空表示全部分类。 */
export function filterExperts<T extends ExpertSearchable>(
  list: ReadonlyArray<T>,
  options: { readonly query?: string; readonly division?: string },
): T[] {
  const division = options.division ?? ''
  return list.filter((expert) => (division === '' || expert.division === division) && matchExpertQuery(expert, options.query ?? ''))
}

/** 设置页分类筛选值：空值表示全部，其余完整保留所有原始分区。 */
export function expertDivisionFilterValues(): string[] {
  return ['', ...DIVISION_ORDER]
}

/** 将已启用专家稳定地移到前面，两组内部顺序不变且不修改输入数组。 */
export function sortExpertsByEnabled<T extends { readonly slug: string }>(
  list: ReadonlyArray<T>,
  enabled: ReadonlySet<string>,
): T[] {
  const active: T[] = []
  const inactive: T[] = []
  for (const expert of list) {
    if (enabled.has(expert.slug)) active.push(expert)
    else inactive.push(expert)
  }
  return [...active, ...inactive]
}

/** 按首次进入设置页时保存的顺序排列；不在单项启停后重新排序。 */
export function sortExpertsByOrder<T extends { readonly slug: string }>(
  list: ReadonlyArray<T>,
  order: ReadonlyArray<string>,
): T[] {
  const positions = new Map(order.map((slug, index) => [slug, index]))
  return list.slice().sort((left, right) => {
    const leftPosition = positions.get(left.slug) ?? Number.MAX_SAFE_INTEGER
    const rightPosition = positions.get(right.slug) ?? Number.MAX_SAFE_INTEGER
    return leftPosition - rightPosition
  })
}

/** 批量启用指定目标中未启用且非冲突的专家，返回新的启用集合与受影响数量。 */
export function bulkEnableTargets<T extends { readonly slug: string; readonly conflict?: boolean }>(
  currentEnabled: ReadonlySet<string>,
  targets: ReadonlyArray<T>,
): { nextEnabled: Set<string>; affectedCount: number } {
  const next = new Set(currentEnabled)
  let affectedCount = 0
  for (const target of targets) {
    if (target.conflict) continue
    if (!next.has(target.slug)) {
      next.add(target.slug)
      affectedCount++
    }
  }
  return { nextEnabled: next, affectedCount }
}

/** 批量停用指定目标中的已启用专家，返回新的启用集合与受影响数量。 */
export function bulkDisableTargets<T extends { readonly slug: string }>(
  currentEnabled: ReadonlySet<string>,
  targets: ReadonlyArray<T>,
): { nextEnabled: Set<string>; affectedCount: number } {
  const targetSlugs = new Set(targets.map((item) => item.slug))
  const next = new Set<string>()
  let affectedCount = 0
  for (const slug of currentEnabled) {
    if (targetSlugs.has(slug)) {
      affectedCount++
    } else {
      next.add(slug)
    }
  }
  return { nextEnabled: next, affectedCount }
}

export type BulkOperationPlan =
  | { readonly type: 'enable'; readonly targets: ReadonlyArray<{ readonly slug: string; readonly conflict?: boolean }> }
  | { readonly type: 'disable-targets'; readonly targets: ReadonlyArray<{ readonly slug: string }> }
  | { readonly type: 'disable-all' }

/**
 * 在确认执行时刻，根据执行时的最新名册状态动态计算提交集合。
 * 显式区分 enable、disable-targets 与 disable-all，消除 UI 标志导致的意外全量清空。
 */
export function resolveBulkNextEnabled(
  currentEnabled: ReadonlySet<string>,
  plan: BulkOperationPlan,
): Set<string> {
  switch (plan.type) {
    case 'enable':
      return bulkEnableTargets(currentEnabled, plan.targets).nextEnabled
    case 'disable-targets':
      return bulkDisableTargets(currentEnabled, plan.targets).nextEnabled
    case 'disable-all':
      return new Set<string>()
  }
}

/**
 * 纯调度函数：在执行批量提交时原子获取最新状态、计算最新集合、执行乐观更新并提交远程接口。
 * 生产路径与测试均 100% 依赖此调度器，消除测试与生产脱节的死代码。
 */
export async function performBulkCommit(
  getFreshState: () => EnabledState | null,
  plan: BulkOperationPlan,
  handlers: {
    onOptimistic(current: EnabledState, next: Set<string>): void
    write(next: Set<string>, revision: number): Promise<EnabledState>
  },
): Promise<EnabledState | null> {
  const current = getFreshState()
  if (current === null) return null
  const next = resolveBulkNextEnabled(current.enabled, plan)
  handlers.onOptimistic(current, next)
  return handlers.write(next, current.revision)
}

/** 根据 slug 稳定分配复用头像；空头像池安全回退为第 0 项。 */
export function expertAvatarIndex(slug: string, avatarCount: number): number {
  if (avatarCount <= 0) return 0
  let hash = 2166136261
  for (let index = 0; index < slug.length; index += 1) {
    hash = Math.imul(hash ^ slug.charCodeAt(index), 16777619)
  }
  return (hash >>> 0) % avatarCount
}

/** 五大业务分类各自使用独立头像池，降低同屏重复并保持专家形象稳定。 */
export const EXPERT_AVATAR_POOL_INDEXES = {
  development: [1, 5, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18],
  writing: [3, 7, 19, 20, 21, 22, 23, 24],
  product: [0, 8, 25, 26, 27, 28],
  research: [2, 4, 29, 30, 31, 32],
  design: [6, 33, 34, 35],
} as const satisfies Readonly<Record<AvatarCategory, ReadonlyArray<number>>>

const ALL_EXPERT_AVATAR_INDEXES = Object.values(EXPERT_AVATAR_POOL_INDEXES).flat()

function expertCategoryForDivision(division: string): AvatarCategory | undefined {
  return (Object.entries(AVATAR_CATEGORY_DIVISIONS) as ReadonlyArray<
    readonly [AvatarCategory, ReadonlySet<string>]
  >).find(([, divisions]) => divisions.has(division))?.[0]
}

function expertAvatarKey(slug: string, division: string): string {
  return `${division}\u0000${slug}`
}

/**
 * 对当前花名册做分类内轮转分配，确保全部头像都被使用，且复用次数差不超过 1。
 * 排序和映射只在模块加载时计算一次，不增加卡片渲染开销。
 */
const EXPERT_AVATAR_INDEX_BY_KEY = new Map<string, number>()
for (const [category, pool] of Object.entries(EXPERT_AVATAR_POOL_INDEXES) as ReadonlyArray<
  readonly [AvatarCategory, ReadonlyArray<number>]
>) {
  const experts = EXPERTS
    .filter((expert) => AVATAR_CATEGORY_DIVISIONS[category].has(expert.division))
    .slice()
    .sort((left, right) => left.slug.localeCompare(right.slug, 'en'))
  experts.forEach((expert, index) => {
    EXPERT_AVATAR_INDEX_BY_KEY.set(expertAvatarKey(expert.slug, expert.division), pool[index % pool.length] ?? 0)
  })
}

/** 当前花名册使用均衡映射；未知专家或分区安全回退为稳定哈希。 */
export function expertAvatarIndexForDivision(slug: string, division: string): number {
  const mapped = EXPERT_AVATAR_INDEX_BY_KEY.get(expertAvatarKey(slug, division))
  if (mapped !== undefined) return mapped
  const category = expertCategoryForDivision(division)
  const pool: ReadonlyArray<number> = category === undefined
    ? ALL_EXPERT_AVATAR_INDEXES
    : EXPERT_AVATAR_POOL_INDEXES[category]
  return pool[expertAvatarIndex(slug, pool.length)] ?? 0
}

/** 按当前 locale 取专家显示名：en 用花名册英文名，其余用中文名。 */
function displayName(e: ExpertView, active: 'zh' | 'en'): string {
  return active === 'en' ? e.nameEn : e.name
}

/** 候选名称只保留专家名。选择菜单使用头像，不再把 emoji 写进可见文字。 */
export function inputTriggerCandidateName(
  expert: Pick<ExpertView, 'name' | 'nameEn'>,
  active: 'zh' | 'en',
): string {
  return active === 'en' ? expert.nameEn : expert.name
}

function menuAvatar(expert: Pick<ExpertView, 'slug' | 'division' | 'custom' | 'avatar'>): string {
  const index = expert.custom ? expert.avatar ?? 0 : expertAvatarIndexForDivision(expert.slug, expert.division)
  return EXPERT_AVATAR_URLS[index] ?? EXPERT_AVATAR_URLS[0]
}

/** 选中候选后按内部标识还原纯专家名，防止展示用 emoji 进入召唤标签。 */
export function inputTriggerPickName(slug: string, fallbackName: string, active: 'zh' | 'en'): string {
  const expert = EXPERTS.find((item) => item.slug === slug)
  return expert === undefined ? fallbackName : displayName(expert, active)
}

/** 统一生成宿主可识别的专家提及文本，避免重复 @ 或将展示 emoji 写入草稿。 */
export function formatExpertMention(name: string): string {
  return `@${name.trim().replace(/^@+/, '')}`
}

/** 使用不换行空格分隔专家引用，避免消息渲染层折叠相邻 chip 的普通空格。 */
export function formatExpertMentionInsertion(name: string): string {
  return `${formatExpertMention(name)}\u00A0`
}

/** 仅公开已启用专家的本地化名称，供宿主扫描并装饰 @名称 纯文本引用。 */
export function buildExpertMentionLexicon(
  experts: ReadonlyArray<{ readonly slug: string; readonly name: string; readonly nameEn: string }>,
  enabled: ReadonlySet<string>,
  active: 'zh' | 'en',
): string[] {
  return experts
    .filter((expert) => enabled.has(expert.slug))
    .map((expert) => active === 'en' ? expert.nameEn : expert.name)
}

/** 按当前 locale 取 @ 菜单与设置页分类显示名；优先使用 8 语词典，未知分区安全回退原值。 */
export function inputTriggerSourceName(division: string, active: 'zh' | 'en', t?: (key: AgencyKey) => string): string {
  return translateDivision(division, t, active === 'en' ? EN_DIVISION : ZH_DIVISION)
}

/** 引用所有者必须跨语言稳定，避免草稿中的 chip 在切换界面语言后失去序列化器。 */
export function inputTriggerSourceId(division: string): string {
  return `${PLUGIN_ID}:${division}`
}

/** 专家引用使用宿主内置代理图标。宿主不认识 appearance 时会忽略该字段，仍显示默认 @ 标记。 */
export interface ExpertReference extends ReferenceInsert {
  readonly appearance: 'session'
}

/** 将专家投影为宿主的原子引用；slug 仅作为内部 ref，不进入标签、剪贴板或模型文本。 */
export function buildExpertReference(
  expert: Pick<ExpertView, 'slug' | 'name' | 'nameEn' | 'emoji' | 'division' | 'custom'>,
  active: 'zh' | 'en',
): ExpertReference {
  const name = active === 'en' ? expert.nameEn : expert.name
  return {
    source: inputTriggerSourceId(expert.division),
    ref: expert.slug,
    label: name,
    // 0.2.0-rc 的输入触发类型尚未声明该字段；认识它的宿主渲染为内置代理图标。
    appearance: 'session',
    clipboardText: formatExpertMentionInsertion(name),
  }
}

/** 名册更新后仍可发送旧草稿，但不向用户或模型泄露已失效的内部标识。 */
export function expertMentionFromReference(slug: string, active: 'zh' | 'en', experts: readonly ExpertView[] = EXPERTS): string {
  const expert = experts.find((item) => item.slug === slug)
  if (expert === undefined) {
    return active === 'en'
      ? '@Removed expert (please reselect)\u00A0'
      : '@已移除专家（请重新选择）\u00A0'
  }
  return formatExpertMentionInsertion(displayName(expert, active))
}

/** 按当前 locale 取专家简介：en 用原始英文描述（缺失时回退中文），其余用中文描述。 */
function displayDescription(e: ExpertView, active: 'zh' | 'en'): string {
  return active === 'en' && e.descriptionEn !== '' ? e.descriptionEn : e.description
}

// @ 菜单里使用稳定分区 ID；这里放开名称列，让带图标的专家名称整行显示。
const EXPERT_MENU_ITEM_SELECTORS = DIVISION_ORDER
  .map((division) => inputTriggerSourceId(division))
  .map((name) => `[role="listbox"] div[data-source=${JSON.stringify(name)}] ~ button`)
const MENU_NAME_OVERRIDE = EXPERT_MENU_ITEM_SELECTORS
  .map((selector) => `${selector} span:last-child`)
  .join(',')
const EXPERT_MENU_NAME_STYLE = 'flex:1 1 auto;max-width:none;min-width:0'
import { RecommendBar, resolveRecommendInputs } from './recommend-bar.js'

export const COMPOSER_CSS = '.aag-btn-wrap{position:relative;order:1;display:inline-flex;flex:0 1 auto;min-width:0;max-width:100%}.aag-btn-wrap>span{display:inline-flex;flex:0 1 auto;min-width:0;max-width:100%}.aag-btn-wrap button{color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px;font-weight:500;padding:0 4px 0 8px;flex:0 1 auto;min-width:0;max-width:100%;overflow:hidden}.aag-btn-wrap button>span:not(.aag-btn-label){flex:0 0 auto}.aag-btn-wrap button:hover:not(:disabled),.aag-btn-wrap button[aria-expanded="true"]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}.aag-btn-label{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.aag-btn-chevron{display:inline-flex;flex:0 0 auto;color:var(--dsw-alias-label-caption);transition:transform 120ms ease}.aag-btn-chevron-open,.aag-btn-wrap button[aria-expanded="true"] .aag-btn-chevron{transform:rotate(180deg)}@container (width<=460px){.aag-btn-label{display:none}.aag-btn-wrap button{padding:0 2px;gap:2px}}.aag-menu{position:absolute;bottom:calc(100% + 4px);left:0;box-sizing:border-box;padding:4px;display:flex;flex-direction:column;gap:0;width:300px;max-width:360px;max-height:calc(100dvh - 24px);overflow-y:auto;border:0;border-radius:var(--dsw-radius-panel,16px);background:var(--dsw-alias-bg-layer-2);--dsw-elevation-stroke-color:var(--dsw-alias-border-l1);box-shadow:var(--dsw-elevation-prominent);z-index:10000}.aag-menu[data-placement="below"]{top:calc(100% + 4px);bottom:auto}.aag-menu-title{padding:8px 10px;font-size:12px;line-height:16px;color:var(--dsw-alias-label-tertiary)}.aag-menu-item{display:flex;align-items:center;gap:8px;width:100%;min-height:40px;padding:8px 10px;border:none;border-radius:var(--dsw-radius-md,10px);background:transparent;cursor:pointer;text-align:left;font-size:14px;line-height:22px;color:var(--dsw-alias-label-primary);box-sizing:border-box}.aag-menu-item:hover{background:var(--dsw-alias-interactive-bg-hover)}.aag-menu-empty{padding:8px 10px;color:var(--dsw-alias-label-secondary);font-size:13px}'
// 设置页版式对齐 dsh-skills-manager：工具栏 + 汇总条 + 分组卡片 + 行内启停按钮。
export const SETTINGS_CSS = `
.aag-section{box-sizing:border-box;display:flex;min-width:0;width:100%;flex-direction:column;gap:16px;padding:0 0 32px;color:var(--dsw-alias-label-primary)}
.aag-section-card{box-sizing:border-box;display:flex;flex-direction:column;gap:12px;padding:18px 20px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1);border-radius:var(--dsw-radius-lg,16px);margin-bottom:16px}
.aag-toolbar{display:flex;flex-direction:column;gap:8px;padding-bottom:12px}
.aag-title-row{display:flex;align-items:center;gap:8px 12px;min-width:0;flex-wrap:wrap}
.aag-settings-links{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.aag-title{margin:0;font-size:24px;line-height:32px;font-weight:600;letter-spacing:-.4px}
.aag-desc{margin:0;font-size:13px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.aag-note{overflow:hidden;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;text-overflow:ellipsis;white-space:nowrap}
.aag-error{color:var(--dsw-alias-state-error-primary);font-size:13px;line-height:20px}
.aag-filters{display:flex;align-items:flex-end;gap:10px;width:100%;min-width:0;max-width:100%}
.aag-field{display:flex;min-width:0;flex:1;flex-direction:column;gap:6px}
.aag-field-source,.aag-field-category,.aag-field-status{flex:0 0 auto;width:auto;max-width:100%}
.aag-field-search{flex:1 1 0;min-width:0;max-width:100%}
.aag-search-wrap{display:flex;align-items:center;width:100%;min-width:0;max-width:100%}
.aag-search{box-sizing:border-box;width:100%;min-width:0;max-width:100%}
.aag-empty{display:flex;flex-direction:column;align-items:center;gap:12px;padding:28px 16px;border:0.5px dashed var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px;text-align:center}
@media (max-width:560px){.aag-toolbar,.aag-title-row{flex-wrap:wrap}.aag-filters:not(.aag-card-filters){flex-direction:column;align-items:stretch}.aag-filters:not(.aag-card-filters) .aag-field-category,.aag-filters:not(.aag-card-filters) .aag-field-search{flex:none}}
`
// 标题固定占两行。卡片高度必须和这个占位一致，虚拟列表不能再测量视口里的第一张卡。
const EXPERT_CARD_GAP = 10
const EXPERT_CARD_NAME_HEIGHT = 44
const EXPERT_CARD_HEIGHT = 191
const EXPERT_CARD_ROW = EXPERT_CARD_HEIGHT + EXPERT_CARD_GAP

export const CARD_SETTINGS_CSS = `
.aag-section{container-type:inline-size}
.aag-toolbar{display:flex;align-items:flex-start;gap:12px;min-height:36px;padding:0}
.aag-title-row{display:flex;flex:1;align-items:center;gap:8px 12px;min-width:0;flex-wrap:wrap}
.aag-title{font-size:24px;line-height:32px;font-weight:600;letter-spacing:-.4px;white-space:nowrap}
.aag-header-stat{display:inline-flex;align-items:baseline;gap:5px;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px;white-space:nowrap}
.aag-header-stat strong{color:var(--dsw-alias-label-primary);font-weight:500}
.aag-card-action:focus-visible{outline:2px solid var(--dsw-alias-label-secondary);outline-offset:2px}
.aag-card-filters{align-items:center;justify-content:flex-start;flex-wrap:wrap;gap:8px 12px;min-width:0}
.aag-filter-actions{display:flex;align-items:center;gap:8px;margin-left:auto;flex:0 0 auto}
.aag-icon-btn{box-sizing:border-box;width:22px!important;min-width:22px!important;height:22px!important;padding:0!important;border-radius:var(--dsw-radius-sm,8px);background:transparent;color:var(--dsw-alias-label-secondary);display:inline-flex;align-items:center;justify-content:center}
.aag-icon-btn svg{display:block;width:16px;height:16px}
.aag-icon-btn:hover:not(:disabled):not(.is-danger){color:var(--dsw-alias-link)!important;border-color:var(--dsw-alias-link)!important;background:transparent!important}
.aag-card-filters .aag-field-source,.aag-card-filters .aag-field-category,.aag-card-filters .aag-field-status{flex:0 0 auto;width:auto;max-width:none}
.aag-card-filters .aag-field-search{flex:1 1 0;min-width:0;width:100%}
.aag-card-filters .aag-field>span{display:inline-flex;width:auto;max-width:none}
@media(max-width:560px){.aag-card-filters{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;align-items:center}.aag-card-filters .aag-field{flex:none;width:100%;margin:0}.aag-card-filters .aag-field-source,.aag-card-filters .aag-field-category,.aag-card-filters .aag-field-status{width:100%}.aag-card-filters .aag-field-source .aag-select-wrap,.aag-card-filters .aag-field-category .aag-select-wrap,.aag-card-filters .aag-field-status .aag-select-wrap{display:block!important;width:100%}.aag-card-filters .aag-field-source .aag-menu-select-trigger,.aag-card-filters .aag-field-category .aag-menu-select-trigger,.aag-card-filters .aag-field-status .aag-menu-select-trigger{width:100%!important;min-height:32px;padding:0 6px!important}.aag-card-filters .aag-field-search{grid-column:1/-1;width:100%;min-width:0}.aag-card-filters .aag-field-search .aag-search-wrap{width:100%!important}.aag-card-filters .aag-field-search .aag-search{width:100%!important;max-width:100%!important;box-sizing:border-box}.aag-card-filters .aag-field-search input{width:100%!important;box-sizing:border-box}.aag-card-filters .aag-filter-actions{grid-column:1/-1;margin-left:0;display:flex;align-items:center;justify-content:flex-end;gap:8px;width:100%}}
.aag-search-wrap{display:flex;align-items:center;width:100%;min-width:0;max-width:100%}
.aag-search-wrap>.aag-search{width:100%;min-width:0;max-width:100%}
.aag-search-wrap>.aag-search input::placeholder{color:var(--dsw-alias-label-dimmed)}
.aag-expert-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 12px;margin-top:2px}
.aag-expert-window{position:relative;margin-top:2px;overflow-anchor:none}.aag-expert-window>.aag-expert-grid{position:absolute;right:0;left:0;margin-top:0}
.aag-expert-card{display:grid;box-sizing:border-box;min-width:0;height:${EXPERT_CARD_HEIGHT}px;min-height:${EXPERT_CARD_HEIGHT}px;overflow:hidden;grid-template-rows:minmax(141px,1fr) 32px;border:0.5px solid var(--dsw-alias-border-l2);border-radius:var(--dsw-radius-md,12px);background:var(--dsw-alias-bg-layer-1)}
.aag-expert-card:hover{border-color:var(--dsw-alias-border-l3)}
.aag-card-body{position:relative;display:flex;flex-direction:column;min-width:0;padding:12px 14px 10px;height:100%;box-sizing:border-box}
.aag-card-header{position:relative;display:grid;min-width:0;grid-template-columns:44px minmax(0,1fr);column-gap:10px;align-items:center}
.aag-expert-avatar{display:block;width:44px;height:44px;border:0;border-radius:50%;corner-shape:round;background:var(--dsw-alias-bg-layer-3);object-fit:cover;object-position:center 20%}
.aag-card-identity{display:flex;min-width:0;flex-direction:column;padding-right:48px}
.aag-card-name{display:flex;flex-direction:column;justify-content:flex-start;overflow:hidden;height:${EXPERT_CARD_NAME_HEIGHT}px;min-height:${EXPERT_CARD_NAME_HEIGHT}px}
.aag-card-name-text{display:-webkit-box;overflow:hidden;font-size:16px;font-weight:650;line-height:22px;-webkit-box-orient:vertical;-webkit-line-clamp:1}
.aag-card-division{margin-top:2px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;display:flex;align-items:center;flex-wrap:wrap;gap:6px}
.aag-division-pill{display:inline-flex;align-items:center;height:20px;padding:0 7px;border-radius:var(--dsw-radius-xs,4px);background:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,0.06));border:0.5px solid var(--dsw-alias-border-l1,rgba(255,255,255,0.1));color:var(--dsw-alias-label-secondary);font-size:11px;font-weight:500;letter-spacing:0.2px}
.aag-card-description{flex:1;display:-webkit-box;margin:8px 0 0;overflow:hidden;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.5;-webkit-box-orient:vertical;-webkit-line-clamp:3}
.aag-card-actions{display:flex;align-items:stretch;height:32px;min-height:32px;max-height:32px;border-top:0.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2)}
.aag-card-action{display:inline-flex;align-items:center;justify-content:center;gap:6px;flex:1 1 0;min-width:0;height:32px;min-height:32px;padding:0 8px;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;font-weight:500;line-height:18px;white-space:nowrap;cursor:pointer;transition:color 120ms ease,background 120ms ease}
.aag-card-action svg{flex-shrink:0;width:15px;height:15px;opacity:.85;transition:opacity 120ms ease}
.aag-card-action:hover:not(:disabled) svg{opacity:1}
.aag-card-action+.aag-card-action{border-left:0.5px solid var(--dsw-alias-border-l2)}
.aag-card-action:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.aag-card-action:disabled{opacity:.5;cursor:default}
.aag-card-action-danger{color:var(--dsw-alias-state-error-primary)}
.aag-card-action-danger:hover:not(:disabled){background:var(--dsw-alias-state-error-tertiary,rgba(239,68,68,0.1))}
.aag-card-action span.aag-card-action-text{display:none}
.aag-card-action{padding:0 4px}
.aag-switch{position:absolute;top:0;right:0;display:flex;align-items:center;flex-direction:column;gap:3px}
.aag-switch-state{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;white-space:nowrap}
.aag-prompt-body{display:block;box-sizing:border-box;height:min(560px,calc(100vh - 220px));min-height:240px;margin:0;padding:12px 14px;resize:none;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:12.5px;line-height:1.75;letter-spacing:0.01em;border:0.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);border-radius:var(--dsw-radius-md,12px)}
.aag-prompt-body::-webkit-scrollbar{width:6px;height:6px}
.aag-prompt-body::-webkit-scrollbar-thumb{background:var(--dsw-alias-border-l3);border-radius:999px}
.aag-prompt-body:focus,.aag-prompt-body:focus-visible{border-color:var(--dsw-alias-brand-primary);outline:none;box-shadow:none}
@container (max-width:519px){.aag-expert-grid{grid-template-columns:1fr}.aag-title-row{gap:8px 12px}.aag-settings-links{flex-basis:100%}}
@container (max-width:430px){.aag-card-body{grid-template-columns:40px minmax(0,1fr);column-gap:10px}.aag-expert-avatar{width:40px;height:40px}.aag-card-name{font-size:16px;line-height:22px}}
`

const BUNDLE_CONFIG_CSS = `
.aag-bundle-card{display:flex;flex-direction:column;gap:12px;padding:4px 0}
.aag-bundle-row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:8px 0;border-bottom:1px solid var(--dsw-alias-border-l3,rgba(128,128,128,0.15))}
.aag-bundle-row:last-child{border-bottom:none}
.aag-bundle-label-box{display:flex;flex-direction:column;gap:4px;flex:1 1 auto;min-width:0}
.aag-bundle-title{font-size:13px;font-weight:500;color:var(--dsw-alias-label-primary,#ffffff);line-height:18px}
.aag-bundle-desc{font-size:12px;color:var(--dsw-alias-label-tertiary,#8c8c8c);line-height:16px}
.aag-bundle-error{font-size:12px;line-height:16px;color:var(--dsw-alias-state-error-primary,#ef7272);margin-top:2px}
.aag-main-panel{box-sizing:border-box;height:100%;min-height:0;overflow-y:auto;display:flex;flex-direction:column;align-items:center;padding:24px 16px 48px}
.aag-main-panel>*{width:100%;max-width:960px}
`

export const RECOMMEND_BAR_CSS = `
.aag-hero-options-recommend{display:inline-flex;align-items:center}
.aag-dock-right-recommend{box-sizing:border-box;width:calc(100% - var(--dsh-composer-side-clearance, 20px) - var(--dsh-composer-side-clearance, 20px));max-width:var(--dsh-composer-card-max-width,768px);margin:0 auto;display:flex;justify-content:flex-end;align-items:center;padding:2px 0 6px}
.aag-recommend-menu-list,.aag-hero-options-recommend [role="menu"],.aag-dock-right-recommend [role="menu"]{max-height:min(380px, calc(100vh - 180px))}
.aag-hero-recommend-seat{max-width:min(100%,240px);color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px;font-weight:500;padding:0 4px 0 8px;animation:aagFadeIn 160ms cubic-bezier(0,0,0.2,1)}
.aag-hero-recommend-seat:hover:not(:disabled),.aag-hero-recommend-seat[aria-expanded="true"]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-secondary)}
.aag-hero-recommend-icon{color:var(--dsw-alias-brand,#3b82f6);flex:none}
.aag-hero-recommend-label{text-overflow:ellipsis;white-space:nowrap;min-width:0;overflow:hidden}
.aag-hero-recommend-badge{font-size:11px;font-weight:600;padding:0 5px;height:16px;border-radius:999px;background:var(--dsw-alias-brand-bg,rgba(37,99,235,0.25));color:var(--dsw-alias-brand,#60a5fa);display:inline-flex;align-items:center;justify-content:center;line-height:1}
.aag-hero-recommend-chevron{display:inline-flex;flex:0 0 auto;color:var(--dsw-alias-label-caption,#64748b);transition:transform 120ms ease}
.aag-hero-recommend-chevron-open,.aag-hero-recommend-seat[aria-expanded="true"] .aag-hero-recommend-chevron{transform:rotate(180deg)}
.aag-hero-menu-item{display:flex;flex-direction:column;gap:3px;max-width:320px;padding:2px 0}
.aag-hero-menu-item-row1{display:flex;align-items:center;justify-content:space-between;gap:8px}
.aag-hero-menu-item-name{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary)}
.aag-hero-menu-item-tag{font-size:10.5px;color:var(--dsw-alias-brand,#60a5fa);background:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,0.06));padding:1px 5px;border-radius:4px}
.aag-hero-menu-item-desc{font-size:12px;line-height:16px;color:var(--dsw-alias-label-caption,#9e9ea3);white-space:normal}
@keyframes aagFadeIn{from{opacity:0;transform:translateY(2px)}to{opacity:1;transform:translateY(0)}}
`

import { PLUGIN_UI_CSS } from './plugin-ui.js'

export const CSS = PLUGIN_UI_CSS + TEAM_CSS + COMPOSER_CSS + SETTINGS_CSS + CARD_SETTINGS_CSS + DISCOVERY_CSS + BUNDLE_CONFIG_CSS + RECOMMEND_BAR_CSS
  + MENU_NAME_OVERRIDE + `{${EXPERT_MENU_NAME_STYLE}}`

/** 本插件 Remote 命名空间的 client 侧 face（ctx.remote.agencyAgents 的形状）。 */
export interface AgencyAgentsRemoteApi extends AgencyCatalogRemote, Partial<AgencyTeamsRemote>, AgencyCreationRemote {
  getEnabled(): Promise<RemoteResult<AgencyAgentsEnabledState>>
  setEnabled(enabled: string[], expectedRevision: number): Promise<RemoteResult<AgencyAgentsEnabledState>>
  getPrompt(slug: string, division: string): Promise<RemoteResult<AgencyAgentsPrompt>>
}

interface EnabledState {
  readonly enabled: ReadonlySet<string>
  readonly revision: number
  readonly experts: readonly ExpertView[]
}

/** 将写失败映射到 agency 词条；非冲突错误返回 null，由调用方展示原始消息。 */
export function writeErrorKey(error: unknown, options?: { readonly refreshed?: boolean }): AgencyKey | null {
  if (error instanceof Error && error.message.includes('changed since it was read')) {
    if (options?.refreshed === true) return 'error.conflict.refreshed'
    if (options?.refreshed === false) return 'error.conflict.refreshFailed'
    return 'error.conflict'
  }
  return null
}

/** 写失败时的用户可见文案。冲突场景必须显式传入 refreshed；传入 t 时按当前语言翻译。 */
export function writeErrorMessage(
  error: unknown,
  options?: { readonly refreshed?: boolean; readonly t?: (key: AgencyKey) => string },
): string {
  const key = writeErrorKey(error, options)
  if (key !== null) return (options?.t ?? ((item: AgencyKey) => zh[item]))(key)
  return error instanceof Error ? error.message : String(error)
}

async function readEnabled(remote: AgencyAgentsRemoteApi): Promise<EnabledState> {
  return refreshCatalog(remote)
}

export async function writeEnabled(remote: AgencyAgentsRemoteApi, enabled: ReadonlySet<string>, expectedRevision: number): Promise<EnabledState> {
  const result = await remote.setEnabled([...enabled], expectedRevision)
  if (!result.ok) throw new Error(result.error.message)
  return acceptEnabled(remote, result.value)
}

async function readPrompt(remote: AgencyAgentsRemoteApi, slug: string, division: string): Promise<string> {
  const result = await remote.getPrompt(slug, division)
  if (!result.ok) throw new Error(result.error.message)
  return result.value.prompt
}

function expertIcon(): React.ReactElement {
  return React.createElement('svg', { viewBox: '0 0 16 16', width: 14, height: 14, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
    React.createElement('path', { d: 'M8 2.5l1.15 2.35 2.35 1.15-2.35 1.15L8 9.5l-1.15-2.35L4.5 6l2.35-1.15z' }),
    React.createElement('path', { d: 'M12.75 10.25l.55 1.2 1.2.55-1.2.55-.55 1.2-.55-1.2-1.2-.55 1.2-.55z' }))
}

function chevronDownIcon(open?: boolean): React.ReactElement {
  return React.createElement('span', {
    className: `aag-btn-chevron${open ? ' aag-btn-chevron-open' : ''}`,
    'aria-hidden': 'true',
  }, React.createElement('svg', {
    viewBox: '0 0 16 16',
    width: 12,
    height: 12,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  }, React.createElement('path', { d: 'M4 6l4 4 4-4' })))
}

function teamTabIcon(): React.ReactElement {
  return React.createElement('svg', { viewBox: '0 0 16 16', width: 14, height: 14, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
    React.createElement('circle', { cx: 6, cy: 5, r: 2.5 }),
    React.createElement('path', { d: 'M2 13.5v-.75A3.25 3.25 0 0 1 5.25 9.5h1.5A3.25 3.25 0 0 1 10 12.75v.75' }),
    React.createElement('circle', { cx: 11.5, cy: 5.5, r: 2 }),
    React.createElement('path', { d: 'M11 9.5a2.75 2.75 0 0 1 3 2.75v1.25' }))
}

/** GitHub 品牌标识未由宿主图标库提供，内联以保持离线可用和主题适配。 */
function githubMark16(): React.ReactElement {
  return React.createElement('svg', { viewBox: '0 0 16 16', width: 16, height: 16, 'aria-hidden': true, focusable: false },
    React.createElement('path', { fill: 'currentColor', d: 'M8 0a8 8 0 0 0-2.53 15.59c.4.074.547-.173.547-.385 0-.19-.007-.693-.01-1.36-2.226.484-2.695-1.073-2.695-1.073-.364-.924-.89-1.17-.89-1.17-.726-.496.055-.486.055-.486.803.056 1.225.824 1.225.824.714 1.223 1.872.87 2.328.665.072-.517.28-.87.508-1.07-1.777-.202-3.645-.888-3.645-3.956 0-.874.31-1.588.823-2.148-.083-.202-.357-1.017.078-2.12 0 0 .672-.215 2.2.82A7.65 7.65 0 0 1 8 4.8c.68.003 1.365.092 2.004.27 1.527-1.035 2.197-.82 2.197-.82.437 1.103.162 1.918.08 2.12.513.56.822 1.274.822 2.148 0 3.076-1.872 3.752-3.654 3.95.288.248.544.735.544 1.482 0 1.07-.01 1.932-.01 2.195 0 .214.144.463.55.384A8.001 8.001 0 0 0 8 0Z' }))
}

const IconEditOutlineRegular = ((primitives as Record<string, unknown>).IconListPenOutlineMedium || (primitives as Record<string, unknown>).IconListPenOutlineRegular || (primitives as Record<string, unknown>).IconEditOutlineRegular) as React.ComponentType<{ size?: number }>

function feedbackMark16(): React.ReactElement {
  return React.createElement(IconEditOutlineRegular, { size: 14 })
}

function settingsGithubLinks(t: TranslateNS<'agency'>): React.ReactElement {
  return React.createElement('div', { className: 'aag-settings-links' }, SETTINGS_GITHUB_LINKS.map((link) => React.createElement(PrimitiveButton, {
    key: link.href,
    variant: 'outline',
    size: 'sm',
    'aria-label': t(link.labelKey),
    icon: link.icon === 'github' ? githubMark16() : feedbackMark16(),
    onClick: () => window.open(link.href, '_blank', 'noreferrer'),
  }, t(link.labelKey))))
}

/** 工具栏菜单不能接管焦点，否则 Lexical 无法按检测坐标插入原子引用。 */
export function keepComposerFocus(event: { preventDefault(): void }): void {
  event.preventDefault()
}

export type ExpertMenuPlacement = 'above' | 'below'

export interface ExpertMenuPosition {
  readonly placement: ExpertMenuPlacement
  readonly maxHeight: number
}

/**
 * 让浮层始终留在可视区域内。输入框通常贴近底部，因此默认向上展开；
 * 当上方空间更小时，改为向下展开并将列表限制在实际可滚动的高度内。
 */
export function resolveExpertMenuPosition(
  trigger: Pick<DOMRect, 'top' | 'bottom'>,
  viewportHeight: number,
  viewportTop = 0,
): ExpertMenuPosition {
  const gap = 4
  const viewportInset = 12
  const above = Math.max(0, Math.floor(trigger.top - gap - (viewportTop + viewportInset)))
  const below = Math.max(0, Math.floor(viewportTop + viewportHeight - trigger.bottom - gap - viewportInset))
  return above >= below
    ? { placement: 'above', maxHeight: above }
    : { placement: 'below', maxHeight: below }
}

/** 输入机暴露给工具栏的最小原子引用写入面，避免依赖 slot 的非标准 owner 参数。 */
export interface ReferenceInsertionTarget {
  readonly state: {
    getSnapshot(): {
      readonly draft: string
      readonly draftRev: number
      readonly occurrences?: ReadonlyArray<{ readonly source: string; readonly ref?: string; readonly offset: number; readonly length?: number }>
    }
  }
  insertReference(reference: ReferenceInsert, span: TokenSpan): boolean
  /** 正文通过宿主的带修订号插入事件写入，不重置引用和附件。 */
  insertText?(text: string, span: TokenSpan): boolean
  notify?(level: 'info' | 'error', text: string): void
}

/** 会话列表快照里能用来回退「当前主视图」的字段。 */
export interface ReferenceSessionListSnapshot {
  /** 0.2.0-rc.1 / 0.2.0-rc.2：全局当前会话。0.2.1-rc.1 起由 mainView 反查。 */
  readonly current?: SessionId
  /** 主视图由 `retainedBy.mainView` 标记。 */
  readonly byId?: Readonly<Record<string, {
    readonly id?: SessionId
    readonly retainedBy?: { readonly mainView?: number }
  }>>
}

/** 从当前或指定会话取得输入机；兼容未向工具栏 slot 注入 sessionId 的宿主版本。 */
export interface ReferenceSessionAccess {
  readonly list?: {
    getSnapshot(): ReferenceSessionListSnapshot
    subscribe?(listener: () => void): () => void
  }
  scope?(id: SessionId): CordisClientContext | undefined
  binding?(id: SessionId): { readonly ctx: CordisClientContext } | undefined
}

/** slot 未给 sessionId 时：0.2.0-rc.1 / 0.2.0-rc.2 认 `current`，0.2.1-rc.1+ 按主视图 retain 反查。 */
export function resolveTargetSessionId(
  sessions: ReferenceSessionAccess,
  sessionId?: SessionId,
): SessionId | undefined {
  if (sessionId !== undefined) return sessionId
  const snapshot = sessions.list?.getSnapshot()
  if (snapshot?.current !== undefined) return snapshot.current
  if (snapshot?.byId === undefined) return undefined
  const match = Object.entries(snapshot.byId).find(([, session]) => (session.retainedBy?.mainView ?? 0) > 0)
  return match === undefined ? undefined : match[1].id ?? match[0] as SessionId
}

export interface ReferenceConversationAccess {
  readonly input: { for(actx: CordisClientContext): ReferenceInsertionTarget | undefined }
}

export function resolveReferenceInsertionTarget(
  sessions: ReferenceSessionAccess,
  sessionId?: SessionId,
  getConversation?: (actx: CordisClientContext) => ReferenceConversationAccess | undefined,
): ReferenceInsertionTarget | undefined {
  const targetSessionId = resolveTargetSessionId(sessions, sessionId)
  if (targetSessionId === undefined) return undefined
  const actx = sessions.scope?.(targetSessionId) ?? sessions.binding?.(targetSessionId)?.ctx
  return actx === undefined ? undefined : getConversation?.(actx)?.input.for(actx)
}

/** 将宿主剪贴板草稿转换为插入接口使用的单字符引用坐标。 */
export function expertDetectText(snapshot: ReturnType<ReferenceInsertionTarget['state']['getSnapshot']>): string {
  let draft = snapshot.draft
  // 宿主公开 draft 为剪贴板文本；插入事件的坐标把每个原生引用压缩成一个字符。
  for (const occurrence of [...(snapshot.occurrences ?? [])].sort((a, b) => b.offset - a.offset)) {
    const length = occurrence.length ?? 1
    if (occurrence.offset < 0 || length < 1 || occurrence.offset + length > draft.length) continue
    draft = draft.slice(0, occurrence.offset) + '\uFFFC' + draft.slice(occurrence.offset + length)
  }
  return draft
}

function expertReferencePrefixEnd(snapshot: ReturnType<ReferenceInsertionTarget['state']['getSnapshot']>): number {
  const draft = expertDetectText(snapshot)
  let end = 0
  while (draft[end] === '\uFFFC') {
    end += 1
    if (/\s/u.test(draft[end] ?? '') && draft[end] !== '\n') end += 1
  }
  return end
}

/** 通过当前会话的输入机插入 chip；新增专家始终追加在已有专家之后。 */
export function insertExpertReference(
  target: ReferenceInsertionTarget | undefined,
  reference: ReferenceInsert,
  example?: string,
  triggerSpan?: TokenSpan,
  exampleFailureMessage?: string,
): boolean {
  if (target === undefined) return false
  const snapshot = target.state.getSnapshot()
  const offset = expertReferencePrefixEnd(snapshot)
  const span = triggerSpan ?? {
    start: offset,
    end: offset,
    draftRev: snapshot.draftRev,
  }
  const detectText = expertDetectText(snapshot)
  const remaining = detectText.slice(0, span.start) + detectText.slice(span.end)
  const inserted = target.insertReference(reference, span)
  // 已有任务正文时不追加模板；再次选专家也不会重复填入。
  if (inserted && example !== undefined && remaining.replace(/\uFFFC/gu, '').trim() === '') {
    const fillExample = (): void => {
      const next = target.state.getSnapshot()
      const nextText = expertDetectText(next)
      // 键盘选择处于宿主编辑事务内，等引用提交后重新读取；用户新增正文优先。
      if (next.draftRev !== snapshot.draftRev && nextText.replace(/\uFFFC/gu, '').trim() !== '') return
      let applied = false
      try {
        applied = next.draftRev !== snapshot.draftRev && target.insertText?.(`\n\n${example}`, {
          start: nextText.length, end: nextText.length, draftRev: next.draftRev,
        }) === true
      } catch {
        // 引用已经插入成功，正文事件异常也只提示示例失败，避免重试造成重复标签。
        applied = false
      }
      if (!applied && exampleFailureMessage !== undefined) target.notify?.('error', exampleFailureMessage)
    }
    // Lexical 在外层键盘事务结束后才排入提交微任务，必须让出整个事件循环。
    if (target.state.getSnapshot().draftRev === snapshot.draftRev) setTimeout(fillExample, 0)
    else fillExample()
  }
  return inserted
}

/** 工具栏只能写入原生 chip；返回 false 供界面保留菜单并提示失败原因。 */
export function insertSelectedExpert(
  slug: string,
  active: 'zh' | 'en',
  insertReference: ((reference: ReferenceInsert) => boolean) | undefined,
  experts: readonly ExpertView[] = EXPERTS,
): boolean {
  const expert = experts.find((item) => item.slug === slug)
  return expert !== undefined && insertReference?.(buildExpertReference(expert, active)) === true
}

type TeamLocaleProps = {
  readonly getTeamLocale?: () => TeamLocale
  readonly subscribeTeamLocale?: (listener: () => void) => () => void
  readonly getActive: () => 'zh' | 'en'
}

const noTeamLocaleSubscription = () => () => {}

function useTeamLocale(props: TeamLocaleProps): TeamLocale {
  const getSnapshot = props.getTeamLocale ?? props.getActive
  return React.useSyncExternalStore(props.subscribeTeamLocale ?? noTeamLocaleSubscription, getSnapshot, getSnapshot)
}

type ButtonProps = PropsLocale<'agency'> & TeamLocaleProps & {
  readonly remote: AgencyAgentsRemoteApi
  readonly onEnabledChange?: (enabled: ReadonlySet<string>) => void
  /** 由 session slot 的 inject 回调注入，永远绑定当前编辑器所属会话。 */
  readonly insertReference?: (reference: ReferenceInsert) => boolean
  /** 异步启用前锁定目标编辑器，避免切换会话后把标签插入其他草稿。 */
  readonly prepareInsertion?: () => (reference: ReferenceInsert) => boolean
  /** 当前 locale 读取器（locale 切换后框架以新 t 重渲染，名称随之刷新）。 */
  readonly prepareTeamSelection?: () => (team: ExpertTeam, example?: string) => boolean | Promise<boolean>
}

export interface ExpertMenuLayoutCoords {
  readonly menuLeft: number
  readonly position: ExpertMenuPosition
  readonly coords: {
    readonly placement: 'above' | 'below'
    readonly left: number
    readonly top: number
    readonly bottom: number
    readonly maxHeight: number
  }
}

function readLayoutViewport(): { readonly width: number; readonly height: number } {
  const docEl = typeof document !== 'undefined' ? document.documentElement : null
  const winWidth = typeof window !== 'undefined' ? window.innerWidth : 1200
  const winHeight = typeof window !== 'undefined' ? window.innerHeight : 800
  return {
    width: docEl !== null && docEl.clientWidth > 0 ? docEl.clientWidth : winWidth,
    height: docEl !== null && docEl.clientHeight > 0 ? docEl.clientHeight : winHeight,
  }
}

function readVisibleViewport(layout: { readonly width: number; readonly height: number }): {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
} {
  const vv = typeof window !== 'undefined' ? window.visualViewport : null
  const scrollX = typeof window !== 'undefined' ? (window.scrollX ?? 0) : 0
  const scrollY = typeof window !== 'undefined' ? (window.scrollY ?? 0) : 0
  return {
    // WebKit 在键盘自动滚屏时同时推进 window.scrollY 与 visualViewport.offsetTop；
    // 此时 getBoundingClientRect() 已在可视屏原点，仅扣除二者之差（如缩放平移）避免双倍扣减。
    left: Math.max(0, (vv?.offsetLeft ?? 0) - scrollX),
    top: Math.max(0, (vv?.offsetTop ?? 0) - scrollY),
    width: vv?.width ?? layout.width,
    height: vv?.height ?? layout.height,
  }
}

export function computeExpertMenuCoords(root: HTMLElement): ExpertMenuLayoutCoords {
  const rect = root.getBoundingClientRect()
  const layout = readLayoutViewport()
  const visible = readVisibleViewport(layout)
  const next = resolveExpertMenuPosition(rect, visible.height, visible.top)
  const width = Math.min(340, Math.max(0, visible.width - 24))
  const left = Math.max(visible.left + 12, Math.min(rect.left, visible.left + visible.width - 12 - width))
  const maxHeight = Math.min(360, next.maxHeight)
  return {
    menuLeft: Math.max(visible.left + 12 - rect.left, Math.min(0, visible.left + visible.width - 12 - width - rect.left)),
    position: next,
    coords: {
      placement: next.placement,
      left,
      // position: fixed 的 bottom 始终相对布局视口底边，不能用会随软键盘缩小的 visualViewport.height。
      bottom: Math.max(0, Math.floor(layout.height - rect.top + 4)),
      top: Math.max(0, Math.floor(rect.bottom + 4)),
      maxHeight,
    },
  }
}

export function AgentsButton(props: ButtonProps): React.ReactElement {
  const teamLocale = useTeamLocale(props)
  const [mode, setMode] = React.useState<'experts' | 'teams'>('experts')
  const [open, setOpen] = React.useState(false)
  const [insertError, setInsertError] = React.useState<string | null>(null)
  const [query, setQuery] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const working = React.useRef(false)
  const epoch = React.useRef(0)
  const calibrationCountRef = React.useRef(0)
  const triggerRef = React.useRef<HTMLSpanElement | null>(null)
  const menuRef = React.useRef<HTMLDivElement | null>(null)
  const menuId = React.useId()
  const [menuPosition, setMenuPosition] = React.useState<ExpertMenuPosition | undefined>()
  const [menuLeft, setMenuLeft] = React.useState(0)
  const [menuCoords, setMenuCoords] = React.useState<{
    placement: 'above' | 'below'
    left: number
    top?: number
    bottom?: number
    maxHeight: number
  } | undefined>()
  const rootRef = React.useRef<HTMLDivElement | null>(null)
  const catalog = React.useSyncExternalStore(
    listener => subscribeCatalog(props.remote, listener),
    () => catalogState(props.remote),
    () => catalogState(props.remote),
  )
  const close = (restoreFocus = false): void => {
    epoch.current++
    setOpen(false)
    if (restoreFocus) triggerRef.current?.querySelector('button')?.focus()
  }
  React.useEffect(() => () => { epoch.current++ }, [])

  React.useEffect(() => {
    const applyPrefill = (text: string | null): void => {
      if (text === null || text === '') return
      const actions = (props as { inputActions?: { setDraft(text: string): void } }).inputActions
      if (actions !== undefined && typeof actions.setDraft === 'function') {
        actions.setDraft(text)
        takeChatPrefill()
        return
      }
      if (applyPrefillToDom(text)) takeChatPrefill()
    }
    applyPrefill(peekChatPrefill())
    return subscribeChatPrefill(applyPrefill)
  }, [(props as { inputActions?: unknown }).inputActions])

  React.useLayoutEffect(() => {
    if (!open) return
    let frame = 0
    const updatePosition = (): void => {
      const root = rootRef.current
      if (root === null) return
      calibrationCountRef.current = 0
      const computed = computeExpertMenuCoords(root)
      setMenuLeft(computed.menuLeft)
      setMenuPosition((current) => current?.placement === computed.position.placement && current.maxHeight === computed.position.maxHeight ? current : computed.position)
      setMenuCoords((current) => (
        current?.placement === computed.coords.placement &&
        current?.left === computed.coords.left &&
        current?.bottom === computed.coords.bottom &&
        current?.top === computed.coords.top &&
        current?.maxHeight === computed.coords.maxHeight
          ? current
          : computed.coords
      ))
    }
    const scheduleUpdate = (): void => {
      updatePosition()
      if (typeof requestAnimationFrame !== 'function') return
      if (frame !== 0) cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        frame = 0
        updatePosition()
      })
    }
    updatePosition()
    window.addEventListener('resize', scheduleUpdate)
    window.addEventListener('scroll', updatePosition, true)
    const visualViewport = window.visualViewport
    visualViewport?.addEventListener('resize', scheduleUpdate)
    visualViewport?.addEventListener('scroll', scheduleUpdate)
    // dsh-web-mobile 会延迟两帧更新外壳高度从而抬升输入栏，但按钮自身尺寸不变，需同时监听祖先壳节点。
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(updatePosition)
    for (let node: HTMLElement | null = rootRef.current; node !== null; node = node.parentElement) {
      observer?.observe(node)
    }
    return () => {
      if (frame !== 0 && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame)
      window.removeEventListener('resize', scheduleUpdate)
      window.removeEventListener('scroll', updatePosition, true)
      visualViewport?.removeEventListener('resize', scheduleUpdate)
      visualViewport?.removeEventListener('scroll', scheduleUpdate)
      observer?.disconnect()
    }
  }, [open])

  // 若宿主浏览器对 position: fixed 的包含块与布局视口存在偏差（如 iOS 未锁滚动的软键盘偏移），
  // 在绘制前实测菜单与触发按钮的真实间隙并同步校准，避免掉入软键盘背后。
  React.useLayoutEffect(() => {
    if (!open || menuCoords === undefined || calibrationCountRef.current >= 2) return
    const root = rootRef.current
    const menuEl = menuRef.current
    if (root === null || menuEl === null || menuEl.style.position !== 'fixed') return
    const menuRect = menuEl.getBoundingClientRect()
    if (menuRect.height <= 0) return
    const rootRect = root.getBoundingClientRect()
    if (menuCoords.placement === 'above') {
      const drift = Math.round(menuRect.bottom - (rootRect.top - 4))
      if (Math.abs(drift) > 1) {
        const nextBottom = Math.max(0, (menuCoords.bottom ?? 0) + drift)
        if (nextBottom !== menuCoords.bottom) {
          calibrationCountRef.current += 1
          setMenuCoords((current) => current === undefined || current.placement !== 'above'
            ? current
            : { ...current, bottom: nextBottom })
        }
      }
    } else {
      const drift = Math.round(menuRect.top - (rootRect.bottom + 4))
      if (Math.abs(drift) > 1) {
        const nextTop = Math.max(0, (menuCoords.top ?? 0) - drift)
        if (nextTop !== menuCoords.top) {
          calibrationCountRef.current += 1
          setMenuCoords((current) => current === undefined || current.placement !== 'below'
            ? current
            : { ...current, top: nextTop })
        }
      }
    }
  }, [open, menuCoords])

  React.useEffect(() => {
    if (!open) return
    const onPointerDown = (ev: PointerEvent): void => {
      const target = ev.target
      if (target instanceof Node && rootRef.current?.contains(target)) return
      if (target instanceof Node && menuRef.current?.contains(target)) return
      if (target instanceof Element && target.closest('[role="dialog"], .dsh-primitives-menu, [role="menu"]')) return
      close()
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  const load = (): void => {
    if (working.current) return
    const request = epoch.current
    setInsertError(null)
    // 名册已在缓存里时后台刷新，避免搜索框下闪「正在处理…」。
    if (catalog.experts.length === 0) setBusy(true)
    working.current = true
    void readEnabled(props.remote).then((current) => {
      if (request !== epoch.current) return
      props.onEnabledChange?.(current.enabled)
    }).catch((error: unknown) => {
      if (request === epoch.current) setInsertError(writeErrorMessage(error, { t: props.t }))
    }).finally(() => { working.current = false; setBusy(false) })
  }

  const onClick = (): void => {
    if (open) { close(); return }
    if (working.current) return
    epoch.current++
    setQuery('')
    if (rootRef.current) {
      const computed = computeExpertMenuCoords(rootRef.current)
      setMenuLeft(computed.menuLeft)
      setMenuPosition(computed.position)
      setMenuCoords(computed.coords)
    }
    setOpen(true)
    load()
  }

  const pick = async (slug: string): Promise<void> => {
    if (working.current) return
    working.current = true
    setBusy(true)
    setInsertError(null)
    const request = epoch.current
    let newlyEnabled = false
    try {
      const insert = props.prepareInsertion?.() ?? props.insertReference
      // 使用当前快照的修订号写入；冲突后刷新并交还用户重试，不静默覆盖。
      let current: EnabledState = catalogState(props.remote)
      const expert = current.experts.find(item => item.slug === slug)
      if (expert === undefined || expert.conflict) throw new Error(props.t('custom.unavailable'))
      if (!current.enabled.has(slug)) {
        current = await writeEnabled(props.remote, new Set([...current.enabled, slug]), current.revision)
        newlyEnabled = current.enabled.has(slug)
        props.onEnabledChange?.(current.enabled)
      }
      if (request !== epoch.current) return
      if (!current.enabled.has(slug) || !insertSelectedExpert(slug, props.getActive(), insert, current.experts)) {
        setInsertError(props.t(newlyEnabled ? 'discovery.enabledInsertFailed' : 'error.insertFailed'))
        return
      }
      // 宿主插入操作负责把光标交还编辑器；不要再抢回工具栏按钮焦点。
      close()
    } catch (error) {
      let refreshed = false
      try { await readEnabled(props.remote); refreshed = true } catch { /* 保留原错误并明确刷新是否成功。 */ }
      if (request === epoch.current) setInsertError(writeErrorMessage(error, { refreshed, t: props.t }))
    } finally {
      working.current = false
      setBusy(false)
    }
  }

  const matches = sortExpertsByEnabled(filterExperts(catalog.experts, { query })
    .filter(expert => normalizeExpertQuery(query) !== '' || catalog.enabled.has(expert.slug)), catalog.enabled)
  const searching = normalizeExpertQuery(query) !== ''
  if (searching) matches.sort((a, b) => {
    const nameMatch = (expert: ExpertView): number => matchExpertQuery({ ...expert, slug: '', division: '', divisionZh: '', divisionEn: '', description: '', descriptionEn: '' }, query) ? 1 : 0
    return nameMatch(b) - nameMatch(a)
  })
  const results = searching ? matches.slice(0, 8) : groupByDivision(matches, props.getActive()).flatMap(group => group.experts)
  const canPortal = typeof document !== 'undefined' && Boolean(document.body) && typeof createPortal === 'function'
  const fallbackCoords = canPortal && open && menuCoords === undefined && rootRef.current !== null
    ? computeExpertMenuCoords(rootRef.current).coords
    : undefined
  const activeCoords = menuCoords ?? fallbackCoords
  const menuStyle: React.CSSProperties = canPortal
    ? {
        position: 'fixed',
        zIndex: 10000,
        left: `${activeCoords?.left ?? 12}px`,
        ...(activeCoords?.placement === 'below'
          ? { top: `${activeCoords.top}px`, bottom: 'auto' }
          : { bottom: `${activeCoords?.bottom ?? 0}px`, top: 'auto' }),
        maxHeight: `${activeCoords?.maxHeight ?? 360}px`,
      }
    : {
        maxHeight: `${Math.min(360, menuPosition?.maxHeight ?? 360)}px`,
        left: `${menuLeft}px`,
      }
  const menu = open
    ? React.createElement('div', {
      ref: menuRef,
      className: 'aag-menu aag-discovery', id: menuId, role: 'dialog', 'aria-modal': 'true', 'aria-label': props.t('settings.nav'),
      'data-placement': activeCoords?.placement ?? menuPosition?.placement,
      style: menuStyle,
      onKeyDown: (event: React.KeyboardEvent) => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true) }
      },
    },
      insertError === null ? null : React.createElement('div', { className: 'aag-error', role: 'alert' }, insertError,
        React.createElement('button', { type: 'button', disabled: busy, onClick: () => load() }, props.t('btn.refresh'))),
      'getTeams' in props.remote ? React.createElement(SegmentedControl, {
        id: 'aag-composer-mode', className: 'aag-discovery-mode', label: props.t('settings.nav'), value: mode,
        options: [
          { value: 'experts' as const, label: props.t('settings.nav') },
          { value: 'teams' as const, label: props.t('tabs.teams') },
        ],
        onChange: (value) => setMode(value === 'teams' ? 'teams' : 'experts'),
      }) : null,
      mode === 'teams' && 'getTeams' in props.remote ? React.createElement(TeamLocaleContext.Provider, { value: teamLocale }, React.createElement(TeamMenu, { remote: props.remote as TeamRemote,
        prepareSelect: props.prepareTeamSelection, onSelected: () => close(), onExpertsChanged: () => { void readEnabled(props.remote).then(value => props.onEnabledChange?.(value.enabled)) } })) :
      React.createElement(ExpertDiscovery, { experts: results, enabled: catalog.enabled, locale: props.getActive(), t: props.t, avatarSrc: menuAvatar,
        query, onQuery: setQuery, busy, hasMore: searching && matches.length > results.length, onPick: slug => { void pick(slug) } }))
    : null

  const renderedPortal = canPortal && menu ? createPortal(menu, document.body) : null

  return React.createElement(React.Fragment, null,
    React.createElement('div', { className: 'aag-btn-wrap', ref: rootRef, onBlur: (event: React.FocusEvent) => {
      const next = event.relatedTarget
      if (next instanceof Element && (
        event.currentTarget.contains(next) ||
        menuRef.current?.contains(next) ||
        next.closest('[role="dialog"], .dsh-primitives-menu, [role="menu"]')
      )) return
      if (next instanceof Node && !event.currentTarget.contains(next) && !menuRef.current?.contains(next)) close()
    } },
      React.createElement('span', { ref: triggerRef }, React.createElement(PrimitiveButton, {
        variant: 'ghost',
        size: 'sm',
        title: props.t('button.title'),
        'aria-label': props.t('settings.nav'),
        'aria-expanded': open,
        'aria-haspopup': 'dialog',
        'aria-controls': open ? menuId : undefined,
        onMouseDown: keepComposerFocus,
        onClick,
        icon: expertIcon(),
      },
        React.createElement('span', { className: 'aag-btn-label' }, props.t('settings.nav')),
        chevronDownIcon(open),
      )),
      canPortal ? null : menu),
    renderedPortal)
}

interface OpenPrompt {
  readonly name: string
  readonly prompt: string
  readonly returnFocus: HTMLButtonElement
}

function scrollParent(node: HTMLElement): HTMLElement | Window {
  let current = node.parentElement
  while (current !== null && current !== document.body && current !== document.documentElement) {
    const overflow = getComputedStyle(current).overflowY
    if (overflow === 'auto' || overflow === 'scroll') return current
    current = current.parentElement
  }
  return window
}

function focusedCardIndex(node: HTMLElement): number | null {
  const active = document.activeElement
  if (!(active instanceof HTMLElement) || !node.contains(active)) return null
  const card = active.closest('[data-expert-index]')
  if (!(card instanceof HTMLElement) || !node.contains(card)) return null
  const index = Number(card.dataset.expertIndex)
  return Number.isInteger(index) ? index : null
}

/** 只挂载视口内的专家卡片。持有焦点的卡片留在树上，避免滚动后焦点掉到页面。 */
function ExpertCardWindow(props: {
  items: readonly ExpertView[]
  resetKey: string
  render: (item: ExpertView) => React.ReactNode
}): React.ReactElement {
  const ref = React.useRef<HTMLDivElement>(null)
  const countRef = React.useRef(props.items.length)
  countRef.current = props.items.length
  const [range, setRange] = React.useState({ start: 0, end: 8, columns: 2, row: EXPERT_CARD_ROW, pin: null as number | null, key: props.resetKey })
  React.useLayoutEffect(() => {
    setRange((current) => current.key === props.resetKey ? current : { start: 0, end: 8, columns: current.columns, row: current.row, pin: null, key: props.resetKey })
  }, [props.resetKey])
  React.useLayoutEffect(() => {
    const node = ref.current
    if (node === null) return
    const scroller = scrollParent(node)
    let frame = 0
    const measure = (): void => {
      const row = EXPERT_CARD_ROW
      const section = node.closest('.aag-section')
      const width = section instanceof HTMLElement ? section.clientWidth : node.clientWidth
      const columns = width > 0 && width <= 519 ? 1 : 2
      const viewTop = scroller instanceof HTMLElement ? scroller.getBoundingClientRect().top : 0
      const viewHeight = scroller instanceof HTMLElement ? scroller.clientHeight : window.innerHeight
      const startPx = Math.max(0, viewTop - node.getBoundingClientRect().top)
      const rows = Math.ceil(countRef.current / columns)
      const start = Math.max(0, Math.floor(startPx / row) - 1)
      const end = Math.min(rows, Math.max(start + 1, Math.ceil((startPx + viewHeight) / row) + 2))
      const pin = focusedCardIndex(node)
      setRange(current => current.key === props.resetKey && current.start === start && current.end === end && current.columns === columns && current.row === row && current.pin === pin
        ? current
        : { start, end, columns, row, pin, key: props.resetKey })
    }
    measure()
    const onScroll = (): void => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(measure)
    }
    const target: HTMLElement | Window = scroller instanceof HTMLElement ? scroller : window
    target.addEventListener('scroll', onScroll, { passive: true })
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(onScroll)
    observer?.observe(node)
    if (scroller instanceof HTMLElement) observer?.observe(scroller)
    window.addEventListener('resize', onScroll)
    return () => {
      cancelAnimationFrame(frame)
      target.removeEventListener('scroll', onScroll)
      observer?.disconnect()
      window.removeEventListener('resize', onScroll)
    }
  }, [props.resetKey, props.items.length])
  const columns = Math.max(1, range.columns)
  const count = props.items.length
  const rows = Math.ceil(count / columns)
  const start = rows === 0 ? 0 : Math.min(range.start, rows - 1)
  const end = Math.min(rows, Math.max(start, range.end))
  const shown = new Set<number>()
  for (let index = start * columns; index < Math.min(end * columns, count); index += 1) shown.add(index)
  if (range.pin !== null && range.pin >= 0 && range.pin < count) shown.add(range.pin)
  const height = rows === 0 ? 0 : rows * range.row - EXPERT_CARD_GAP
  return React.createElement('div', { ref, className: 'aag-expert-window', role: 'list', 'aria-rowcount': rows, style: { height } },
    React.createElement('div', { className: 'aag-expert-grid', style: { top: 0, gridAutoRows: `${Math.max(range.row - EXPERT_CARD_GAP, 1)}px` } },
      [...shown].sort((left, right) => left - right).map((index) => React.createElement('div', {
        key: index,
        role: 'listitem',
        'data-expert-index': index,
        'aria-setsize': count,
        'aria-posinset': index + 1,
        style: { gridColumn: (index % columns) + 1, gridRow: Math.floor(index / columns) + 1 },
      }, props.render(props.items[index]!)))))
}

function ExpertCardsSettings(props: PropsLocale<'agency'> & {
  sharedHeader?: boolean
  onSummary?: (value: { total: number; enabled: number }) => void
  remote: AgencyAgentsRemoteApi
  getActive: () => 'zh' | 'en'
  getLocale?: () => string
  onEnabledChange?: (enabled: ReadonlySet<string>) => void
  closeSettings?: () => void
}): React.ReactElement {
  const cached = catalogState(props.remote)
  const [state, setState] = React.useState<EnabledState | null>(cached.revision < 0 ? null : cached)
  React.useEffect(() => {
    props.onSummary?.({ total: state?.experts.length ?? 0, enabled: state?.enabled.size ?? 0 })
  }, [state?.experts.length, state?.enabled.size, props.onSummary])
  const [initialOrder, setInitialOrder] = React.useState<ReadonlyArray<string> | null>(cached.revision < 0 ? null : sortExpertsByEnabled(cached.experts, cached.enabled).map(expert => expert.slug))
  const [error, setError] = React.useState<string | null>(null)
  const [query, setQuery] = React.useState('')
  const [division, setDivision] = React.useState('')
  const [status, setStatus] = React.useState('')
  const [openPrompt, setOpenPrompt] = React.useState<OpenPrompt | null>(null)
  const promptLock = React.useRef(false)
  const saving = React.useRef(false)
  const [isSaving, setIsSaving] = React.useState(false)
  const [source, setSource] = React.useState<'all' | 'base' | 'custom'>('all')
  const [editor, setEditor] = React.useState<{ expert?: CustomExpertInput; enabled: boolean; revision: number } | null>(null)
  const [deleting, setDeleting] = React.useState<ExpertView | null>(null)
  const [deleteError, setDeleteError] = React.useState<string | null>(null)
  const [bulkConfirm, setBulkConfirm] = React.useState<{
    mode: 'enable' | 'disable'
    isFiltered: boolean
    count: number
    initialEnabledCount: number
    plan: BulkOperationPlan
  } | null>(null)
  const [bulkError, setBulkError] = React.useState<string | null>(null)
  const [notice, setNotice] = React.useState<string | null>(null)

  const accept = (catalog: CatalogSnapshot): void => {
    const current = acceptCatalog(props.remote, catalog)
    setState(current)
    props.onEnabledChange?.(current.enabled)
    setError(null)
  }
  const fresh = (): EnabledState | null => {
    if (state === null) return null
    const latest = catalogState(props.remote)
    return latest.revision >= state.revision ? latest : state
  }
  const openEditor = (expert?: ExpertView, initialInput?: CustomExpertInput): void => {
    const current = fresh()
    if (current === null || isSaving || promptLock.current) return
    if (initialInput !== undefined) {
      setEditor({ expert: initialInput, enabled: false, revision: current.revision })
      return
    }
    if (expert === undefined) { setEditor({ enabled: false, revision: current.revision }); return }
    const revision = current.revision
    const enabled = current.enabled.has(expert.slug)
    if (expert.custom) {
      promptLock.current = true
      void props.remote.getCustomExpert(expert.slug).then(result => {
        if (!result.ok) throw new Error(result.error.message)
        setEditor({ expert: result.value, enabled, revision })
      }).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
        .finally(() => { promptLock.current = false })
    } else {
      withPrompt(expert, prompt => {
        const original = displayName(expert, props.getActive())
        let name = `${original.slice(0, 33)} ${props.getActive() === 'zh' ? '副本' : 'copy'}`
        let index = 2
        while (current.experts.some(item => [item.name, item.nameEn].includes(name))) name = `${original.slice(0, 28)} ${props.getActive() === 'zh' ? '副本' : 'copy'} ${index++}`
        setEditor({ expert: { name, description: displayDescription(expert, props.getActive()).slice(0, 160), division: expert.division,
          emoji: expert.emoji || DEFAULT_EXPERT_EMOJI, avatar: expertAvatarIndexForDivision(expert.slug, expert.division), prompt }, enabled: false, revision })
      })
    }
  }
  const removeExpert = (slug: string): void => {
    const current = fresh()
    if (current === null || saving.current) return
    saving.current = true
    setIsSaving(true)
    setDeleteError(null)
    void props.remote.deleteCustomExpert(slug, current.revision)
      .then(result => {
        if (!result.ok) throw new Error(result.error.message)
        accept(result.value)
        setDeleting(null)
        setNotice(props.t('custom.deleted'))
      }).catch((cause: unknown) => {
        const message = cause instanceof Error ? cause.message : String(cause)
        setDeleteError(message)
      }).finally(() => { saving.current = false; setIsSaving(false) })
  }
  const executeBulkAction = (): void => {
    if (bulkConfirm === null || saving.current) return
    saving.current = true
    setIsSaving(true)
    setBulkError(null)
    void performBulkCommit(
      fresh,
      bulkConfirm.plan,
      {
        onOptimistic: (current, next) => {
          setState({ ...current, enabled: next })
          props.onEnabledChange?.(next)
        },
        write: (next, revision) => writeEnabled(props.remote, next, revision),
      },
    )
      .then((refreshed) => {
        if (refreshed === null) return
        setState(refreshed)
        setError(null)
        props.onEnabledChange?.(refreshed.enabled)
        setBulkConfirm(null)
      })
      .catch(async (err: unknown) => {
        try {
          const refreshed = await readEnabled(props.remote)
          setState(refreshed)
          props.onEnabledChange?.(refreshed.enabled)
          setBulkError(writeErrorMessage(err, { refreshed: true, t: props.t }))
        } catch {
          const current = fresh()
          if (current !== null) {
            setState(current)
            props.onEnabledChange?.(current.enabled)
          }
          setBulkError(writeErrorMessage(err, { refreshed: false, t: props.t }))
        }
      })
      .finally(() => {
        saving.current = false
        setIsSaving(false)
      })
  }

  React.useEffect(() => {
    let alive = true
    const applySnapshot = (current: EnabledState): void => {
      setState(current)
      setInitialOrder((order) => order ?? sortExpertsByEnabled(current.experts, current.enabled).map((expert) => expert.slug))
      props.onEnabledChange?.(current.enabled)
    }
    const loadCatalog = (): Promise<void> => readEnabled(props.remote).then((current) => { if (alive) applySnapshot(current) })
    const known = catalogState(props.remote)
    const pending = known.revision < 0
      ? loadCatalog()
      : props.remote.getEnabled().then(result => {
        if (!alive || !result.ok || result.value.revision === known.revision) return
        return loadCatalog()
      })
    void pending.catch((err: unknown) => {
      if (alive && catalogState(props.remote).revision < 0) setError(err instanceof Error ? err.message : String(err))
    })
    return () => { alive = false }
  }, [props.onEnabledChange, props.remote])

  React.useEffect(() => subscribeCatalog(props.remote, () => {
    const current = catalogState(props.remote)
    if (current.revision < 0) return
    setState(current)
    setInitialOrder((order) => order ?? sortExpertsByEnabled(current.experts, current.enabled).map((expert) => expert.slug))
    props.onEnabledChange?.(current.enabled)
  }), [props.onEnabledChange, props.remote])

  const toggle = (slug: string): void => {
    const current = fresh()
    if (current === null || saving.current) return
    const previous = current
    const next = new Set(current.enabled)
    if (next.has(slug)) next.delete(slug)
    else next.add(slug)
    saving.current = true
    setIsSaving(true)
    setState({ ...current, enabled: next })
    props.onEnabledChange?.(next)
    void writeEnabled(props.remote, next, current.revision)
      .then((current) => {
        setState(current)
        setError(null)
        props.onEnabledChange?.(current.enabled)
      })
      .catch(async (err: unknown) => {
        try {
          const refreshed = await readEnabled(props.remote)
          setState(refreshed)
          props.onEnabledChange?.(refreshed.enabled)
          setError(writeErrorMessage(err, { refreshed: true, t: props.t }))
        } catch {
          setState(previous)
          props.onEnabledChange?.(previous.enabled)
          setError(writeErrorMessage(err, { refreshed: false, t: props.t }))
        }
      })
      .finally(() => {
        saving.current = false
        setIsSaving(false)
      })
  }

  const withPrompt = (expert: ExpertView, action: (prompt: string) => Promise<void> | void): void => {
    if (promptLock.current) return
    promptLock.current = true
    setError(null)
    void readPrompt(props.remote, expert.slug, expert.division)
      .then(action)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => { promptLock.current = false })
  }

  const viewPrompt = (expert: ExpertView, returnFocus: HTMLButtonElement): void => {
    withPrompt(expert, (prompt) => { setOpenPrompt({ name: displayName(expert, props.getActive()), prompt, returnFocus }) })
  }

  const nodes: React.ReactNode[] = []
  if (error !== null) nodes.push(React.createElement('div', { key: 'error', className: 'aag-error', role: 'alert' }, error))
  if (state === null) {
    nodes.push(React.createElement('div', { key: 'loading', className: 'aag-note' }, props.t('settings.loading')))
  } else {
    const ordered = initialOrder === null
      ? sortExpertsByEnabled(state.experts, state.enabled)
      : sortExpertsByOrder(state.experts, initialOrder)
    const filtered = filterExperts(ordered.filter(expert => source === 'all' || (source === 'custom' ? expert.custom : !expert.custom)), { query, division })
      .filter(expert => status === '' || state.enabled.has(expert.slug) === (status === 'enabled'))
    const enabledCount = state.enabled.size
    const total = state.experts.length
    if (state.experts.some(expert => expert.conflict)) nodes.push(React.createElement('div', { key: 'conflicts', className: 'aag-error', role: 'alert' }, props.t('custom.nameConflictHint')))
    const hasFilter = normalizeExpertQuery(query) !== '' || division !== '' || status !== '' || source !== 'all'
    const resetFilters = (): void => { setSource('all'); setQuery(''); setDivision(''); setStatus('') }
    const { affectedCount: pendingEnableFilteredCount } = bulkEnableTargets(state.enabled, filtered)
    const { affectedCount: pendingDisableFilteredCount } = bulkDisableTargets(state.enabled, filtered)
    const { affectedCount: pendingEnableAllCount } = bulkEnableTargets(state.enabled, state.experts)

    const menuItems: BulkActionMenuItem[] = hasFilter
      ? [
          {
            id: 'enable-filtered',
            label: props.t('settings.bulk.enableFiltered', { count: pendingEnableFilteredCount }),
            disabled: isSaving || pendingEnableFilteredCount === 0,
          },
          {
            id: 'disable-filtered',
            label: props.t('settings.bulk.disableFiltered', { count: pendingDisableFilteredCount }),
            disabled: isSaving || pendingDisableFilteredCount === 0,
          },
          { id: 'sep', label: '', separator: true },
          {
            id: 'disable-all',
            label: props.t('settings.bulk.disableAll'),
            danger: true,
            disabled: isSaving || state.enabled.size === 0,
          },
        ]
      : [
          {
            id: 'enable-all',
            label: props.t('settings.bulk.enableAll', { count: pendingEnableAllCount }),
            disabled: isSaving || pendingEnableAllCount === 0,
          },
          {
            id: 'disable-all',
            label: props.t('settings.bulk.disableAll'),
            danger: true,
            disabled: isSaving || state.enabled.size === 0,
          },
        ]

    const handleSelectBulkAction = (actionId: string): void => {
      if (isSaving) return
      setBulkError(null)
      if (actionId === 'enable-filtered') {
        if (pendingEnableFilteredCount === 0) return
        setBulkConfirm({
          mode: 'enable',
          isFiltered: true,
          count: pendingEnableFilteredCount,
          initialEnabledCount: state.enabled.size,
          plan: { type: 'enable', targets: filtered },
        })
      } else if (actionId === 'disable-filtered') {
        if (pendingDisableFilteredCount === 0) return
        setBulkConfirm({
          mode: 'disable',
          isFiltered: true,
          count: pendingDisableFilteredCount,
          initialEnabledCount: state.enabled.size,
          plan: { type: 'disable-targets', targets: filtered },
        })
      } else if (actionId === 'enable-all') {
        if (pendingEnableAllCount === 0) return
        setBulkConfirm({
          mode: 'enable',
          isFiltered: false,
          count: pendingEnableAllCount,
          initialEnabledCount: state.enabled.size,
          plan: { type: 'enable', targets: state.experts },
        })
      } else if (actionId === 'disable-all') {
        if (state.enabled.size === 0) return
        setBulkConfirm({
          mode: 'disable',
          isFiltered: false,
          count: state.enabled.size,
          initialEnabledCount: state.enabled.size,
          plan: { type: 'disable-all' },
        })
      }
    }

    if (!props.sharedHeader) nodes.push(React.createElement('div', { key: 'toolbar-card', className: 'aag-section-card' }, React.createElement('div', { key: 'toolbar', className: 'aag-toolbar' },
      React.createElement('div', { className: 'aag-title-row' },
        React.createElement('h2', { className: 'aag-title' }, props.t('settings.title')),
        settingsGithubLinks(props.t)),
      React.createElement('p', { className: 'aag-desc' }, props.t('settings.desc')),
      React.createElement('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
        React.createElement('span', { className: 'aag-header-stat' },
          React.createElement('strong', null, total),
          props.t(resolveSummaryTotalKey(total, props.getLocale?.() ?? (typeof document !== 'undefined' ? document.documentElement.lang : undefined) ?? 'en'), { count: total })),
        React.createElement('span', { className: 'aag-header-stat' },
          props.t('summary.enabledPrefix'),
          React.createElement('strong', null, enabledCount))))))
    const filterActions = React.createElement('div', { className: 'aag-filter-actions' },
      React.createElement(BulkActionMenu, {
        label: props.t('settings.bulk.menu'),
        disabled: isSaving || (hasFilter ? (pendingEnableFilteredCount === 0 && pendingDisableFilteredCount === 0 && state.enabled.size === 0) : (pendingEnableAllCount === 0 && state.enabled.size === 0)),
        items: menuItems,
        onSelect: handleSelectBulkAction,
      }),
      React.createElement(CreateActionMenu, {
        label: props.t('custom.new'),
        manualLabel: props.t('custom.createManual'),
        chatLabel: props.t('custom.createChat'),
        disabled: isSaving,
        onSelectManual: () => openEditor(),
        onSelectChat: () => triggerChatCreation(props.t('custom.chatPrompt'), props.closeSettings ?? (props as { close?: () => void }).close),
      }))
    if (notice !== null) nodes.push(React.createElement('div', { key: 'notice', className: 'aag-custom-notice', role: 'status' }, notice))
    nodes.push(React.createElement('div', { key: 'filters', className: 'aag-filters aag-card-filters' },
      React.createElement('div', { className: 'aag-field aag-field-source' },
        React.createElement(CategorySelect, {
          id: 'aag-filter-source', value: source, label: props.t('settings.filter.source'),
          onChange: (value) => setSource(value === 'base' || value === 'custom' ? value : 'all'),
          options: [
            { value: 'all', label: props.t('settings.filter.allSources') },
            { value: 'base', label: props.t('custom.base') },
            { value: 'custom', label: props.t('custom.source') },
          ],
        })),
      React.createElement('div', { className: 'aag-field aag-field-category' },
        React.createElement(CategorySelect, {
          id: 'aag-filter-category',
          value: division,
          label: props.t('settings.filter.category'),
          onChange: setDivision,
          options: [...new Set([...expertDivisionFilterValues(), ...state.experts.map(expert => expert.division)])].map((value) => ({
            value,
            label: value === '' ? props.t('settings.filter.allCategories') : inputTriggerSourceName(value, props.getActive(), props.t),
          })),
        })),
      React.createElement('div', { className: 'aag-field aag-field-status' },
        React.createElement(CategorySelect, {
          id: 'aag-filter-status', value: status, label: props.t('settings.filter.status'), onChange: setStatus,
          options: [
            { value: '', label: props.t('settings.filter.allStatuses') },
            { value: 'enabled', label: props.t('settings.enabled') },
            { value: 'disabled', label: props.t('settings.disabled') },
          ],
        })),
      React.createElement('div', { className: 'aag-field aag-field-search' },
        React.createElement('div', { className: 'aag-search-wrap' },
          React.createElement(Input, {
            id: 'aag-filter-search', className: 'aag-search',
            value: query, prefix: React.createElement(Search, { size: 16, strokeWidth: 1.7, 'aria-hidden': true }),
            autoComplete: 'off', spellCheck: false, placeholder: props.t('settings.search.placeholder'),
            'aria-label': props.t('settings.search'),
            onChange: (event: React.ChangeEvent<HTMLInputElement>) => setQuery(event.currentTarget.value),
          }))),
      filterActions))
    if (filtered.length === 0) {
      nodes.push(React.createElement('div', { key: 'empty', className: 'aag-empty' },
        React.createElement('div', null, source === 'custom' && !hasFilter ? props.t('custom.emptyTitle') : props.t('settings.empty', { all: props.t('settings.filter.allCategories') })),
        source === 'custom' && !hasFilter ? React.createElement('p', { className: 'aag-note' }, props.t('custom.emptyHint')) : null,
        source === 'custom' && !hasFilter ? React.createElement(Button, { type: 'primary', onClick: () => openEditor() }, props.t('custom.new')) : null,
        hasFilter ? React.createElement(Button, { onClick: resetFilters }, props.t('settings.empty.reset')) : null))
    } else {
      nodes.push(React.createElement(ExpertCardWindow, {
        key: 'cards', items: filtered, resetKey: `${source}\0${division}\0${status}\0${query}`, render: (expert: ExpertView) => {
        const enabled = state.enabled.has(expert.slug)
        const avatar = EXPERT_AVATAR_URLS[expert.custom ? expert.avatar ?? 0 : expertAvatarIndexForDivision(expert.slug, expert.division)] ?? EXPERT_AVATAR_URLS[0]
        return React.createElement(LibraryCard, {
          key: expert.slug,
          name: displayName(expert, props.getActive()),
          avatar: React.createElement('img', { className: 'aag-expert-avatar', src: avatar, width: 44, height: 44, loading: 'lazy', decoding: 'async', alt: '' }),
          metadata: React.createElement(React.Fragment, null,
            React.createElement('span', { className: 'aag-division-pill' }, inputTriggerSourceName(expert.division, props.getActive(), props.t)),
            expert.conflict ? React.createElement('span', { className: 'aag-custom-badge', title: props.t('custom.nameConflictHint') }, props.t('custom.nameConflict')) : null,
            expert.custom ? React.createElement('span', { className: 'aag-custom-badge' }, props.t('custom.source')) : null
          ),
          description: displayDescription(expert, props.getActive()),
          enabled, disabled: isSaving || expert.conflict === true,
          enabledLabel: props.t('settings.enabled'), disabledLabel: props.t('settings.disabled'),
          toggle: () => toggle(expert.slug),
          moreItems: [
            { id: 'edit', label: props.t(expert.custom ? 'custom.edit' : 'custom.copy'), icon: React.createElement(expert.custom ? EditIcon : Copy, { size: 16, strokeWidth: 1.7, 'aria-hidden': true }), disabled: isSaving, onSelect: () => openEditor(expert) },
            ...(expert.custom ? [{ id: 'delete', label: props.t('custom.delete'), icon: React.createElement(TrashIcon, { size: 16, strokeWidth: 1.7, 'aria-hidden': true }), danger: true, disabled: isSaving, onSelect: () => { setDeleting(expert); setDeleteError(null) } }] : []),
          ],
          actions: React.createElement('button', { type: 'button', className: 'aag-card-action', title: props.t('settings.viewPromptTitle'), 'aria-label': props.t('settings.viewPromptTitle'), 'aria-haspopup': 'dialog', onClick: (event: React.MouseEvent<HTMLButtonElement>) => viewPrompt(expert, event.currentTarget) },
            React.createElement(Eye, { size: 18, strokeWidth: 1.7, 'aria-hidden': true }), React.createElement('span', { className: 'aag-card-action-text' }, props.t('settings.viewPrompt'))),
        })
      } }))
    }
  }
  return React.createElement('section', { className: 'aag-section', id: 'aag-expert-source-panel' }, nodes,
    editor === null || state === null ? null : React.createElement(CustomExpertEditor, {
      ...editor, remote: props.remote, t: props.t, locale: props.getActive(),
      divisions: [...new Set([...Object.keys(ZH_DIVISION), ...state.experts.map(expert => expert.division)])],
      onClose: () => setEditor(null), onSaved: (catalog: CatalogSnapshot) => {
        accept(catalog); setEditor(null); setSource('custom'); setQuery(''); setDivision(''); setStatus(''); setNotice(props.t('custom.saved'))
      },
    }),
    deleting === null ? null : React.createElement(CustomDeleteDialog, {
      name: deleting.name, busy: isSaving, error: deleteError, t: props.t, close: () => setDeleting(null), confirm: () => removeExpert(deleting.slug),
    }),
    openPrompt === null ? null : React.createElement(PromptDialog, {
      value: openPrompt, title: props.t('settings.promptTitle', { name: openPrompt.name }), closeLabel: props.t('settings.promptClose'), closeDialogLabel: props.t('modal.close'), returnFocus: openPrompt.returnFocus, onClose: () => setOpenPrompt(null),
    }),
    bulkConfirm === null || state === null ? null : React.createElement(LibraryConfirm, {
      title: props.t(
        bulkConfirm.mode === 'enable'
          ? (bulkConfirm.isFiltered ? 'settings.bulk.enableFilteredTitle' : 'settings.bulk.enableAllTitle')
          : (bulkConfirm.isFiltered ? 'settings.bulk.disableFilteredTitle' : 'settings.bulk.disableAllTitle')
      ),
      description: props.t(
        bulkConfirm.mode === 'enable' ? 'settings.bulk.enableConfirm' : 'settings.bulk.disableConfirm',
        { count: bulkConfirm.count, enabled: bulkConfirm.initialEnabledCount }
      ),
      danger: bulkConfirm.mode === 'disable',
      confirmLabel: props.t('settings.bulk.confirm'),
      cancelLabel: props.t('settings.bulk.cancel'),
      closeDialogLabel: props.t('modal.close'),
      busy: isSaving,
      error: bulkError,
      close: () => { if (!isSaving) setBulkConfirm(null) },
      confirm: executeBulkAction,
    }))
}

export function AgencySettingsPanel(props: React.ComponentProps<typeof ExpertCardsSettings> & TeamLocaleProps & {
  closeSettings?: () => void
  prepareTeamSelection(): (team: ExpertTeam, example?: string) => boolean | Promise<boolean>
}) {
  const teamLocale = useTeamLocale(props)
  const [view, setView] = React.useState<'experts' | 'teams'>('experts')
  const [expertSummary, setExpertSummary] = React.useState({ total: 0, enabled: 0 })
  const [teamSummary, setTeamSummary] = React.useState({ total: 0, enabled: 0 })
  const tabLabel = (icon: React.ReactElement, name: string, total: number, enabled: number) => React.createElement(React.Fragment, null,
    icon,
    name,
    React.createElement('span', { className: 'aag-tab-count', 'aria-hidden': true }, React.createElement('strong', null, total)),
    React.createElement('span', { className: 'aag-tab-count aag-tab-enabled-count', 'aria-hidden': true }, props.t('summary.enabledPrefix'), React.createElement('strong', null, enabled)),
  )
  const navigation = React.createElement(SegmentedTabs, {
    className: 'aag-library-tabs', label: props.t('tabs.libraryType'), value: view,
    onChange: (value) => { if (value === 'experts' || value === 'teams') setView(value) },
    items: [
      { value: 'experts' as const, id: 'aag-library-tab-experts', panelId: 'aag-library-panel-experts', label: tabLabel(expertIcon(), props.t('settings.nav'), expertSummary.total, expertSummary.enabled) },
      { value: 'teams' as const, id: 'aag-library-tab-teams', panelId: 'aag-library-panel-teams', label: tabLabel(teamTabIcon(), props.t('tabs.teams'), teamSummary.total, teamSummary.enabled) },
    ],
  })
  // 两个名册都保持挂载，切换时不丢失筛选，也不重新等待第一次加载。
  return React.createElement('section', { className: 'aag-section aag-library-shell' },
    React.createElement('div', { className: 'aag-section-card' },
      React.createElement('header', { className: 'aag-toolbar' },
        React.createElement('div', { className: 'aag-title-row' },
          React.createElement('h2', { className: 'aag-title' }, props.t('settings.title')),
          settingsGithubLinks(props.t)),
        React.createElement('p', { className: 'aag-desc' }, props.t('settings.desc')))),
    React.createElement('div', { className: 'aag-library-navigation' }, navigation),
    React.createElement('div', { id: 'aag-library-panel-experts', hidden: view !== 'experts' }, React.createElement(ExpertCardsSettings, { ...props, closeSettings: props.closeSettings ?? (props as { close?: () => void }).close, sharedHeader: true, onSummary: setExpertSummary })),
    React.createElement('div', { id: 'aag-library-panel-teams', hidden: view !== 'teams' }, React.createElement(TeamLocaleContext.Provider, { value: teamLocale }, React.createElement(TeamsPanel, {
      remote: props.remote as TeamRemote, sharedHeader: true, onSummary: setTeamSummary, prepareSelect: props.prepareTeamSelection,
      closeSettings: props.closeSettings ?? (props as { close?: () => void }).close,
      onExpertsChanged: () => { void readEnabled(props.remote).then(value => props.onEnabledChange?.(value.enabled)) },
    }))))
}

/**
 * Promise 竞速超时包装，解决底层网络层未透传 AbortSignal 导致死锁的隐患。
 */
export async function withTimeout<T>(promise: Promise<T>, ms: number, errorMessage = 'RPC_TIMEOUT'): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(errorMessage)), ms)
  })
  try {
    return await Promise.race([promise, timeoutPromise])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

const ASK_CARD = '[data-question-key]'
const ASK_RADIO = 'button[role="radio"]'

// The host groups Skip and Submit as sibling buttons; pager buttons have a third child.
function isAskSubmitButton(button: HTMLButtonElement): boolean {
  if (!button.closest('footer')) return false
  const actions = Array.from(button.parentElement?.children ?? [])
  return actions.length === 2 && actions[0]?.matches('button') === true && actions[1] === button
    && !button.hasAttribute('aria-label') && !button.hasAttribute('aria-expanded')
}

export async function fetchConfirmedDraft(options: {
  read: () => Promise<RemoteResult<StoredProposal | null>>
  isCurrent: () => boolean
  sessionId: string
  kind: DraftKind
  maxAttempts?: number
  delayMs?: number
  timeoutMs?: number
}): Promise<StoredProposal | undefined> {
  for (let attempt = 0; attempt < (options.maxAttempts ?? 4); attempt++) {
    await new Promise(resolve => setTimeout(resolve, (options.delayMs ?? 200) * (attempt + 1)))
    if (!options.isCurrent()) return
    try {
      const res = await withTimeout(options.read(), options.timeoutMs ?? 2000)
      if (!options.isCurrent()) return
      if (res.ok && res.value) {
        const proposal = res.value
        if (proposal.sessionId !== options.sessionId || proposal.kind !== options.kind) return
        if (proposal.confirmed === true) return proposal
      }
    } catch { /* A failed read is not confirmation. */ }
  }
}

export function installDraftInteractions(options: {
  remote: AgencyAgentsRemoteApi
  getSessionId: () => string | undefined
  subscribeSession?: (listener: () => void) => (() => void) | undefined
  getLocale: () => AgencyLocale
  t: TranslateNS<'agency'>,
  onSaved?: (catalog?: CatalogSnapshot) => void,
}): () => void {
  const pending = new Set<string>()
  const handled = new WeakSet<Element>()
  const editors = new Map<string, () => void>()
  let disposed = false
  let generation = 0
  let currentSession = options.getSessionId()
  const closeEditors = () => { for (const close of editors.values()) close() }
  const unsubscribe = options.subscribeSession?.(() => {
    const next = options.getSessionId()
    if (next === currentSession) return
    currentSession = next
    generation++
    closeEditors()
  })
  const sessionGuard = (sessionId: string) => {
    const started = generation
    return () => !disposed && generation === started && options.getSessionId() === sessionId
  }
  const open = (id: string, proposal: StoredProposal, isCurrent: () => boolean, entry: 'manual' | 'confirmation') => {
    if (editors.has(id) || !isCurrent()) return
    const close = openGlobalDraftEditor({ proposal, remote: options.remote, locale: options.getLocale(), t: options.t,
      isCurrent,
      revalidate: async () => {
        if (!isCurrent()) return false
        const refreshed = await withTimeout(options.remote.getPendingProposal(id), 2000)
        return isCurrent() && refreshed.ok && refreshed.value !== null
          && refreshed.value.sessionId === proposal.sessionId && refreshed.value.kind === proposal.kind
          && (entry === 'manual' || refreshed.value.confirmed === true)
      },
      onSaved: options.onSaved, onClose: () => { editors.delete(id) } })
    editors.set(id, close)
  }

  const autoOpen = (button: HTMLButtonElement, keyboard: boolean) => {
    const card = button.closest(ASK_CARD)
    if (!card || handled.has(card) || button.disabled || (keyboard ? !button.matches(ASK_RADIO) : !isAskSubmitButton(button))) return
    const selected = card.querySelectorAll(`${ASK_RADIO}[aria-checked="true"]:not(:disabled)`)
    if (selected.length !== 1 || !isPositiveDraftLabel(selected[0]?.getAttribute('aria-label'))) return
    const markers = Array.from(card.querySelectorAll('code')).flatMap(code => parseDraftMarker(code.textContent ?? '') ?? [])
    if (markers.length !== 1) return
    const marker = markers[0]!
    const { id, kind } = marker
    const sessionId = options.getSessionId()
    if (!sessionId || pending.has(id) || editors.has(id)) return
    pending.add(id)
    const isCurrent = sessionGuard(sessionId)
    void fetchConfirmedDraft({ read: () => options.remote.getPendingProposal(id), isCurrent, sessionId, kind })
      .then(proposal => {
        if (!proposal || !isCurrent()) return
        handled.add(card)
        open(id, proposal, isCurrent, 'confirmation')
      }).finally(() => { pending.delete(id) })
  }

  const handleClick = (event: MouseEvent) => {
    const target = event.target instanceof Element ? event.target : null
    const href = target?.closest('a[href]')?.getAttribute('href')
    if (href?.startsWith('dsh-agency:')) {
      event.preventDefault()
      event.stopPropagation()
      if (event.type !== 'click' || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const id = parseDraftAction(href)
      const sessionId = options.getSessionId()
      if (!id || !sessionId || pending.has(id) || editors.has(id)) return
      pending.add(id)
      const isCurrent = sessionGuard(sessionId)
      // Deliberate preview-link clicks remain independent of the Ask confirmation.
      void Promise.resolve().then(() => withTimeout(options.remote.getPendingProposal(id), 2000)).then(res => {
        if (isCurrent() && res.ok && res.value?.sessionId === sessionId) open(id, res.value, isCurrent, 'manual')
      }).catch(() => {}).finally(() => { pending.delete(id) })
      return
    }
    const button = target?.closest('button')
    if (button) autoOpen(button, false)
  }
  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || event.isComposing || event.repeat) return
    const button = event.target instanceof Element ? event.target.closest('button') : null
    if (button) autoOpen(button, true)
  }
  document.addEventListener('click', handleClick, true)
  document.addEventListener('auxclick', handleClick, true)
  document.addEventListener('keydown', handleKeyDown, true)
  return () => {
    disposed = true
    unsubscribe?.()
    closeEditors()
    document.removeEventListener('click', handleClick, true)
    document.removeEventListener('auxclick', handleClick, true)
    document.removeEventListener('keydown', handleKeyDown, true)
  }
}

export interface RegisterSettingsSectionOptions {
  readonly id?: string
  readonly order?: number
  readonly label: () => string
  readonly locale: string
  readonly icon?: string
  readonly renderPanel: (props: any) => React.ReactElement
  readonly renderIcon?: React.ComponentType<{ size?: number }>
}

export interface RegisterSettingsSectionResult {
  readonly offSection: (() => void) | null
  readonly offIcon: (() => void) | null
}

export function registerSettingsSection(
  slots: {
    spec?: (name: string) => unknown
    specDynamic?: (name: string) => unknown
    register: (options: Record<string, unknown>, component: unknown) => unknown
  },
  options: RegisterSettingsSectionOptions,
): RegisterSettingsSectionResult {
  let offSection: (() => void) | null = null
  let offIcon: (() => void) | null = null

  // 1. 优先注册面板正文，确保各代宿主下页面可用
  try {
    const unreg = slots.register(
      {
        name: 'settings.section',
        id: options.id ?? 'agency-agents',
        order: options.order ?? 20,
        label: options.label,
        locale: options.locale,
        ...({ icon: options.icon ?? 'expert' } as Record<string, unknown>),
      },
      options.renderPanel,
    )
    offSection = typeof unreg === 'function' ? () => { (unreg as () => void)() } : () => {}
  } catch (reason) {
    console.warn('agency-agents: register settings.section failed:', reason)
    return { offSection: null, offIcon: null }
  }

  // 2. 独立探测与注册图标：优先使用宿主 SlotRegistry 门面公开的 spec()，兼容回退 specDynamic()
  if (options.renderIcon) {
    try {
      const probe = typeof slots.spec === 'function' ? slots.spec : slots.specDynamic
      if (typeof probe === 'function' && probe.call(slots, 'settings.section.icon') !== undefined) {
        const unregIcon = slots.register({
          name: 'settings.section.icon',
          id: options.id ?? 'agency-agents',
          locale: options.locale,
        }, options.renderIcon)
        offIcon = typeof unregIcon === 'function' ? () => { (unregIcon as () => void)() } : null
      }
    } catch (reason) {
      console.warn('agency-agents: register settings.section.icon failed:', reason)
      offIcon = null
    }
  }

  return { offSection, offIcon }
}

export const inject = ['slots', 'inputTriggers', 'locale', 'remote', 'sessions', 'conversation']

export async function apply(ctx: ClientContext): Promise<() => void> {
  ctx.effect(() => {
    const tag = document.createElement('style')
    tag.dataset.plugin = PLUGIN_ID
    tag.textContent = CSS + CUSTOM_EDITOR_CSS
    document.head.appendChild(tag)
    return () => { tag.remove() }
  }, 'agency-agents: style')

  // 注册 8 语词条；t 为稳定引用（调用时读取当前 locale），locale 切换由
  // framework 以 (namespace, revision) 重新派生注入的 t 并触发重渲染。
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'agency-agents: dictionaries')
  const t = ctx.locale.bind(NS)
  const getRawLocaleActive = (): unknown => {
    const localeService = ctx.locale as unknown as { getSnapshot?: () => { active?: unknown }; snapshot?: { active?: unknown } }
    return localeService?.getSnapshot?.()?.active ?? localeService?.snapshot?.active
  }
  const getActive = (): 'zh' | 'en' => personaLocale(normalizeAgencyLocale(getRawLocaleActive()))
  const getTeamLocale = (): TeamLocale => normalizeAgencyLocale(getRawLocaleActive())
  const teamLocaleProps = { getTeamLocale, subscribeTeamLocale: (listener: () => void) => ctx.locale.subscribe(listener) }
  installSettingsNavIcon(ctx)

  // 挂载本插件的 Typert Remote：host 端由 gateway 的 SRC 自动发现（@Remote
  // markers）。namespace 是独立的 Cordis 服务，必须在挂载后通过 ctx.get()
  // 获取；直接读取 ctx.remote.agencyAgents 会要求预先注入该服务并导致死锁。
  const disposeRemote = await ctx.remote.$mount(TYPERT_REMOTE)
  const remote = ctx.get('remote.agencyAgents') as AgencyAgentsRemoteApi | undefined
  if (remote === undefined) throw new Error(teamText(getTeamLocale(), 'agency-agents Remote 挂载后不可用'))

  let syncSettingsSection: (() => void) | undefined
  let unmountSettingsSection: (() => void) | undefined

  const sidebarController = setupSidebarEntry(ctx, {
    renderPanel: (ownerProps: any) => React.createElement(AgencySettingsPanel, {
      ...ownerProps,
      closeSettings: () => {
        const layout = ctx.get('layout') as any
        if (typeof layout?.selectPanel === 'function') {
          layout.selectPanel(null)
        }
      },
      remote,
      getActive,
      ...teamLocaleProps,
      getLocale: () => getRawLocaleActive(),
      onEnabledChange: updateEnabledForMentions,
      prepareTeamSelection: bindExpertInsertion().prepareTeamSelection,
    }),
    ns: NS,
    onLocationChange: () => syncSettingsSection?.(),
    injectProps: () => ({
      remote,
      getActive,
      ...teamLocaleProps,
      getLocale: () => getRawLocaleActive(),
      onEnabledChange: updateEnabledForMentions,
      prepareTeamSelection: bindExpertInsertion().prepareTeamSelection,
    }),
  })
  ctx.effect(() => () => {
    sidebarController.destroy()
    unmountSettingsSection?.()
  }, 'agency-agents: sidebar entry')

  let enabledForMentions: ReadonlySet<string> | undefined
  const lexiconListeners = new Set<() => void>()
  const updateEnabledForMentions = (enabled: ReadonlySet<string>): void => {
    const unchanged = enabledForMentions !== undefined
      && enabledForMentions.size === enabled.size
      && [...enabled].every((slug) => enabledForMentions?.has(slug) === true)
    if (unchanged) return
    enabledForMentions = new Set(enabled)
    for (const listener of lexiconListeners) listener()
  }
  const refreshEnabledForMentions = (): void => {
    void readEnabled(remote).then((current) => updateEnabledForMentions(current.enabled)).catch((error: unknown) => console.warn('[agency-agents] 名册刷新失败：', error))
  }
  ctx.effect(() => subscribeCatalog(remote, () => {
    updateEnabledForMentions(catalogState(remote).enabled)
    for (const listener of lexiconListeners) listener()
  }), 'agency-agents: catalog changes')
  if (typeof remote.getTeams === 'function') void refreshTeams(remote as TeamRemote).catch((error: unknown) => console.warn('[agency-agents] 专家团预加载失败：', error))
  if (typeof ctx.inject === 'function') {
    ctx.inject(['uiConversation'], (scope) => {
      const uiConversation = scope.uiConversation
      if (uiConversation === undefined) return
      const register = () => registerAgencyTeamUserText({
        uiConversation,
        slots: ctx.slots as unknown as UserTextRegistrationOptions['slots'],
        remote: remote as TeamRemote,
        getRawLocale: getRawLocaleActive,
        getTeamLocale,
        subscribeLocale: (listener) => ctx.locale.subscribe(listener),
        t,
      })
      if (typeof scope.effect === 'function') {
        scope.effect(register, 'agency-agents: team user-text')
      } else {
        ctx.effect(register, 'agency-agents: team user-text')
      }
    })
  }
  await readEnabled(remote).catch((error: unknown) => console.warn('[agency-agents] 初始名册读取失败，设置页可重试：', error))
  ctx.effect(() => {
    const names = installNativeTeamNames(async () => {
      if (!remote.getTeams) return new Map<string, string>()
      const teamsRemote = remote as TeamRemote
      const snapshot = teamState(teamsRemote) ?? await refreshTeams(teamsRemote)
      const experts = catalogState(remote).experts
      const active = getActive()
      const members = new Map(Object.entries(snapshot.nativeMembers ?? {}).flatMap(([identity, slug]) => {
        const expert = experts.find(item => item.slug === slug && !item.conflict)
        return expert ? [[identity, displayName(expert, active)] as const] : []
      }))
      const teamLocale = getTeamLocale()
      const teams = snapshot.teams.map(team => {
        const label = localizeTeam(team, teamLocale).name
        return { names: [...new Set([team.name, label])], label }
      })
      return { members, teams }
    }, error => console.warn('[agency-agents] 原生成员显示名读取失败：', error))
    const localeDispose = ctx.locale.subscribe(() => { void names.refresh() })
    const catalogDispose = subscribeCatalog(remote, () => { void names.refresh() })
    return () => { localeDispose(); catalogDispose(); names.dispose() }
  }, 'agency-agents: native member names')
  const resolveTarget = (sessionId?: SessionId): ReferenceInsertionTarget | undefined => resolveReferenceInsertionTarget(
    ctx.sessions as unknown as ReferenceSessionAccess, sessionId,
    (actx) => actx.get('conversation') as ReferenceConversationAccess | undefined,
  )
  const insertTask = (current: ReferenceInsertionTarget | undefined, reference: ReferenceInsert, sessionId?: SessionId, span?: TokenSpan): boolean => {
    if (current === undefined) return false
    const sessions = ctx.sessions as unknown as ReferenceSessionAccess
    const id = resolveTargetSessionId(sessions, sessionId)
    const actx = id === undefined ? undefined : sessions.scope?.(id) ?? sessions.binding?.(id)?.ctx
    const expert = catalogState(remote).experts.find(item => item.slug === reference.ref)
    const example = expert === undefined ? undefined : expertTaskExample(expert, getActive())
    return insertExpertReference({
      state: current.state,
      insertReference: (ref, tokenSpan) => current.insertReference(ref, tokenSpan),
      insertText: (text, tokenSpan) => actx?.bail(actx, 'slash/input-insert-text', { text, span: tokenSpan }) === true,
      notify: (level, text) => current.notify?.(level, text),
    }, reference, example, span, t('discovery.exampleFailed'))
  }
  // 同一缓存供工具栏和 @ 标签使用，语言切换不丢失已插入团队名称。
  let teamCache: ExpertTeam[] = []
  const insertTeamTask = async (current: ReferenceInsertionTarget | undefined, team: ExpertTeam, example?: string, sessionId?: SessionId, span?: TokenSpan): Promise<boolean> => {
    if (!current) return false
    teamCache = [...teamCache.filter(item => item.id !== team.id), team]
    const locale = getTeamLocale()
    const sessions = ctx.sessions as unknown as ReferenceSessionAccess
    const id = resolveTargetSessionId(sessions, sessionId)
    const actx = id === undefined ? undefined : sessions.scope?.(id) ?? sessions.binding?.(id)?.ctx
    return insertTeamReference({ state: current.state, insertReference: (ref, tokenSpan) => current.insertReference(ref, tokenSpan),
      insertText: (text, tokenSpan) => actx?.bail(actx, 'slash/input-insert-text', { text, span: tokenSpan }) === true,
      notify: (level, text) => current.notify?.(level, text) }, localizeTeam(team, locale), example, span, locale)
  }
  const bindExpertInsertion = (sessionId?: SessionId): {
    readonly insertReference: (reference: ReferenceInsert) => boolean
    readonly prepareInsertion: () => (reference: ReferenceInsert) => boolean
    readonly prepareTeamSelection: () => (team: ExpertTeam, example?: string) => boolean | Promise<boolean>
  } => {
    const target = (): ReferenceInsertionTarget | undefined => resolveTarget(sessionId)
    return {
      prepareTeamSelection: () => {
        const current = target()
        return (team, example) => current !== undefined && target() === current && insertTeamTask(current, team, example, sessionId)
      },
      insertReference: (reference) => insertTask(target(), reference, sessionId),
      prepareInsertion: () => {
        const current = target()
        return reference => current !== undefined && target() === current && insertTask(current, reference, sessionId)
      },
    }
  }

  let offSettingsSection: (() => void) | null = null
  let offSettingsIcon: (() => void) | null = null
  let settingsSectionSupported = false

  const mountSettingsSection = () => {
    if (!settingsSectionSupported || offSettingsSection) return
    if (sidebarController && !sidebarController.isSettingsSectionEnabled()) return

    const { offSection, offIcon } = registerSettingsSection(
      ctx.slots as unknown as {
        spec?: (name: string) => unknown
        specDynamic?: (name: string) => unknown
        register: (options: Record<string, unknown>, component: unknown) => unknown
      },
      {
        id: 'agency-agents',
        order: 20,
        label: () => t('settings.nav'),
        locale: NS,
        icon: 'expert',
        renderPanel: (props: any) => React.createElement(AgencySettingsPanel, {
          ...props,
          closeSettings: (props as { close?: () => void }).close,
          remote,
          getActive,
          ...teamLocaleProps,
          getLocale: () => getRawLocaleActive(),
          onEnabledChange: updateEnabledForMentions,
          prepareTeamSelection: bindExpertInsertion().prepareTeamSelection,
        }),
        renderIcon: AgentsNavIcon,
      },
    )
    offSettingsSection = offSection
    offSettingsIcon = offIcon
  }

  unmountSettingsSection = () => {
    if (offSettingsSection) {
      try { offSettingsSection() } catch {}
      offSettingsSection = null
    }
    if (offSettingsIcon) {
      try { offSettingsIcon() } catch {}
      offSettingsIcon = null
    }
  }

  syncSettingsSection = () => {
    if (sidebarController?.isSettingsSectionEnabled?.() ?? true) {
      mountSettingsSection()
    } else {
      unmountSettingsSection!()
    }
  }

  ctx.slots.inject('settings.section', () => {
    settingsSectionSupported = true
    syncSettingsSection!()
    return () => {
      settingsSectionSupported = false
      unmountSettingsSection!()
    }
  })

  if (typeof sidebarController.onLocationChange === 'function') {
    sidebarController.onLocationChange(() => syncSettingsSection?.())
  }

  ctx.slots.inject('conversation.input.left', () => ctx.slots.register(
    {
      name: 'conversation.input.left', id: 'agency-agents', order: 0, locale: NS,
      ...({ inject: bindExpertInsertion } as Record<string, unknown>),
    },
    (props) => React.createElement(AgentsButton, { ...props, remote, getActive, ...teamLocaleProps, onEnabledChange: updateEnabledForMentions }),
  ))

  ctx.slots.inject('conversation.hero.options', () => ctx.slots.register(
    {
      name: 'conversation.hero.options', id: 'agency-agents-recommend', order: 10, locale: NS,
    },
    (props) => {
      // 开关门禁：默认关闭；未开启时不渲染推荐栏
      if (!sidebarController.isComposerRecommendEnabled()) return null

      const fallbackTarget = resolveTarget((props as any)?.sessionId)
      const { sessionId, draft, occurrences } = resolveRecommendInputs(props, fallbackTarget)
      const target = resolveTarget(sessionId as SessionId) ?? fallbackTarget

      const catalog = catalogState(remote)
      const teamLocale = getTeamLocale()
      const currentTeams = (teamState(remote as TeamRemote)?.teams ?? teamCache).map(team => localizeTeam(team, teamLocale))

      return React.createElement(RecommendBar, {
        draft,
        experts: catalog.experts,
        teams: currentTeams,
        enabledExpertSlugs: new Set(catalog.enabled),
        enabledTeamIds: new Set(teamState(remote as TeamRemote)?.enabledTeams ?? []),
        activeLocale: getActive(),
        t,
        currentOccurrences: occurrences,
        target,
        inDock: false,
        onSelect: (candidate) => {
          if (!target) return
          if (candidate.kind === 'expert') {
            const expert = catalog.experts.find(e => e.slug === candidate.id)
            if (expert) {
              const active = getActive()
              void insertTask(target, buildExpertReference(expert, active), sessionId as SessionId)
            }
          } else if (candidate.kind === 'team' && candidate.team) {
            void insertTeamTask(target, candidate.team, undefined, sessionId as SessionId)
          }
        },
      })
    },
  ))

  // 已对过话的会话（hero 已卸载）：在输入框右上沿（conversation.input.dock 右对齐）接管渲染
  ctx.slots.inject('conversation.input.dock', () => ctx.slots.register(
    {
      name: 'conversation.input.dock', id: 'agency-agents-recommend-dock', order: 50, locale: NS,
    },
    (props) => {
      if (!sidebarController.isComposerRecommendEnabled()) return null

      const fallbackTarget = resolveTarget((props as any)?.sessionId)
      const { sessionId, draft, occurrences } = resolveRecommendInputs(props, fallbackTarget)

      // 空白新会话已有 conversation.hero.options 负责渲染，dock 中直接静默跳过防重
      const targetSessionId = resolveTargetSessionId(ctx.sessions as unknown as ReferenceSessionAccess, sessionId as SessionId)
      const sessionSummary = targetSessionId ? (ctx.sessions as any)?.list?.getSnapshot?.()?.byId?.[targetSessionId] : undefined
      const isBlank = sessionSummary?.blank ?? (props as any)?.session?.getSnapshot?.()?.blank
      if (isBlank === true) return null

      const target = resolveTarget(sessionId as SessionId) ?? fallbackTarget
      const catalog = catalogState(remote)
      const teamLocale = getTeamLocale()
      const currentTeams = (teamState(remote as TeamRemote)?.teams ?? teamCache).map(team => localizeTeam(team, teamLocale))

      return React.createElement(RecommendBar, {
        draft,
        experts: catalog.experts,
        teams: currentTeams,
        enabledExpertSlugs: new Set(catalog.enabled),
        enabledTeamIds: new Set(teamState(remote as TeamRemote)?.enabledTeams ?? []),
        activeLocale: getActive(),
        t,
        currentOccurrences: occurrences,
        target,
        inDock: true,
        onSelect: (candidate) => {
          if (!target) return
          if (candidate.kind === 'expert') {
            const expert = catalog.experts.find(e => e.slug === candidate.id)
            if (expert) {
              const active = getActive()
              void insertTask(target, buildExpertReference(expert, active), sessionId as SessionId)
            }
          } else if (candidate.kind === 'team' && candidate.team) {
            void insertTeamTask(target, candidate.team, undefined, sessionId as SessionId)
          }
        },
      })
    },
  ))

  const registerInputTriggerSources = (): (() => void) => {
    const disposers: Array<() => void> = []
    try {
      const teamRemote = remote as TeamRemote
      if (typeof teamRemote.getTeams === 'function') disposers.push(ctx.inputTriggers.registerSource({
        trigger: '@', name: TEAM_REFERENCE_SOURCE, order: 99,
        candidates: async (_session, request) => {
          const locale = getTeamLocale()
          const cached = teamState(teamRemote)
          const snapshot = cached ?? await refreshTeams(teamRemote)
          if (cached) void refreshTeams(teamRemote).catch((error: unknown) => console.warn('[agency-agents] 专家团刷新失败：', error))
          teamCache = snapshot.teams
          return teamCache.map(team => localizeTeam(team, locale)).filter(team => snapshot.enabledTeams.includes(team.id) && `${team.name} ${team.description}`.toLowerCase().includes(String(request.query ?? '').toLowerCase())).map(team => ({ name: `${team.name} · ${t('tabs.teams')}`, hint: team.id, section: t('tabs.teams') }))
        },
        onPick: pick => {
          const team = teamCache.find(team => team.id === pick.candidate.hint)
          if (!team) return undefined
          const target = resolveTarget(pick.session.sessionId)
          const locale = getTeamLocale()
          if (!target) return { insert: teamReference(localizeTeam(team, locale), locale) }
          void insertTeamTask(target, team, undefined, pick.session.sessionId, pick.span).catch(error => target.notify?.('error', error instanceof Error ? error.message : teamText(locale, '操作失败。')))
          return 'handled'
        },
        codec: {
          clipboardText: id => {
            const locale = getTeamLocale()
            const team = (teamState(teamRemote)?.teams ?? teamCache).find(team => team.id === id)
            return teamText(locale, '@专家团：{0}\u00a0', [team ? localizeTeam(team, locale).name : teamText(locale, '已移除团队（请重新选择）')])
          },
          serialize: async id => {
            const locale = getTeamLocale()
            const [snapshot, catalog] = await Promise.all([refreshTeams(teamRemote), unwrap(teamRemote.getCatalog())])
            teamCache = snapshot.teams
            const team = teamCache.find(team => team.id === id)
            if (!team || !snapshot.enabledTeams.includes(id) || team.members.some(member => !catalog.enabled.includes(member.expertSlug) || !catalog.experts.some(e => e.slug === member.expertSlug && !e.conflict))) throw new Error(teamText(locale, '团队已停用或成员失效，请修复后再发送。'))
            const validId = team.builtin ? BUILTIN_TEAMS.some(builtin => builtin.id === team.id) : TEAM_CUSTOM_ID.test(team.id)
            if (!validId) throw new Error(teamText(locale, '团队已停用或成员失效，请修复后再发送。'))
            return `<agency-team id="${team.id}" />`
          },
        },
      }))
      const divisions = [...new Set([...DIVISION_ORDER, ...catalogState(remote).experts.map(expert => expert.division)])]
      for (const [i, div] of divisions.entries()) {
        const source = {
          trigger: '@',
          name: inputTriggerSourceId(div),
          order: 100 + i,
          showGroupTitle: false,
          candidates: async (_session, req) => {
            const current = await readEnabled(remote).catch(() => undefined)
            if (current === undefined) return []
            const enabled = current.enabled
            updateEnabledForMentions(enabled)
            const q = String(req.query ?? '').toLowerCase()
            return current.experts
              .filter((e) => e.division === div && enabled.has(e.slug) && (q === '' || matchExpertQuery(e, q)))
              .map((e) => ({
                name: inputTriggerCandidateName(e, getActive()),
                hint: e.slug,
                section: inputTriggerSourceName(div, getActive(), t),
              }))
          },
          onPick: (pick) => {
            const slug = pick.candidate.hint ?? ''
            const expert = catalogState(remote).experts.find((item) => item.slug === slug && catalogState(remote).enabled.has(slug))
            if (expert === undefined) return undefined
            const reference = buildExpertReference(expert, getActive())
            const target = resolveTarget(pick.session.sessionId)
            if (target === undefined) return { insert: reference }
            return insertTask(target, reference, pick.session.sessionId, pick.span) ? 'handled' : undefined
          },
          ...(i === 0 ? { warm: () => refreshEnabledForMentions() } : {}),
          lexicon: () => enabledForMentions === undefined
            ? undefined
            : buildExpertMentionLexicon(catalogState(remote).experts.filter((expert) => expert.division === div), enabledForMentions, getActive()),
          subscribeLexicon: (_session, listener) => {
            lexiconListeners.add(listener)
            return () => { lexiconListeners.delete(listener) }
          },
          codec: {
            clipboardText: (slug) => expertMentionFromReference(slug, getActive(), catalogState(remote).experts),
            serialize: async (slug) => {
              const current = await readEnabled(remote)
              if (!current.experts.some(expert => expert.slug === slug) || !current.enabled.has(slug)) throw new Error(t('custom.unavailable'))
              return expertMentionFromReference(slug, getActive(), current.experts)
            },
          },
        } as InputTriggerSource & { readonly showGroupTitle?: boolean }
        disposers.push(ctx.inputTriggers.registerSource(source))
      }
    } catch (error) {
      for (const dispose of disposers.reverse()) dispose()
      throw error
    }
    return () => {
      for (const dispose of disposers.reverse()) dispose()
    }
  }

  ctx.effect(() => {
    // 候选与分组标题在 candidates() 内动态读取 t() 与 getActive()，只需在 zh↔en 切换时刷新提及词典。
    let active = getActive()
    const disposeSources = registerInputTriggerSources()
    const unsubscribe = ctx.locale.subscribe(() => {
      const next = getActive()
      if (next === active) return
      active = next
      for (const listener of lexiconListeners) listener()
    })
    return () => {
      unsubscribe()
      disposeSources()
    }
  }, 'agency-agents: @ menu sources')

  ctx.effect(() => installDraftInteractions({
    remote,
    getSessionId: () => resolveTargetSessionId(ctx.sessions as unknown as ReferenceSessionAccess),
    subscribeSession: listener => (ctx.sessions as unknown as ReferenceSessionAccess).list?.subscribe?.(listener),
    getLocale: () => normalizeAgencyLocale(getRawLocaleActive()),
    t,
    onSaved: savedCatalog => {
      if (savedCatalog) acceptCatalog(remote, savedCatalog)
      void readEnabled(remote).then(value => updateEnabledForMentions(value.enabled))
    },
  }), 'agency-agents: draft interaction listener')

  return () => {
    sidebarController.destroy()
    void disposeRemote()
  }
}
