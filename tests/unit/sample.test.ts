import { describe, expect, it } from 'vitest'
import { members } from '@/lib/sample'

// Keeps the invented data believable: totals, ranks, and strips must agree with each other.
describe('sample board data', () => {
  it.each(members)('$name has a strip and total that match', m => {
    expect(m.days.filter(d => d === 'done')).toHaveLength(m.done)
    expect(m.days.filter(d => ['done', 'planned', 'missed'].includes(d))).toHaveLength(m.planned)
    if (m.score) {
      const { consistency, effort, accountability, total } = m.score
      expect(consistency).toBeCloseTo((50 * m.done) / m.planned, 1)
      expect(total).toBe(Math.round(consistency + effort + accountability))
    }
  })

  it('gives tied totals the same rank', () => {
    const scored = members.filter(m => m.score)
    for (const m of scored) {
      expect(m.rank).toBe(1 + scored.filter(o => o.score!.total > m.score!.total).length)
    }
  })
})
