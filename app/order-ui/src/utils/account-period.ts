import moment from 'moment'

export type AccountPeriod = '30d' | '90d' | 'year' | 'custom'

export interface PeriodRange {
  /** YYYY-MM-DD */
  fromDate: string
  /** YYYY-MM-DD */
  toDate: string
}

const DAY = 'YYYY-MM-DD'

/** Khoảng ngày của các chip thời gian (gồm cả hôm nay) */
export const getPeriodRange = (
  period: Exclude<AccountPeriod, 'custom'>,
  now: moment.Moment = moment(),
): PeriodRange => {
  const to = now.clone()
  const from =
    period === 'year'
      ? now.clone().startOf('year')
      : now.clone().subtract(period === '30d' ? 29 : 89, 'days')
  return { fromDate: from.format(DAY), toDate: to.format(DAY) }
}

/** Nhận ra chip ứng với khoảng ngày đang lọc (khác → 'custom') */
export const detectPeriod = (
  range: Partial<PeriodRange>,
  now: moment.Moment = moment(),
): AccountPeriod => {
  for (const p of ['30d', '90d', 'year'] as const) {
    const r = getPeriodRange(p, now)
    if (r.fromDate === range.fromDate?.slice(0, 10) && r.toDate === range.toDate?.slice(0, 10)) return p
  }
  return 'custom'
}

export interface MonthGroup<T> {
  /** YYYY-MM */
  key: string
  /** MM/YYYY — để ghép vào nhãn "Tháng {{month}}" */
  month: string
  items: T[]
}

/** Gom danh sách (đã sắp theo thời gian) theo tháng, giữ thứ tự */
export const groupByMonth = <T>(items: T[], getDate: (item: T) => string): MonthGroup<T>[] => {
  const groups: MonthGroup<T>[] = []
  for (const item of items) {
    const m = moment(getDate(item))
    const key = m.format('YYYY-MM')
    const last = groups[groups.length - 1]
    if (last?.key === key) last.items.push(item)
    else groups.push({ key, month: m.format('MM/YYYY'), items: [item] })
  }
  return groups
}
