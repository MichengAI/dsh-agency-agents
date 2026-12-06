import { describe, expect, it } from 'vitest'
import { z } from 'zod'

// Bounded regression for GHSA-mrhx-c7xc-m3w5: exercise 64 entries, never an OOM payload.
describe('dependency size bounds precede element validation', () => {
  it('rejects an oversized array before visiting its elements', () => {
    let visited = 0
    const element = z.string().refine(() => { visited += 1; return true })
    const result = z.array(element).max(2).safeParse(Array.from({ length: 64 }, (_, i) => String(i)))
    expect(result.success).toBe(false)
    expect(visited).toBe(0)
    expect(result.error?.issues.map(issue => issue.code)).toEqual(['too_big'])
  })

  it('rejects an oversized set before visiting its entries', () => {
    let visited = 0
    const element = z.string().refine(() => { visited += 1; return true })
    const result = z.set(element).max(2).safeParse(new Set(Array.from({ length: 64 }, (_, i) => String(i))))
    expect(result.success).toBe(false)
    expect(visited).toBe(0)
    expect(result.error?.issues.map(issue => issue.code)).toEqual(['too_big'])
  })

  it('rejects an oversized map before validating keys or values', () => {
    let visited = 0
    const element = z.string().refine(() => { visited += 1; return true })
    const input = new Map(Array.from({ length: 64 }, (_, i) => [String(i), 'value']))
    const result = z.map(element, element).max(2).safeParse(input)
    expect(result.success).toBe(false)
    expect(visited).toBe(0)
    expect(result.error?.issues.map(issue => issue.code)).toEqual(['too_big'])
  })
})
