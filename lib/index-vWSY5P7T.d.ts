import schema from "@deepseek-ai/schemastery";
import { Context } from "@deepseek-ai/cordis";
import "@deepseek-ai/dsh-settings";
//#region src/names.d.ts
/** 智能体 slug（文件名去 .md）→ 中文名（现实岗位）。缺省时回退英文 frontmatter name。 */
declare const ZH_NAME: Readonly<Record<string, string>>;
//#endregion
//#region src/i18n.d.ts
/** Legacy EN/ZH consumer contract. New host workflows use AgencyLocale. */
type LocaleId = 'zh' | 'en';
//#endregion
//#region src/plugin-settings.d.ts
declare const ENTRY_LOCATIONS: readonly ["both", "sidebar", "settings"];
type EntryLocation = (typeof ENTRY_LOCATIONS)[number];
//#endregion
//#region src/index.d.ts
declare const AGENCY_BUILD_VERSION: string;
declare const name = "agency-agents";
declare const inject: string[];
declare const DEFAULT_DIVISIONS: string[];
/** 一次批量召唤的专家数量上限，避免无界并行拖垮宿主。 */
declare const SUMMON_EXPERTS_MAX = 8;
/** 批量召唤的并发上限。 */
declare const SUMMON_EXPERTS_CONCURRENCY = 4;
/** 单条任务的 Unicode 码点上限。默认 3000。本机实测单条约 3200 字时工具 JSON 仍合法，约 7200 字时未转义引号会让宿主在专家启动前结束回合。 */
declare const SUMMON_TASK_MAX_CHARS = 3000;
declare const SUMMON_TASK_MIN_LIMIT = 200;
declare const SUMMON_TASK_MAX_LIMIT = 4000;
/** 规范化单条任务字符上限：缺省使用默认 3000，越界值钳制在 200–4000 安全区间。 */
declare function normalizeSummonTaskMaxChars(value: unknown): number;
/** 已校验的批量召唤条目。 */
interface SummonExpertSpec {
  readonly expert: unknown;
  readonly task: string;
  readonly provider?: unknown;
  readonly model?: unknown;
  readonly reasoning_effort?: unknown;
}
/** 批量召唤中单个专家的结果。 */
interface SummonExpertItemResult {
  readonly expert: string;
  readonly ok: boolean;
  readonly answer: string;
  readonly error?: string;
}
/** 校验批量召唤入参：非空、数量上限、专家名非空、任务非空且不超过码点上限。 */
declare function validateSummonSpecs(specs: unknown, locale: LocaleId, maxChars?: number): SummonExpertSpec[];
/** 受限并发地映射异步任务，结果顺序与输入一致。 */
declare function mapPool<T, R>(items: readonly T[], concurrency: number, mapper: (item: T, index: number) => Promise<R>, signal?: AbortSignal): Promise<R[]>;
/** 把单次专家运行结果收成批量条目；失败时保留原始查询作为专家名。 */
declare function toSummonItemResult(query: unknown, result: {
  expert: string;
  answer: string;
} | Error): SummonExpertItemResult;
/** One resolved expert ready to be summoned. */
interface Expert {
  readonly slug: string;
  readonly name: string;
  readonly nameEn: string;
  readonly description: string;
  readonly descriptionEn: string;
  readonly emoji: string;
  readonly division: string;
  readonly divisionZh: string;
}
/** Plugin config: the persona root, the subagent provider, and the divisions to scan. */
interface Config {
  /** Directory holding the `division/*.md` persona files. */
  root: string;
  /** `ctx.subagents` provider name (default `spawn`). */
  provider: string;
  /** Division directory names to scan under `root`. */
  divisions: string[];
  /** 可选的正整数绝对子代理深度上限；未设置时沿用 provider 的默认行为。 */
  maxDepth?: number;
  /** 入口展示位置：both / sidebar / settings（未配置时默认 both）。 */
  entryLocation?: EntryLocation;
  /** 兼容历史配置的旧版侧边栏开关。 */
  sidebarEntry?: boolean;
  /** 输入框上方任务智能推荐开关（默认 false）。 */
  composerRecommend?: boolean;
  /** 单条专家召唤任务的 Unicode 码点上限。默认 3000，超出 200–4000 安全区间时会被自动钳制。 */
  summonTaskMaxChars?: number;
}
declare const AGENCY_PERSONA_SERVICE = "agencyAgentsPersona";
/** 仅当宿主 schemastery 提供 volatile() 时，把字段标成可实时更新。插件自己的新版本不能代替宿主判断。 */
declare function liveSchemaField<T>(field: schema<T>): unknown;
declare const Config: schema<Config>;
/** 解析智能体根目录：显式配置优先，其次读取环境变量，最后使用包内资产。 */
declare function resolveCatalogRoot(root: string): string;
interface Frontmatter {
  name?: string;
  description?: string;
  descriptionEn?: string;
  emoji?: string;
  body: string;
}
/** Neutralize strict `{{...}}` template interpolation inside expert prose. */
declare function sanitize(text: string): string;
/** 去除 UTF-8 BOM，避免 `^---` 因文件头部的零宽字符失配。 */
declare function stripBom(text: string): string;
/** 剥离字段值首尾的成对引号，保留引号内部的 #、冒号等字符。 */
declare function unquote(value: string): string;
/** 将超长文本截断到指定长度并追加省略号。 */
declare function truncate(text: string, limit: number): string;
/** Parse the `key: value` frontmatter block of one agency agent file. */
declare function parseFrontmatter(raw: string): Frontmatter | undefined;
/** 读取一个受允许分区约束的 persona 正文，拒绝路径穿越和无效文档。 */
declare function readExpertPrompt(root: string, slug: string, division: string, divisions?: readonly string[], locale?: LocaleId): Promise<{
  prompt: string;
}>;
/** 按界面语言读取 persona；没有中文目录或中文译文时回退主目录正文。 */
declare function readLocalizedExpertPrompt(root: string, chineseRoot: string | undefined, slug: string, division: string, locale: LocaleId, divisions?: readonly string[]): Promise<{
  prompt: string;
}>;
interface AgencyPersonaSource {
  getPrompt(slug: string, division: string, locale: LocaleId): Promise<{
    prompt: string;
  }>;
}
/** 创建展示与召唤共用的来源；可复用 Host 已加载的名册，外部目录不混入内置翻译。 */
declare function createAgencyPersonaSource(root: string, divisions: readonly string[], catalog?: () => Promise<ReadonlyMap<string, Expert>>): AgencyPersonaSource;
/** 加载已配置分区中的专家元数据，按 slug 建立索引；persona 正文在召唤时按需读取。 */
declare function loadCatalog(root: string, divisions: readonly string[], locale?: LocaleId): Promise<Map<string, Expert>>;
/** 仅按本地化名称解析智能体；名称重名时拒绝调用，防止召唤到错误角色。 */
declare function resolveExpert<T extends {
  readonly slug: string;
  readonly name: string;
  readonly nameEn?: string;
}>(experts: readonly T[], query: unknown, locale?: LocaleId): T;
declare function apply(ctx: Context, config: Config): void;
//#endregion
export { unquote as A, readLocalizedExpertPrompt as C, stripBom as D, sanitize as E, ZH_NAME as M, toSummonItemResult as O, readExpertPrompt as S, resolveExpert as T, loadCatalog as _, DEFAULT_DIVISIONS as a, normalizeSummonTaskMaxChars as b, SUMMON_TASK_MAX_CHARS as c, SummonExpertItemResult as d, SummonExpertSpec as f, liveSchemaField as g, inject as h, Config as i, validateSummonSpecs as j, truncate as k, SUMMON_TASK_MAX_LIMIT as l, createAgencyPersonaSource as m, AGENCY_PERSONA_SERVICE as n, SUMMON_EXPERTS_CONCURRENCY as o, apply as p, AgencyPersonaSource as r, SUMMON_EXPERTS_MAX as s, AGENCY_BUILD_VERSION as t, SUMMON_TASK_MIN_LIMIT as u, mapPool as v, resolveCatalogRoot as w, parseFrontmatter as x, name as y };