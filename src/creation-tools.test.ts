import { describe, expect, it } from 'vitest'
import {
  createProposalRegistry,
  renderExpertProposalMarkdown,
  renderTeamProposalMarkdown,
} from './creation-tools.js'

describe('creation-tools', () => {
  it('only reads the current session proposal, even if its replacement was deleted', () => {
    const registry = createProposalRegistry()
    const proposal = { kind: 'expert' as const, data: { name: 'Expert', description: 'Description', division: 'engineering', emoji: '🧩', prompt: 'Prompt', avatar: 0 } }
    const old = registry.save(proposal, 'session-a')
    const current = registry.save(proposal, 'session-a')
    expect(registry.get(current)?.confirmed).not.toBe(true)
    expect(registry.get(old)).toBeUndefined()
    registry.delete(current)
    expect(registry.get(old)).toBeUndefined()
  })

  it('stores and retrieves pending proposals by id', () => {
    const registry = createProposalRegistry()
    const proposal = {
      kind: 'expert' as const,
      data: {
        name: 'Rust并发安全专家',
        description: '专攻 Tokio 异步死锁与取消安全',
        division: 'engineering',
        emoji: '🦀',
        prompt: '你是一名专业的 Rust 异步并发安全专家...',
        avatar: 0,
      },
    }

    const id = registry.save(proposal)
    expect(id).toMatch(/^prop-[A-Za-z0-9_-]{22}$/)

    const retrieved = registry.get(id)
    expect(retrieved).toEqual(proposal)

    expect(registry.get('nonexistent-id')).toBeUndefined()
  })

  it('renders expert proposal markdown with preview and action link', () => {
    const md = renderExpertProposalMarkdown('prop-1234', {
      name: 'Rust并发安全专家',
      description: '专攻 Tokio 异步死锁',
      division: 'engineering',
      emoji: '🦀',
      prompt: '系统提示词正文...',
      avatar: 0,
    })

    expect(md).toContain('Rust并发安全专家')
    expect(md).toContain('🦀')
    expect(md).toContain('dsh-agency:apply-draft?id=prop-1234')
  })

  it('renders team proposal markdown with roster and action link', () => {
    const md = renderTeamProposalMarkdown(
      'prop-5678',
      {
        name: '微前端架构重构团',
        description: '负责单体微前端改造',
        tags: ['架构重构'],
        goal: '平滑拆解单体应用',
        constraints: '不破坏主干',
        deliveryRequirements: '输出重构蓝图',
        members: [
          {
            expertSlug: 'engineering-frontend-developer',
            duty: '子应用加载',
            instructions: '沙箱隔离',
          },
        ],
        examples: ['评估微前端改造'],
        coordinatorMode: 'template',
        coordinatorTemplateId: 'technical',
        coordinatorTemplateVersion: 1,
        coordinatorPrompt: '',
      },
      { 'engineering-frontend-developer': '负责前端工程落地' }
    )

    expect(md).toContain('微前端架构重构团')
    expect(md).toContain('engineering-frontend-developer')
    expect(md).toContain('负责前端工程落地')
    expect(md).toContain('dsh-agency:apply-draft?id=prop-5678')

    const mdWithI18n = renderTeamProposalMarkdown(
      'prop-5678',
      {
        name: '微前端架构重构团',
        description: '负责单体微前端改造',
        tags: ['架构重构'],
        goal: '平滑拆解单体应用',
        constraints: '不破坏主干',
        deliveryRequirements: '输出重构蓝图',
        members: [
          {
            expertSlug: 'engineering-frontend-developer',
            duty: '子应用加载',
            instructions: '沙箱隔离',
          },
        ],
        examples: ['评估微前端改造'],
        coordinatorMode: 'template',
        coordinatorTemplateId: 'technical',
        coordinatorTemplateVersion: 1,
        coordinatorPrompt: '',
      },
      { 'engineering-frontend-developer': '负责前端工程落地' },
      { 'engineering-frontend-developer': { name: '前端开发工程师', emoji: '💻' } }
    )
    expect(mdWithI18n).toContain('前端开发工程师')
    expect(mdWithI18n).toContain('💻')
  })

  it('tracks latest proposal for auto-popup sensing', () => {
    const registry = createProposalRegistry()
    const proposal = {
      kind: 'expert' as const,
      data: {
        name: '小红书运营专家',
        description: '负责全流程运营',
        division: 'marketing',
        emoji: '📕',
        prompt: '提示词正文...',
        avatar: 0,
      },
    }

    const t0 = Date.now() - 100
    expect(registry.getLatest(t0)).toBeNull()

    const id = registry.save(proposal)
    const latest = registry.getLatest(t0)
    expect(latest).not.toBeNull()
    expect(latest?.id).toBe(id)
    expect(latest?.proposal).toEqual(proposal)
    expect(latest?.timestamp).toBeGreaterThanOrEqual(t0)

    // 查询当前时间戳之后的，应为 null
    expect(registry.getLatest(latest!.timestamp + 1000)).toBeNull()
  })

  it('only returns confirmed proposals via getLatestConfirmed', () => {
    const registry = createProposalRegistry()
    const draft = {
      kind: 'expert' as const,
      data: {
        name: '待打磨专家',
        description: '仍在多轮修改中',
        division: 'marketing',
        emoji: '📕',
        prompt: '正文...',
        avatar: 0,
      },
      confirmed: false,
    }
    const t0 = Date.now() - 100
    registry.save(draft)
    expect(registry.getLatestConfirmed(t0)).toBeNull()

    const confirmedProposal = { ...draft, confirmed: true }
    const id = registry.save(confirmedProposal)
    const latest = registry.getLatestConfirmed(t0)
    expect(latest).not.toBeNull()
    expect(latest?.id).toBe(id)
    expect(latest?.proposal.confirmed).toBe(true)
  })

  it('confirms the latest draft via confirmLatest', () => {
    const registry = createProposalRegistry()
    const draft = {
      kind: 'expert' as const,
      data: {
        name: '待打磨专家',
        description: '多轮对话中',
        division: 'marketing',
        emoji: '📕',
        prompt: '提示词正文...',
        avatar: 0,
      },
      confirmed: false,
    }
    const t0 = Date.now() - 100
    registry.save(draft)
    expect(registry.getLatestConfirmed(t0)).toBeNull()

    const confirmed = registry.confirmLatest()
    expect(confirmed).not.toBeNull()
    expect(confirmed?.proposal.confirmed).toBe(true)

    const latest = registry.getLatestConfirmed(t0)
    expect(latest).not.toBeNull()
    expect(latest?.proposal.confirmed).toBe(true)
  })

  it('clears latest pointer when proposal is deleted', () => {
    const registry = createProposalRegistry()
    const id = registry.save({
      kind: 'expert',
      data: {
        name: '待删除专家',
        description: '测试删除',
        division: 'engineering',
        emoji: '🧪',
        prompt: '提示词',
        avatar: 0,
      },
    })
    expect(registry.getLatest(0)).not.toBeNull()
    registry.delete(id)
    expect(registry.getLatest(0)).toBeNull()
  })

  describe('proposal session isolation', () => {
    const draft = () => ({
      kind: 'expert' as const,
      data: {
        name: 'Session isolation expert',
        description: 'Registry ownership fixture',
        division: 'engineering',
        emoji: '🧪',
        prompt: 'Review scoped registry operations.',
        avatar: 0,
      },
      confirmed: false,
    })
    const mismatchedSessions = [
      { owner: 'session-A', caller: undefined, label: 'a scoped draft from a sessionless caller' },
      { owner: undefined, caller: 'session-A', label: 'a legacy draft from a scoped caller' },
    ]

    it.each(mismatchedSessions)('hides $label from getLatest', ({ owner, caller }) => {
      const registry = createProposalRegistry()
      registry.save(draft(), owner)

      expect(registry.getLatest(0, caller)).toBeNull()
    })

    it.each(mismatchedSessions)('hides $label from getLatestConfirmed', ({ owner, caller }) => {
      const registry = createProposalRegistry()
      registry.save({ ...draft(), confirmed: true }, owner)

      expect(registry.getLatestConfirmed(0, caller)).toBeNull()
    })

    it.each(mismatchedSessions)('does not confirm $label', ({ owner, caller }) => {
      const registry = createProposalRegistry()
      const id = registry.save(draft(), owner)

      expect(registry.confirmLatest(caller)).toBeNull()
      expect(registry.get(id)?.confirmed).toBe(false)
      expect(registry.getLatestConfirmed(0, owner)).toBeNull()
    })

    it('confirms each named session without changing the other session', () => {
      const registry = createProposalRegistry()
      const idA = registry.save(draft(), 'session-A')
      const idB = registry.save(draft(), 'session-B')

      expect(registry.getLatest(0, 'session-A')?.id).toBe(idA)
      expect(registry.getLatest(0, 'session-B')?.id).toBe(idB)
      expect(registry.confirmLatest('session-B')?.id).toBe(idB)
      expect(registry.get(idA)?.confirmed).toBe(false)
      expect(registry.getLatestConfirmed(0, 'session-A')).toBeNull()
      expect(registry.getLatestConfirmed(0, 'session-B')?.id).toBe(idB)
      expect(registry.confirmLatest('session-A')?.id).toBe(idA)
      expect(registry.getLatestConfirmed(0, 'session-A')?.id).toBe(idA)
      expect(registry.getLatestConfirmed(0, 'session-B')?.id).toBe(idB)
    })

    it('keeps sessionless legacy lookup and confirmation within legacy drafts', () => {
      const registry = createProposalRegistry()
      const legacyId = registry.save(draft())
      const scopedId = registry.save(draft(), 'session-A')

      expect(registry.getLatest(0)?.id).toBe(legacyId)
      expect(registry.confirmLatest()?.id).toBe(legacyId)
      expect(registry.getLatestConfirmed(0)?.id).toBe(legacyId)
      expect(registry.get(scopedId)?.confirmed).toBe(false)
      expect(registry.getLatestConfirmed(0, 'session-A')).toBeNull()
    })
  })

  it('filters proposals and confirmations by sessionId for cross-window isolation', () => {
    const registry = createProposalRegistry()
    const draftA = {
      kind: 'expert' as const,
      data: {
        name: '会话A专家',
        description: '属于会话A',
        division: 'engineering' as const,
        emoji: '🅰️',
        prompt: '会话A提示词...',
        avatar: 0,
      },
    }
    const draftB = {
      kind: 'expert' as const,
      data: {
        name: '会话B专家',
        description: '属于会话B',
        division: 'marketing' as const,
        emoji: '🅱️',
        prompt: '会话B提示词...',
        avatar: 0,
      },
    }

    registry.save(draftA, 'session-A')
    registry.save(draftB, 'session-B')

    expect(registry.getLatest(0, 'session-A')?.proposal.data.name).toBe('会话A专家')
    expect(registry.getLatest(0, 'session-B')?.proposal.data.name).toBe('会话B专家')

    registry.confirmLatest('session-A')
    expect(registry.getLatestConfirmed(0, 'session-A')?.proposal.data.name).toBe('会话A专家')
    expect(registry.getLatestConfirmed(0, 'session-B')).toBeNull()
  })
})
