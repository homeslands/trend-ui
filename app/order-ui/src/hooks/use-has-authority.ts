import { useGetAuthorityGroup } from '@/hooks/use-auth'
import { usePermissionsStatus } from '@/hooks/use-permissions'
import { hasPermissionInBoth } from '@/utils'

/** Kèm `isLoading` để trang chờ nhóm quyền tải xong thay vì báo "không có quyền" */
export const useHasAuthorityState = (
  code: string,
): { hasAuthority: boolean; isLoading: boolean } => {
  const { data: authorityData, isLoading } = useGetAuthorityGroup({})

  const authorityGroupCodes = (authorityData?.result ?? []).flatMap((group) =>
    group.authorities.map((auth) => auth.code),
  )
  // Bước 9.7: quyền của người dùng lấy từ GET {trend}/auth/scope như mọi chỗ
  // khác của bản tách. `userInfo.role.permissions` luôn undefined: JWT của
  // shared-user không mang scope, /auth/profile của trend không trả quyền.
  const { permissions: userPermissionCodes, isLoading: isScopeLoading } =
    usePermissionsStatus()

  return {
    hasAuthority: hasPermissionInBoth(
      code,
      authorityGroupCodes,
      userPermissionCodes,
    ),
    // Scope chưa về thì cũng là "chưa biết", không phải "không có quyền"
    isLoading: !!isLoading || isScopeLoading,
  }
}

export const useHasAuthority = (code: string): boolean =>
  useHasAuthorityState(code).hasAuthority
