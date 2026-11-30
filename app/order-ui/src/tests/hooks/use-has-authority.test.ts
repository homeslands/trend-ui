import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook } from '@testing-library/react'

const { useGetAuthorityGroup, scopeState } = vi.hoisted(() => ({
  useGetAuthorityGroup: vi.fn(),
  scopeState: { permissions: [] as string[], isLoading: false },
}))

vi.mock('@/hooks/use-auth', () => ({ useGetAuthorityGroup }))
vi.mock('@/hooks/use-permissions', () => ({ usePermissionsStatus: () => scopeState }))

import { useHasAuthority, useHasAuthorityState } from '@/hooks/use-has-authority'
import { TODAY_MENU_AUTHORITY } from '@/constants/sidebar-permission'

const group = (codes: string[]) => ({
  data: { result: [{ authorities: codes.map((code) => ({ code })) }] },
})
const scope = (codes: string[]) => ({ permissions: codes, isLoading: false })

describe('useHasAuthority', () => {
  beforeEach(() => {
    useGetAuthorityGroup.mockReset()
    Object.assign(scopeState, scope([]))
  })

  it('true khi có trong nhóm và trong quyền user', () => {
    useGetAuthorityGroup.mockReturnValue(group(['VIEW_TODAY_MENU']))
    Object.assign(scopeState, scope(['VIEW_TODAY_MENU']))
    expect(renderHook(() => useHasAuthority('VIEW_TODAY_MENU')).result.current).toBe(true)
  })

  it('false khi thiếu trong nhóm', () => {
    useGetAuthorityGroup.mockReturnValue(group(['OTHER']))
    Object.assign(scopeState, scope(['VIEW_TODAY_MENU']))
    expect(renderHook(() => useHasAuthority('VIEW_TODAY_MENU')).result.current).toBe(false)
  })

  it('false khi user không có quyền', () => {
    useGetAuthorityGroup.mockReturnValue(group(['VIEW_TODAY_MENU']))
    Object.assign(scopeState, scope([]))
    expect(renderHook(() => useHasAuthority('VIEW_TODAY_MENU')).result.current).toBe(false)
  })

  it('false khi dữ liệu chưa tải', () => {
    useGetAuthorityGroup.mockReturnValue({ data: undefined })
    Object.assign(scopeState, scope([]))
    expect(renderHook(() => useHasAuthority('VIEW_TODAY_MENU')).result.current).toBe(false)
  })

  it('useHasAuthorityState báo isLoading khi nhóm quyền đang tải', () => {
    useGetAuthorityGroup.mockReturnValue({ data: undefined, isLoading: true })
    Object.assign(scopeState, scope(['VIEW_TODAY_MENU']))
    expect(
      renderHook(() => useHasAuthorityState('VIEW_TODAY_MENU')).result.current,
    ).toEqual({ hasAuthority: false, isLoading: true })
  })

  it('useHasAuthorityState trả quyền khi đã tải xong', () => {
    useGetAuthorityGroup.mockReturnValue({
      ...group(['VIEW_TODAY_MENU']),
      isLoading: false,
    })
    Object.assign(scopeState, scope(['VIEW_TODAY_MENU']))
    expect(
      renderHook(() => useHasAuthorityState('VIEW_TODAY_MENU')).result.current,
    ).toEqual({ hasAuthority: true, isLoading: false })
  })

  it('useHasAuthorityState báo isLoading khi scope (/auth/scope) đang tải', () => {
    useGetAuthorityGroup.mockReturnValue({
      ...group(['VIEW_TODAY_MENU']),
      isLoading: false,
    })
    Object.assign(scopeState, { permissions: [], isLoading: true })
    expect(
      renderHook(() => useHasAuthorityState('VIEW_TODAY_MENU')).result.current,
    ).toEqual({ hasAuthority: false, isLoading: true })
  })

  it('TODAY_MENU_AUTHORITY nằm trong constants', () => {
    expect(TODAY_MENU_AUTHORITY).toBe('VIEW_TODAY_MENU')
  })
})
