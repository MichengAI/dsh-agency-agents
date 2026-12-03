import React from 'react'
import { teamText } from '../../src/team-i18n'
import { AgentsButton, AgencySettingsPanel, CSS } from '../../src/client/index'
import { CUSTOM_EDITOR_CSS } from '../../src/client/custom-editor'
import { confirmTeamAction } from '../../src/client/team-confirmation'
import { zh, en, pt, es } from '../../src/client/locales'
import { normalizeAgencyLocale, personaLocale } from '../../src/agency-locale'
import { TeamsPanel, type TeamRemote } from '../../src/client/team-ui'
import { BUILTIN_TEAMS, type TeamSnapshot } from '../../src/team-contract'
import { ROSTER } from '../../src/client/roster'
import { ZH_NAME, ZH_DIVISION } from '../../src/names'
import {
  IconSettings,
  IconDatabase,
  IconPuzzle,
  IconUsers,
  IconClock,
  IconHierarchy,
} from '@tabler/icons-react'
const experts = ROSTER.map((e) => ({
  ...e,
  name: ZH_NAME[e.slug] ?? e.nameEn,
  divisionZh: ZH_DIVISION[e.division] ?? e.division,
  custom: false,
}))
const params = new URLSearchParams(location.search)
const getTeamLocale = () => normalizeAgencyLocale(params.get('lang') ?? 'zh')
const activeLocale = () => personaLocale(getTeamLocale())
const catalogs = { zh, en, pt, es }
const translate = ((key: string, values?: Record<string, unknown>) => ((catalogs[getTeamLocale()] as Record<string, string>)[key] ?? key).replace(/\{(\w+)\}/gu, (match, name: string) => values?.[name] === undefined ? match : String(values[name]))) as React.ComponentProps<typeof AgencySettingsPanel>['t']
// Supply the locale input without bypassing the production TeamLocale providers.
const teamLocaleProps = { getTeamLocale }
let deleteFailure = params.has('deleteFailure')
let snapshot: TeamSnapshot = {
  ...(params.has('teamDisabled') ? { engine: { state: 'disabled' as const, mode: 'subagent' as const, reason: teamText(activeLocale(), 'Agent Team 服务或当前会话工具尚未就绪。'), recommendation: teamText(activeLocale(), '建议在插件页开启 Agent Team 的 Host 与 Web 层，并重新加载会话；未开启也可继续使用普通专家团。') } } : {}),
  teams: structuredClone([...BUILTIN_TEAMS]),
  enabledTeams: params.has('visual')
    ? BUILTIN_TEAMS.slice(0, 2).map((t) => t.id)
    : [],
  enabledExperts: params.has('visual')
    ? [
        ...new Set(
          BUILTIN_TEAMS.slice(0, 2).flatMap((t) =>
            t.members.map((m) => m.expertSlug),
          ),
        ),
      ]
    : [],
  revision: 0,
}
const sharedSettings = params.has('sharedSettings')
const customSlug = 'custom-00000000-0000-4000-8000-000000000012'
let customExpert = {
  slug: customSlug,
  name: '租赁业务顾问',
  description: '处理租赁咨询',
  division: 'specialized',
  emoji: '🧩',
  avatar: 0,
  prompt: '按租赁业务规则回答。',
}
if (sharedSettings) snapshot = { ...snapshot, enabledExperts: [...snapshot.enabledExperts, customSlug] }
const catalogExperts = () => sharedSettings ? [...experts, {
  slug: customExpert.slug, name: customExpert.name, nameEn: customExpert.name,
  description: customExpert.description, descriptionEn: '', emoji: customExpert.emoji,
  division: customExpert.division, divisionZh: ZH_DIVISION[customExpert.division] ?? customExpert.division,
  custom: true, avatar: customExpert.avatar,
}] : experts
const unsupported = async (): Promise<never> => {
  throw new Error('此夹具不操作个人专家')
}
const rejectStale = async (): Promise<never> => {
  throw new Error('专家配置已被其他窗口修改，请刷新后重试。')
}
const check = (revision: number) => {
  if (revision !== snapshot.revision) throw new Error('配置已更新，请刷新。')
}
const remote: TeamRemote = {
  getTeams: async () => ({ ok: true, value: structuredClone(snapshot) }),
  getCatalog: async () => ({
    ok: true,
    value: {
      experts: catalogExperts(),
      enabled: [...snapshot.enabledExperts],
      revision: snapshot.revision,
    },
  }),
  getCustomExpert: sharedSettings ? async () => ({ ok: true, value: { ...customExpert } }) : unsupported,
  saveCustomExpert: sharedSettings ? async (input, enabled, revision) => {
    if (revision !== snapshot.revision) return rejectStale()
    customExpert = { ...customExpert, ...input, slug: customSlug }
    snapshot = {
      ...snapshot,
      enabledExperts: [...snapshot.enabledExperts.filter((item) => item !== customSlug), ...(enabled ? [customSlug] : [])],
      revision: revision + 1,
    }
    return { ok: true, value: { experts: catalogExperts(), enabled: [...snapshot.enabledExperts], revision: snapshot.revision } }
  } : unsupported,
  deleteCustomExpert: unsupported,
  getPendingProposal: unsupported,
  getLatestProposal: unsupported,
  saveTeam: async (input, enabled, revision) => {
    check(revision)
    const team = {
      ...structuredClone(input),
      id: input.id ?? `team-custom-${crypto.randomUUID()}`,
      builtin: false,
    }
    snapshot = {
      ...snapshot,
      teams: [...snapshot.teams.filter((t) => t.id !== team.id), team],
      enabledTeams: [
        ...snapshot.enabledTeams.filter((id) => id !== team.id),
        ...(enabled ? [team.id] : []),
      ],
      enabledExperts: enabled
        ? [
            ...new Set([
              ...snapshot.enabledExperts,
              ...team.members.map((m) => m.expertSlug),
            ]),
          ]
        : snapshot.enabledExperts,
      revision: revision + 1,
    }
    return { ok: true, value: structuredClone(snapshot) }
  },
  setTeamEnabled: async (id, enabled, revision) => {
    check(revision)
    const team = snapshot.teams.find((t) => t.id === id)!
    snapshot = {
      ...snapshot,
      enabledTeams: [
        ...snapshot.enabledTeams.filter((t) => t !== id),
        ...(enabled ? [id] : []),
      ],
      enabledExperts: enabled
        ? [
            ...new Set([
              ...snapshot.enabledExperts,
              ...team.members.map((m) => m.expertSlug),
            ]),
          ]
        : snapshot.enabledExperts,
      revision: revision + 1,
    }
    return { ok: true, value: structuredClone(snapshot) }
  },
  deleteTeam: async (id, revision) => {
    if (deleteFailure) { deleteFailure = false; throw new Error('删除失败，请重试。') }
    check(revision)
    snapshot = {
      ...snapshot,
      teams: snapshot.teams.filter((t) => t.id !== id),
      enabledTeams: snapshot.enabledTeams.filter((t) => t !== id),
      revision: revision + 1,
    }
    return { ok: true, value: structuredClone(snapshot) }
  },
}
Object.assign(window, { teamFixtureState: () => structuredClone(snapshot) })
Object.assign(window, { teamFixtureConflict: () => {
  snapshot = { ...snapshot, revision: snapshot.revision + 1, teams: snapshot.teams.map(team => team.builtin ? team : { ...team, description: '其他窗口更新的简介' }) }
} })
export function TeamsFixture() {
  const [, refreshLocale] = React.useState(0)
  React.useEffect(() => {
    Object.assign(window, {
      teamFixtureLocale: (locale: string) => { params.set('lang', locale); refreshLocale(value => value + 1) },
      teamFixtureConfirm: () => confirmTeamAction(teamText(activeLocale(), '草稿已有正文，是否保留正文并追加所选示例？取消则仅选择团队。'), activeLocale()),
    })
  }, [])
  const [draft, setDraft] = React.useState('')
  const [selected, setSelected] = React.useState('')

  if (params.get('theme') === 'light') document.body.removeAttribute('data-ds-dark-theme')
  else if (params.has('settings') || params.get('theme') === 'dark') document.body.setAttribute('data-ds-dark-theme', '')
  if (params.has('settings')) return <>
    <style>{CSS + CUSTOM_EDITOR_CSS + `body{margin:0;background:#101010;font:14px 'Segoe UI','Microsoft YaHei',sans-serif;--dsw-alias-label-primary:#eee;--dsw-alias-label-secondary:#c2c4c7;--dsw-alias-label-tertiary:#999;--dsw-alias-border-l2:#444;--dsw-alias-border-l3:#555;--dsw-alias-bg-layer-2:#2b2b2d;--dsw-alias-bg-layer-3:#38383b;--dsw-alias-button-primary-fill:#6688fa;--dsw-alias-label-primary-foreground:#111;--dsw-alias-state-success-primary:#25cf69;--dsw-alias-interactive-bg-hover:#424248;--dsw-alias-state-error-primary:#ef4444;--dsw-alias-state-error-secondary:#dc2626;--dsw-alias-state-error-tertiary:rgba(239,68,68,0.15)}.dsh-button-primary{background:var(--dsw-alias-button-primary-fill,#6688fa)!important;color:var(--dsw-alias-label-primary-foreground,#fff)!important}.settings-window{box-sizing:border-box;margin:56px auto;width:min(800px,calc(100vw - 32px));height:800px;background:#2b2b2d;border-radius:32px;padding:24px;overflow:auto;color:#eee}.settings-layout{display:grid;grid-template-columns:164px minmax(0,1fr);gap:36px;margin-top:24px}.settings-sidebar{padding-top:16px}.settings-sidebar button{display:block;width:100%;text-align:left;margin:12px 0;padding:12px;border:0;font:inherit;color:inherit;background:transparent;border-radius:10px;cursor:pointer}.settings-sidebar button[aria-current=page]{background:#44464b}@media(max-width:600px){.settings-layout{grid-template-columns:1fr;gap:0}.settings-sidebar{display:none}.settings-window{padding:16px;margin:16px auto}}`}</style>
    <style>{'body{--dsw-alias-border-l4:#555;--dsw-alias-label-dimmed:#999;--dsw-alias-brand-primary:#6688fa;--dsw-alias-button-primary-hover:#5577e9;--dsw-alias-bg-layer-1:#202022;--dsw-specific-menu:#363638;--dsw-alias-bg-mask-1:#0008;--dsw-mask-blur:blur(2px);--dsw-elevation-prominent:0 6px 20px #0003;--dsw-alias-state-error-primary:#ef4444;--dsw-alias-state-error-secondary:#dc2626;--dsw-alias-state-error-tertiary:rgba(239,68,68,0.15)}' + (params.get('theme') === 'light' ? 'body{--dsw-alias-border-l4:#bbb;--dsw-alias-label-dimmed:#777;--dsw-alias-label-primary:#202020;--dsw-alias-label-secondary:#555;--dsw-alias-label-tertiary:#777;--dsw-alias-label-primary-foreground:#fff;--dsw-alias-bg-layer-1:#f5f5f5;--dsw-alias-bg-layer-2:#fff;--dsw-alias-bg-layer-3:#eee;--dsw-specific-menu:#fff;--dsw-alias-border-l2:#ddd;--dsw-alias-border-l3:#bbb;--dsw-alias-interactive-bg-hover:#e8e8e8;--dsw-alias-bg-mask-1:#0004;--dsw-alias-state-error-primary:#ef4444;--dsw-alias-state-error-secondary:#dc2626;--dsw-alias-state-error-tertiary:rgba(239,68,68,0.15)}.settings-window{background:#fff;color:#202020}' : '')}</style>
    <div className="settings-window">设置<div className="settings-layout"><aside className="settings-sidebar">通用设置<button aria-current="page">专家</button>技能</aside><main>
      <AgencySettingsPanel remote={{ ...remote, getEnabled: async () => ({ ok: true, value: { enabled: snapshot.enabledExperts, revision: snapshot.revision } }), setEnabled: sharedSettings ? async (enabled, revision) => {
        if (revision !== snapshot.revision) return rejectStale()
        snapshot = { ...snapshot, enabledExperts: [...enabled], revision: revision + 1 }
        return { ok: true, value: { enabled: [...snapshot.enabledExperts], revision: snapshot.revision } }
      } : unsupported, getPrompt: sharedSettings ? async () => ({ ok: true, value: { prompt: customExpert.prompt } }) : unsupported }} getActive={activeLocale} {...teamLocaleProps} t={translate} prepareTeamSelection={() => () => true} />
    </main></div></div>
  </>
  if (params.has('menu')) {
    const mobileShell = params.get('shell') === 'mobile'
    const composer = (
      <div style={mobileShell
        ? { padding: 12, background: '#fff', border: '1px solid #ddd', borderRadius: 12 }
        : { position: 'fixed', bottom: 20, left: 20, right: 20 }}>
        <textarea
          aria-label="任务草稿"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <p aria-label="已选专家团">{selected}</p>
        <AgentsButton
          remote={{
            ...remote,
            getEnabled: async () => ({
              ok: true,
              value: {
                enabled: snapshot.enabledExperts,
                revision: snapshot.revision,
              },
            }),
            setEnabled: unsupported,
            getPrompt: unsupported,
          }}
          getActive={activeLocale} {...teamLocaleProps}
          t={translate}
          prepareTeamSelection={() => (team, example) => {
            setSelected(team.name)
            if (example) setDraft(example)
            return true
          }}
        />
      </div>
    )
    return (
      <>
        <style>{CSS + (mobileShell
          ? `html,body,#root{height:100%;margin:0;overflow:hidden}.fixture-frame{box-sizing:border-box;height:var(--dsha-mobile-visible-vh,100%);display:flex;flex-direction:column;justify-content:flex-end;padding:12px 16px}`
          : '')}</style>
        {mobileShell ? <div className="fixture-frame" data-mobile-nav="frame">{composer}</div> : composer}
      </>
    )
  }
  return (
    <>
      <style>
        {CSS + CUSTOM_EDITOR_CSS +
          `body{margin:0;background:#202222;color:#f2f2f2;font-family:'Segoe UI','Microsoft YaHei',sans-serif}.team-fixture{display:grid;grid-template-columns:260px minmax(0,1fr);min-height:100vh}.fixture-sidebar{background:#292c2b;padding:28px 20px;display:flex;flex-direction:column;gap:12px}.fixture-sidebar h2{font-size:24px;margin:0 12px 16px}.fixture-sidebar div{display:flex;align-items:center;gap:16px;padding:16px 12px;font-size:20px;border-radius:10px}.fixture-sidebar div.active{background:#414645}.fixture-sidebar svg{width:26px;height:26px}.fixture-sidebar footer{margin-top:auto;padding:24px 12px;color:#aeb5b1;border-top:1px solid #444}.fixture-main{padding:26px 30px}.fixture-title{font-size:32px;margin:0 0 16px}.fixture-tabs{display:flex;gap:36px;border-bottom:1px solid #444;margin-bottom:20px}.fixture-tabs span{padding:12px 8px;font-size:20px}.fixture-tabs span:last-child{border-bottom:3px solid #b9e6cf}.fixture-draft{margin-top:24px;width:90%;background:#242827;color:white;border:1px solid #555;padding:14px}.team-fixture:has(.agt-dialog[open]) .fixture-draft{visibility:hidden}@media(max-width:800px){.team-fixture{grid-template-columns:1fr}.fixture-sidebar{display:none}.fixture-main{padding:16px}}`}
      </style>
      <div className="team-fixture">
        <aside className="fixture-sidebar">
          <h2>设置</h2>
          <div>
            <IconSettings />
            通用设置
          </div>
          <div>
            <IconDatabase />
            模型
          </div>
          <div>
            <IconPuzzle />
            插件
          </div>
          <div className="active">
            <IconUsers />
            专家
          </div>
          <div>
            <IconHierarchy />
            Agent 预设
          </div>
          <div>
            <IconClock />
            定时任务
          </div>
          <footer>Agency Agents</footer>
        </aside>
        <main className="fixture-main">
          <h1 className="fixture-title">专家库</h1>
          <nav className="fixture-tabs">
            <span>专家</span>
            <span>专家团</span>
          </nav>
          <TeamsPanel
            remote={remote}

            onSelect={(_team, example) => {
              setDraft(example ?? '请评估我提供的方案。')
              return true
            }}
          />
          {!params.has('visual') && (
            <textarea
              className="fixture-draft"
              aria-label="任务草稿"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
          )}
        </main>
      </div>
    </>
  )
}
