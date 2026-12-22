import React from 'react'
import { ReferenceChip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { UserTextNodeProps, UserTextRule } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { BUILTIN_TEAMS, TEAM_CUSTOM_ID, type TeamSnapshot } from '../team-contract.js'
import { localizeTeam } from '../team-content-en.js'
import type { TeamLocale } from '../team-i18n.js'
import type { AgencyTeamsRemote } from './remote.js'
import { subscribeTeams, teamState } from './team-cache.js'

export const AGENCY_TEAM_USER_TEXT_ID = 'agency-team'

declare module '@deepseek-ai/dsh-client-ui-conversation/client' {
  interface UserTextDataMap {
    /** 已发送专家团标记，仅存稳定团队 ID，显示名称由渲染层按缓存与语言实时解析。 */
    'agency-team': { readonly teamId: string }
  }
}

const TEAM_TAG_PREFIX = '<agency-team id="'
const TEAM_TAG_AT = /<agency-team id="(team-(?:[a-z]+|custom-[0-9a-f-]+))" \/>/uy

/** 仅认可内置专家团 ID 与合法的自定义团队 UUID v4，避免误伤普通文本里的伪造标签。 */
export function isValidTeamTagId(id: string): boolean {
  return BUILTIN_TEAMS.some(team => team.id === id) || TEAM_CUSTOM_ID.test(id)
}

/**
 * 匹配发送给模型的 `<agency-team id="..." />` 序列化标记。
 * 原文与模型上下文保持不变，仅在消息气泡与队列预览等展示层渲染为可读胶囊。
 */
export const agencyTeamUserTextRule: UserTextRule<typeof AGENCY_TEAM_USER_TEXT_ID> = {
  id: AGENCY_TEAM_USER_TEXT_ID,
  order: 15,
  match(text, from) {
    for (let start = text.indexOf(TEAM_TAG_PREFIX, from); start >= 0; start = text.indexOf(TEAM_TAG_PREFIX, start + 1)) {
      TEAM_TAG_AT.lastIndex = start
      const matched = TEAM_TAG_AT.exec(text)
      const teamId = matched?.[1]
      if (matched === null || teamId === undefined || !isValidTeamTagId(teamId)) continue
      return {
        id: AGENCY_TEAM_USER_TEXT_ID,
        start,
        end: start + matched[0].length,
        data: { teamId },
      }
    }
    return undefined
  },
}

/**
 * 将团队 ID 解析为可读胶囊文案。
 * 快照尚未加载时允许内置团队直接本地化展示以避免闪烁；快照就绪后以快照为准，已删除自定义团回退为通用词条。
 */
export function resolveAgencyTeamChipLabel(
  teamId: string,
  snapshot: TeamSnapshot | null,
  locale: TeamLocale,
  prefix: string,
): string {
  const team = snapshot !== null
    ? snapshot.teams.find(item => item.id === teamId)
    : BUILTIN_TEAMS.find(item => item.id === teamId)
  if (team === undefined) return prefix
  return `${prefix} · ${localizeTeam(team, locale).name}`
}

export interface UserTextRegistrationOptions {
  readonly uiConversation: {
    readonly userText: {
      register(rule: UserTextRule<typeof AGENCY_TEAM_USER_TEXT_ID>): () => void
    }
  }
  readonly slots: {
    inject(slotName: 'conversation.user.text.node', callback: () => () => void): () => void
    register(
      options: { readonly name: 'conversation.user.text.node'; readonly key: typeof AGENCY_TEAM_USER_TEXT_ID; readonly priority: number },
      component: React.ComponentType<UserTextNodeProps<typeof AGENCY_TEAM_USER_TEXT_ID>>,
    ): () => void
  }
  readonly remote: AgencyTeamsRemote
  readonly getRawLocale: () => unknown
  readonly getTeamLocale: () => TeamLocale
  readonly subscribeLocale: (listener: () => void) => () => void
  readonly t: (key: 'tabs.teams') => string
}

/**
 * 注册已发送专家团引用胶囊与匹配规则。
 * 先注册节点渲染器再注册规则，避免首帧匹配到节点却回退闪出原始 XML 标签。
 */
export function registerAgencyTeamUserText(options: UserTextRegistrationOptions): () => void {
  const { uiConversation, slots, remote, getRawLocale, getTeamLocale, subscribeLocale, t } = options
  const subscribeTeamSnapshot = (listener: () => void) => subscribeTeams(remote, listener)
  const getTeamSnapshot = () => teamState(remote)
  // 订阅原始语言标识而非归一化后的 TeamLocale，确保 fr/de 等均映射为 en 的语种切换也能即时刷新前缀。
  const getRawLocaleSnapshot = () => {
    const raw = getRawLocale()
    return typeof raw === 'string' ? raw : ''
  }

  const AgencyTeamReference: React.ComponentType<UserTextNodeProps<typeof AGENCY_TEAM_USER_TEXT_ID>> = ({ node }) => {
    const snapshot = React.useSyncExternalStore(subscribeTeamSnapshot, getTeamSnapshot, getTeamSnapshot)
    React.useSyncExternalStore(subscribeLocale, getRawLocaleSnapshot, getRawLocaleSnapshot)
    const label = resolveAgencyTeamChipLabel(node.data.teamId, snapshot, getTeamLocale(), t('tabs.teams'))
    return React.createElement(ReferenceChip, {
      appearance: 'session',
      label,
      title: label,
    })
  }

  const disposeSlot = slots.inject('conversation.user.text.node', () => slots.register({
    name: 'conversation.user.text.node',
    key: AGENCY_TEAM_USER_TEXT_ID,
    priority: 100,
  }, AgencyTeamReference))

  let disposeRule: () => void
  try {
    disposeRule = uiConversation.userText.register(agencyTeamUserTextRule)
  } catch (error) {
    disposeSlot()
    throw error
  }

  let disposed = false
  return () => {
    if (disposed) return
    disposed = true
    try {
      disposeRule()
    } finally {
      disposeSlot()
    }
  }
}
