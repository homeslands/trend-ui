import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'

const { useGetAuthorityGroup, userStoreState } = vi.hoisted(() => ({
  useGetAuthorityGroup: vi.fn(),
  userStoreState: { userInfo: undefined as unknown },
}))

vi.mock('@/hooks/use-auth', () => ({ useGetAuthorityGroup }))
vi.mock('@/stores', () => ({ useUserStore: () => userStoreState }))

import { useHasAuthority, useHasAuthorityState } from '@/hooks/use-has-authority'
import { TODAY_MENU_AUTHORITY } from '@/constants/sidebar-permission'

const group = (codes: string[]) => ({
  data: { result: [{ authorities: codes.map((code) => ({ code })) }] },
})
const user = (codes: string[]) => ({
  role: { permissions: codes.map((code) => ({ authority: { code } })) },
})

describe('useHasAuthority', () => {
  beforeEach(() => {
    useGetAuthorityGroup.mockReset()
    userStoreState.userInfo = undefined
  })

  it('true khi có trong nhóm và trong quyền user', () => {
    useGetAuthorityGroup.mockReturnValue(group(['VIEW_TODAY_MENU']))
    userStoreState.userInfo = user(['VIEW_TODAY_MENU'])
    expect(renderHook(() => useHasAuthority('VIEW_TODAY_MENU')).result.current).toBe(true)
  })

  it('false khi thiếu trong nhóm', () => {
    useGetAuthorityGroup.mockReturnValue(group(['OTHER']))
    userStoreState.userInfo = user(['VIEW_TODAY_MENU'])
    expect(renderHook(() => useHasAuthority('VIEW_TODAY_MENU')).result.current).toBe(false)
  })

  it('false khi user không có quyền', () => {
    useGetAuthorityGroup.mockReturnValue(group(['VIEW_TODAY_MENU']))
    userStoreState.userInfo = user([])
    expect(renderHook(() => useHasAuthority('VIEW_TODAY_MENU')).result.current).toBe(false)
  })

  it('false khi dữ liệu chưa tải', () => {
    useGetAuthorityGroup.mockReturnValue({ data: undefined })
    userStoreState.userInfo = undefined
    expect(renderHook(() => useHasAuthority('VIEW_TODAY_MENU')).result.current).toBe(false)
  })

  it('useHasAuthorityState báo isLoading khi nhóm quyền đang tải', () => {
    useGetAuthorityGroup.mockReturnValue({ data: undefined, isLoading: true })
    userStoreState.userInfo = user(['VIEW_TODAY_MENU'])
    expect(
      renderHook(() => useHasAuthorityState('VIEW_TODAY_MENU')).result.current,
    ).toEqual({ hasAuthority: false, isLoading: true })
  })

  it('useHasAuthorityState trả quyền khi đã tải xong', () => {
    useGetAuthorityGroup.mockReturnValue({
      ...group(['VIEW_TODAY_MENU']),
      isLoading: false,
    })
    userStoreState.userInfo = user(['VIEW_TODAY_MENU'])
    expect(
      renderHook(() => useHasAuthorityState('VIEW_TODAY_MENU')).result.current,
    ).toEqual({ hasAuthority: true, isLoading: false })
  })

  it('TODAY_MENU_AUTHORITY nằm trong constants', () => {
    expect(TODAY_MENU_AUTHORITY).toBe('VIEW_TODAY_MENU')
  })
})
