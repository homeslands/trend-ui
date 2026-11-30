import { describe, it, expect } from 'vitest'
import moment from 'moment'

import { getPeriodRange, groupByMonth } from '../account-period'

const now = moment('2026-11-26 10:00', 'YYYY-MM-DD HH:mm')

describe('getPeriodRange', () => {
  it('30 days includes today', () => {
    expect(getPeriodRange('30d', now)).toEqual({ fromDate: '2026-10-28', toDate: '2026-11-26' })
  })
  it('3 months is the last 90 days', () => {
    expect(getPeriodRange('90d', now)).toEqual({ fromDate: '2026-08-29', toDate: '2026-11-26' })
  })
  it('this year starts on 1 January', () => {
    expect(getPeriodRange('year', now)).toEqual({ fromDate: '2026-01-01', toDate: '2026-11-26' })
  })
})

describe('groupByMonth', () => {
  it('groups by month keeping the order', () => {
    const items = [
      { at: '2026-11-25T10:00:00' },
      { at: '2026-11-02T10:00:00' },
      { at: '2026-10-30T10:00:00' },
    ]
    const groups = groupByMonth(items, (i) => i.at)
    expect(groups.map((g) => [g.key, g.items.length])).toEqual([
      ['2026-11', 2],
      ['2026-10', 1],
    ])
    expect(groups[0].month).toBe('11/2026')
  })
})
