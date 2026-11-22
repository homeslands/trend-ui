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
} from '@/types'
import { useQuery, useMutation, useInfiniteQuery } from '@tanstack/react-query'

// mảng rỗng ổn định: tránh tạo [] mới mỗi lần render khi query chưa có dữ liệu
const EMPTY_MENUS: IMenu[] = []

export const MENU_ITEM_MUTATION_KEY = ['menu-item-mutation'] as const

export const useAllMenus = (q: IAllMenuRequest) => {
  return useQuery({
    queryKey: ['menus', JSON.stringify(q)],
    queryFn: async () => getAllMenus(q),
  })
}

export const useBranchMenus = (branchSlug: string | undefined) => {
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
    enabled: !!branchSlug,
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
