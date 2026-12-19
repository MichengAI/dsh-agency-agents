import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { teamInputSchema } from './team-contract.js'

const parseModes = [
  {
    mode: 'safeParse',
    parse: (schema: z.ZodType, input: unknown) => schema.safeParse(input),
  },
  {
    mode: 'safeParseAsync',
    parse: (schema: z.ZodType, input: unknown) => schema.safeParseAsync(input),
  },
]

// A max size must bound validation work, not only the final validation result.
describe.each(parseModes)('Zod collection size boundary ($mode)', ({ parse }) => {
  it('rejects oversized arrays before running element refinements', async () => {
    let visits = 0
    const element = z.number().refine(() => {
      visits += 1
      return true
    })
    const schema = z.array(element).max(2)

    expect((await parse(schema, [1, 2])).success).toBe(true)
    expect(visits).toBe(2)
    visits = 0

    const result = await parse(schema, [1, 2, 3])

    expect(result.success).toBe(false)
    expect(result.error?.issues).toMatchObject([{ code: 'too_big', origin: 'array', maximum: 2 }])
    expect(visits).toBe(0)
  })

  it('rejects oversized sets before running element refinements', async () => {
    let visits = 0
    const element = z.number().refine(() => {
      visits += 1
      return true
    })
    const schema = z.set(element).max(2)

    expect((await parse(schema, new Set([1, 2]))).success).toBe(true)
    expect(visits).toBe(2)
    visits = 0

    const result = await parse(schema, new Set([1, 2, 3]))

    expect(result.success).toBe(false)
    expect(result.error?.issues).toMatchObject([{ code: 'too_big', origin: 'set', maximum: 2 }])
    expect(visits).toBe(0)
  })

  it('rejects oversized maps before running key or value refinements', async () => {
    let keyVisits = 0
    let valueVisits = 0
    const key = z.string().refine(() => {
      keyVisits += 1
      return true
    })
    const value = z.number().refine(() => {
      valueVisits += 1
      return true
    })
    const schema = z.map(key, value).max(2)

    expect((await parse(schema, new Map([['a', 1], ['b', 2]]))).success).toBe(true)
    expect({ keyVisits, valueVisits }).toEqual({ keyVisits: 2, valueVisits: 2 })
    keyVisits = 0
    valueVisits = 0

    const result = await parse(schema, new Map([['a', 1], ['b', 2], ['c', 3]]))

    expect(result.success).toBe(false)
    expect(result.error?.issues).toMatchObject([{ code: 'too_big', origin: 'map', maximum: 2 }])
    expect({ keyVisits, valueVisits }).toEqual({ keyVisits: 0, valueVisits: 0 })
  })
})

describe('production collection schema bounds', () => {
  const validBase = {
    name: 'Review Team',
    description: 'Valid description',
    tags: ['a'],
    goal: 'Valid goal',
    constraints: '',
    deliveryRequirements: 'Valid deliverables',
    members: [
      { expertSlug: 'one', duty: 'First', instructions: 'Check A' },
      { expertSlug: 'two', duty: 'Second', instructions: 'Check B' },
    ],
    examples: ['Example one'],
    coordinatorMode: 'template' as const,
    coordinatorTemplateId: 'general' as const,
    coordinatorTemplateVersion: 1 as const,
    coordinatorPrompt: '',
  }

  it.each([
    ['tags', Array.from({ length: 4 }, () => 123), 3],
    ['examples', Array.from({ length: 4 }, () => 123), 3],
    ['members', Array.from({ length: 9 }, () => ({})), 8],
  ])('rejects oversized %s before validating individual elements', (field, oversized, maximum) => {
    const result = teamInputSchema.safeParse({ ...validBase, [field]: oversized })
    expect(result.success).toBe(false)
    expect(result.error?.issues).toEqual([
      expect.objectContaining({ code: 'too_big', origin: 'array', maximum, path: [field] }),
    ])
  })
})