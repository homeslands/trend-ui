import { describe, it, expect } from 'vitest'
import moment from 'moment'

import { getEditMinutesLeft, summarizeOrderItems } from '../account-order'

describe('summarizeOrderItems', () => {
  it('lists the first three items and counts the rest', () => {
    const items = ['A', 'B', 'C', 'D', 'E'].map((name) => ({ name, quantity: 1 }))
    const r = summarizeOrderItems(items)
    expect(r.shown).toEqual(['A × 1', 'B × 1', 'C × 1'])
    expect(r.more).toBe(2)
  })
  it('adds the size when there is one', () => {
    expect(summarizeOrderItems([{ name: 'Cà phê sữa', size: 'M', quantity: 2 }]).shown).toEqual(['Cà phê sữa (M) × 2'])
  })
})

describe('getEditMinutesLeft', () => {
  const now = moment('2026-11-26 10:00:00', 'YYYY-MM-DD HH:mm:ss')
  it('counts down the 15 minute edit window, rounding up', () => {
    expect(getEditMinutesLeft(now.clone().subtract(6, 'minutes').toISOString(), now)).toBe(9)
    expect(getEditMinutesLeft(now.clone().subtract(6, 'minutes').subtract(30, 'seconds').toISOString(), now)).toBe(9)
  })
  it('is 0 once the window has passed', () => {
    expect(getEditMinutesLeft(now.clone().subtract(20, 'minutes').toISOString(), now)).toBe(0)
  })
})
