import * as React from "react"

const MOBILE_BREAKPOINT = 768

const readIsMobile = () =>
  typeof window !== "undefined" && window.innerWidth < MOBILE_BREAKPOINT

export function useIsMobile() {
  // Đọc ngay ở lần render đầu: nếu bắt đầu bằng false thì trên điện thoại giao diện
  // desktop chớp lên rồi mới đổi (và các shell bị dựng lại hai lần)
  const [isMobile, setIsMobile] = React.useState<boolean>(readIsMobile)

  React.useEffect(() => {
    const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`)
    const onChange = () => {
      setIsMobile(readIsMobile())
    }
    mql.addEventListener("change", onChange)
    setIsMobile(readIsMobile())
    return () => mql.removeEventListener("change", onChange)
  }, [])

  return isMobile
}
