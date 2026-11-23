import { useMemo } from 'react'
import {
  createMenu,
  updateMenu,
  deleteMenu,
  getAllMenus,
  getSpecificMenu,
  addMenuItem,
  addMenuItems,
  updateMenuItem,
  deleteMenuItem,
  getSpecificMenuItem,
  getPublicSpecificMenu,
  cloneMenu,
  copyMenuItems,
  bulkLockMenuItems,
} from '@/api'
import {
  IAddMenuItemRequest,
  ICreateMenuRequest,
  ISpecificMenu,
  ISpecificMenuRequest,
  IUpdateMenuRequest,
  IUpdateMenuItemRequest,
  IAllMenuRequest,
  ICloneMenuRequest,
  ICopyMenuItemsRequest,
  IMenu,
  IBulkLockMenuItemsRequest,
} from '@/types'
import { useQuery, useMutation, useInfiniteQuery } from '@tanstack/react-query'
import { toDateKey } from '@/utils/menu-sync'

// mảng rỗng ổn định: tránh tạo [] mới mỗi lần render khi query chưa có dữ liệu
const EMPTY_MENUS: IMenu[] = []

export const MENU_ITEM_MUTATION_KEY = ['menu-item-mutation'] as const

export const useAllMenus = (q: IAllMenuRequest) => {
  return useQuery({
    queryKey: ['menus', JSON.stringify(q)],
    queryFn: async () => getAllMenus(q),
  })
}

const UPCOMING_PAGE_SIZE = 20
const UPCOMING_MAX_PAGES = 10

/**
 * Thực đơn theo ngày của chi nhánh từ `fromDate` (YYYY-MM-DD) trở đi.
 * BE trả mới nhất trước và chưa lọc được theo ngày → tải từng trang 20, dừng khi trang
 * đã chạm ngày đã qua / hết trang / quá 10 trang. Thường chỉ cần 1 request nhỏ
 * thay vì tải 100 thực đơn (phần lớn là ngày cũ).
 */
export const fetchUpcomingDatedMenus = async (
  branch: string,
  fromDate: string,
): Promise<IMenu[]> => {
  const menus: IMenu[] = []
  for (let page = 1; page <= UPCOMING_MAX_PAGES; page++) {
    const response = await getAllMenus({
      branch,
      isTemplate: false,
      order: 'DESC',
      page,
      size: UPCOMING_PAGE_SIZE,
    })
    const items = response.result.items
    menus.push(...items)
    const last = items[items.length - 1]
    if (!response.result.hasNext || !last || toDateKey(last.date) < fromDate) break
  }
  return menus.filter((menu) => toDateKey(menu.date) >= fromDate)
}

/** Thực đơn theo ngày từ `fromDate` trở đi — cho chế độ "Theo tuần" (chỉ cần các ngày tới). */
export const useUpcomingBranchMenus = (
  branchSlug: string | undefined,
  fromDate: string,
) =>
  useQuery({
    queryKey: ['menus', 'branch-upcoming', branchSlug, fromDate],
    queryFn: () => fetchUpcomingDatedMenus(branchSlug as string, fromDate),
    enabled: !!branchSlug,
  })

/**
 * Mẫu (7) + 100 thực đơn theo ngày gần nhất của chi nhánh.
 * `includeDated: false` → chỉ tải mẫu (nơi tự tải phần ngày, vd. useUpcomingBranchMenus).
 */
export const useBranchMenus = (
  branchSlug: string | undefined,
  { includeDated = true }: { includeDated?: boolean } = {},
) => {
  const templatesQuery = useQuery({
    queryKey: ['menus', 'branch-all', branchSlug, true],
    queryFn: async () =>
      getAllMenus({
        branch: branchSlug,
        isTemplate: true,
        order: 'DESC',
        page: 1,
        size: 7,
      }),
    enabled: !!branchSlug,
  })
  const datedQuery = useQuery({
    queryKey: ['menus', 'branch-all', branchSlug, false],
    queryFn: async () =>
      getAllMenus({
        branch: branchSlug,
        isTemplate: false,
        order: 'DESC',
        page: 1,
        size: 100,
      }),
    enabled: !!branchSlug && includeDated,
  })

  const templates = templatesQuery.data?.result.items ?? EMPTY_MENUS
  const datedMenus = datedQuery.data?.result.items ?? EMPTY_MENUS
  const allMenus = useMemo(
    () => [...templates, ...datedMenus],
    [templates, datedMenus],
  )

  return {
    templates,
    datedMenus,
    allMenus,
    isLoading: templatesQuery.isLoading || datedQuery.isLoading,
    isError: templatesQuery.isError || datedQuery.isError,
    // Riêng từng phần: mẫu (7 thực đơn) về nhanh hơn nhiều so với thực đơn theo ngày
    isTemplatesLoading: templatesQuery.isLoading,
    isDatedLoading: datedQuery.isLoading,
    isTemplatesError: templatesQuery.isError,
    isDatedError: datedQuery.isError,
    // chỉ tải lại phần bị lỗi
    refetch: () => {
      if (templatesQuery.isError) templatesQuery.refetch()
      if (datedQuery.isError) datedQuery.refetch()
    },
  }
}

export const useSpecificMenu = (
  query: ISpecificMenuRequest,
  enabled?: boolean,
  options?: {
    meta?: Record<string, unknown>
    retry?: boolean | number | ((failureCount: number, error: unknown) => boolean)
  },
) => {
  return useQuery({
    queryKey: ['specific-menu', query],
    queryFn: async () => getSpecificMenu(query),
    enabled: !!enabled,
    ...options,
  })
}
export const usePublicSpecificMenu = (
  query: ISpecificMenuRequest,
  enabled?: boolean,
) => {
  return useQuery({
    queryKey: ['public-specific-menu', query],
    queryFn: async () => getPublicSpecificMenu(query),
    enabled: !!enabled,
  })
}

export const useSpecificMenuInfinite = (
  query: ISpecificMenuRequest,
  enabled?: boolean,
  options?: {
    meta?: Record<string, unknown>
    retry?: boolean | number | ((failureCount: number, error: unknown) => boolean)
  },
) => {
  return useInfiniteQuery({
    queryKey: ['specific-menu-infinite', query],
    queryFn: async ({ pageParam }) =>
      getSpecificMenu({ ...query, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (lastPage) => {
      const { hasNext, page, totalPages } = lastPage.result
      return hasNext && page < totalPages ? page + 1 : undefined
    },
    enabled: !!enabled,
    ...options,
  })
}

export const usePublicSpecificMenuInfinite = (
  query: ISpecificMenuRequest,
  enabled?: boolean,
) => {
  return useInfiniteQuery({
    queryKey: ['public-specific-menu-infinite', query],
    queryFn: async ({ pageParam }) =>
      getPublicSpecificMenu({ ...query, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (lastPage) => {
      const { hasNext, page, totalPages } = lastPage.result
      return hasNext && page < totalPages ? page + 1 : undefined
    },
    enabled: !!enabled,
  })
}

// The specific-menu endpoint always returns exactly one menu per page (`items[0]`),
// paginating that menu's `menuItems`. Flatten pages into one menu with all items merged.
export function flattenSpecificMenuPages(
  pages: { result: { items: ISpecificMenu[] } }[] | undefined,
): ISpecificMenu | undefined {
  const base = pages?.[0]?.result.items?.[0]
  if (!base) return undefined
  return {
    ...base,
    menuItems: pages!.flatMap((p) => p.result.items?.[0]?.menuItems ?? []),
  }
}

export const useSpecificMenuItem = (slug: string) => {
  return useQuery({
    queryKey: ['specific-menu-item', slug],
    queryFn: async () => getSpecificMenuItem(slug),
  })
}

export const useCreateMenu = () => {
  return useMutation({
    mutationFn: async (data: ICreateMenuRequest) => {
      return createMenu(data)
    },
  })
}

/**
 * Như `useCreateMenu` nhưng không hiện toast lỗi chung: luồng "Bắt đầu trống"
 * tạo nhiều thực đơn lần lượt và tự hiện lỗi trên từng dòng tiến trình.
 */
export const useCreateBlankMenu = () => {
  return useMutation({
    mutationFn: async (data: ICreateMenuRequest) => {
      return createMenu(data)
    },
    meta: { ignoreGlobalError: true },
  })
}

export const useUpdateMenu = () => {
  return useMutation({
    mutationFn: async (data: IUpdateMenuRequest) => {
      return updateMenu(data)
    },
  })
}

export const useDeleteMenu = () => {
  return useMutation({
    mutationFn: async (slug: string) => {
      return deleteMenu(slug)
    },
  })
}

export const useAddMenuItem = () => {
  return useMutation({
    mutationKey: MENU_ITEM_MUTATION_KEY,
    mutationFn: async (data: IAddMenuItemRequest) => {
      return addMenuItem(data)
    },
  })
}

export const useAddMenuItems = () => {
  return useMutation({
    mutationKey: MENU_ITEM_MUTATION_KEY,
    mutationFn: async (data: IAddMenuItemRequest[]) => {
      return addMenuItems(data)
    },
  })
}

export const useUpdateMenuItem = () => {
  return useMutation({
    mutationKey: MENU_ITEM_MUTATION_KEY,
    mutationFn: async (data: IUpdateMenuItemRequest) => {
      return updateMenuItem(data)
    },
  })
}

export const useDeleteMenuItem = () => {
  return useMutation({
    mutationKey: MENU_ITEM_MUTATION_KEY,
    mutationFn: async (slug: string) => {
      return deleteMenuItem(slug)
    },
  })
}

/** Khoá / mở bán nhiều món của một thực đơn trong một request (lỗi → toast chung) */
export const useBulkLockMenuItems = () => {
  return useMutation({
    mutationKey: MENU_ITEM_MUTATION_KEY,
    mutationFn: async (data: IBulkLockMenuItemsRequest) => {
      return bulkLockMenuItems(data)
    },
  })
}

export const useCloneMenu = () => {
  return useMutation({
    mutationFn: async (data: ICloneMenuRequest) => {
      return cloneMenu(data)
    },
    meta: { ignoreGlobalError: true },
  })
}

export const useCopyMenuItems = () => {
  return useMutation({
    mutationFn: async (data: ICopyMenuItemsRequest) => {
      return copyMenuItems(data)
    },
    meta: { ignoreGlobalError: true },
  })
}
