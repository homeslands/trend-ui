import { useEffect, useState } from 'react'

/** Bố cục desktop của khu Tài khoản (menu dọc bên trái) — mốc `lg` */
export const DESKTOP_ACCOUNT_QUERY = '(min-width: 1024px)'

const matches = (query: string): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(query).matches
    : false

/** `true` khi media query khớp; giá trị đầu đọc đồng bộ (không chớp bố cục sai ở lần render đầu) */
export function useMediaQuery(query: string): boolean {
  const [value, setValue] = useState(() => matches(query))

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mql = window.matchMedia(query)
    const onChange = (e: { matches: boolean }) => setValue(e.matches)
    setValue(mql.matches)
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }, [query])

  return value
}
