import { useGetAuthorityGroup } from '@/hooks/use-auth'
import { useUserStore } from '@/stores'
import { hasPermissionInBoth } from '@/utils'

/** Kèm `isLoading` để trang chờ nhóm quyền tải xong thay vì báo "không có quyền" */
export const useHasAuthorityState = (
  code: string,
): { hasAuthority: boolean; isLoading: boolean } => {
  const { data: authorityData, isLoading } = useGetAuthorityGroup({})
  const { userInfo } = useUserStore()

  const authorityGroupCodes = (authorityData?.result ?? []).flatMap((group) =>
    group.authorities.map((auth) => auth.code),
  )
  const userPermissionCodes =
    userInfo?.role?.permissions?.map((p) => p.authority.code) ?? []

  return {
    hasAuthority: hasPermissionInBoth(
      code,
      authorityGroupCodes,
      userPermissionCodes,
    ),
    isLoading: !!isLoading,
  }
}

export const useHasAuthority = (code: string): boolean =>
  useHasAuthorityState(code).hasAuthority
