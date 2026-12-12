import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { de, en, es, fr, ja, pt, ru, zh, resolveSummaryTotalKey, translateDivision, type AgencyKey } from './client/locales.js'
import { EN_DIVISION } from './names.js'

describe('多语言 i18n 完整性门禁', () => {
  const languages = { zh, en, ja, es, fr, de, ru, pt } as const
  const langKeys = Object.keys(languages) as Array<keyof typeof languages>
  const baselineKeys = Object.keys(zh).sort()

  it('官方全部 8 门语言完整导出且键集严格一致', () => {
    expect(baselineKeys.length).toBe(147)
    for (const lang of langKeys) {
      const currentDict = languages[lang]
      const currentKeys = Object.keys(currentDict).sort()
      expect(currentKeys).toEqual(baselineKeys)
    }
  })

  it('关键占位符在 8 门语言中均完整保留且未破坏', () => {
    const placeholderKeys = [
      'settings.promptTitle',
      'settings.empty',
      'settings.bulk.enableFiltered',
      'settings.bulk.disableFiltered',
      'settings.bulk.enableAll',
      'settings.bulk.enableConfirm',
      'settings.bulk.disableConfirm',
      'recommend.expertReason',
      'recommend.teamReason',
    ]

    for (const key of placeholderKeys) {
      const zhVal = zh[key as keyof typeof zh]
      const placeholders = (zhVal.match(/\{(\w+)\}/gu) ?? []).sort()
      expect(placeholders.length).toBeGreaterThan(0)

      for (const lang of langKeys) {
        const val = languages[lang][key as keyof typeof zh]
        const langPlaceholders = (val.match(/\{(\w+)\}/gu) ?? []).sort()
        expect(langPlaceholders, `语言 ${lang} 的 ${key} 占位符不匹配`).toEqual(placeholders)
      }
    }
  })

  it('元数据 JSON 文件 8 门语言全量对齐', () => {
    for (const lang of langKeys) {
      const rootPath = `locale/${lang}.json`
      expect(existsSync(rootPath), `${rootPath} 应该存在`).toBe(true)
      const rootJson = JSON.parse(readFileSync(rootPath, 'utf8'))
      expect(rootJson.meta.title).toBeTruthy()
      expect(rootJson.meta.description).toBeTruthy()
      expect(rootJson.meta.detail).toBe(`README.${lang === 'zh' ? 'zh-CN' : lang}.md`)

      const remotePath = `locale/remote/${lang}.json`
      expect(existsSync(remotePath), `${remotePath} 应该存在`).toBe(true)
      const remoteJson = JSON.parse(readFileSync(remotePath, 'utf8'))
      expect(remoteJson.meta.title).toBeTruthy()
      expect(remoteJson.meta.description).toBeTruthy()
    }
  })

  it('全部 8 门语言 README 均存在且包含统一导航条', () => {
    const navText = '[简体中文](README.zh-CN.md) · [English](README.en.md) · [日本語](README.ja.md) · [Español](README.es.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · [Русский](README.ru.md) · [Português](README.pt.md)'

    const readmeFiles = [
      'README.md',
      'README.zh-CN.md',
      'README.en.md',
      'README.ja.md',
      'README.es.md',
      'README.fr.md',
      'README.de.md',
      'README.ru.md',
      'README.pt.md',
    ]

    for (const file of readmeFiles) {
      expect(existsSync(file), `${file} 应该存在`).toBe(true)
      const content = readFileSync(file, 'utf8')
      expect(content).toContain(navText)
    }
  })

  it('resolveSummaryTotalKey 精确支持俄语复数语法与多语言 Intl.PluralRules 规则', () => {
    // 俄语 (ru):
    // 1, 21, 331 -> 'one' (эксперт)
    // 2, 3, 4, 22, 332 -> 'few' (эксперта)
    // 0, 5, 20, 25, 335 -> 'other' (экспертов)
    expect(resolveSummaryTotalKey(1, 'ru')).toBe('summary.total.one')
    expect(resolveSummaryTotalKey(21, 'ru')).toBe('summary.total.one')
    expect(resolveSummaryTotalKey(331, 'ru')).toBe('summary.total.one')

    expect(resolveSummaryTotalKey(2, 'ru')).toBe('summary.total.few')
    expect(resolveSummaryTotalKey(3, 'ru')).toBe('summary.total.few')
    expect(resolveSummaryTotalKey(4, 'ru')).toBe('summary.total.few')
    expect(resolveSummaryTotalKey(22, 'ru')).toBe('summary.total.few')
    expect(resolveSummaryTotalKey(332, 'ru')).toBe('summary.total.few')

    expect(resolveSummaryTotalKey(0, 'ru')).toBe('summary.total.other')
    expect(resolveSummaryTotalKey(5, 'ru')).toBe('summary.total.other')
    expect(resolveSummaryTotalKey(20, 'ru')).toBe('summary.total.other')
    expect(resolveSummaryTotalKey(335, 'ru')).toBe('summary.total.other')

    // 英语 (en): 1 为 one，其它全为 other
    expect(resolveSummaryTotalKey(1, 'en')).toBe('summary.total.one')
    expect(resolveSummaryTotalKey(2, 'en')).toBe('summary.total.other')
    expect(resolveSummaryTotalKey(331, 'en')).toBe('summary.total.other')

    // 中文 (zh): 无复数形态，走 other
    expect(resolveSummaryTotalKey(1, 'zh')).toBe('summary.total.other')
    expect(resolveSummaryTotalKey(331, 'zh')).toBe('summary.total.other')
  })

  it('translateDivision 使用 8 语词典翻译标准分类，并在缺词典或未知分类时安全回退', () => {
    const tRu = (key: AgencyKey): string => ru[key]
    const tJa = (key: AgencyKey): string => ja[key]
    const tCustom = (key: AgencyKey): string => (key === ('division.future-domain' as AgencyKey) ? 'Future Domain' : String(key))
    expect(translateDivision('engineering', tRu, EN_DIVISION)).toBe('Инженерия и разработка')
    expect(translateDivision('engineering', tJa, EN_DIVISION)).toBe('エンジニアリング')
    expect(translateDivision('future-domain', tCustom, EN_DIVISION)).toBe('Future Domain')
    expect(translateDivision('custom', tRu, EN_DIVISION)).toBe('custom')
    expect(translateDivision('constructor', undefined, EN_DIVISION)).toBe('constructor')
    expect(translateDivision('engineering', (key) => key, EN_DIVISION)).toBe('Engineering')
  })

  it('西语 paid-media 与葡语新增团队词条用词一致且无误译', () => {
    expect(es['division.paid-media']).toBe('Publicidad de pago')
    expect(pt['recommend.teamTag']).toBe('Equipe')
    expect(pt['recommend.teamReason']).toBe('Objetivo da equipe: {keywords}')
    expect(pt['recommend.triggerTitle']).toBe('Ver sugestões de especialistas e equipes')
    expect(pt['tabs.teams']).toBe('Equipes de especialistas')
  })
})
