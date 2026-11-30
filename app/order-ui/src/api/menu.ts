import { http } from '@/utils'
import {
  IAddMenuItemRequest,
  IApiResponse,
  ICreateMenuRequest,
  IMenu,
  ISpecificMenu,
  IUpdateMenuRequest,
  IMenuItem,
  IUpdateMenuItemRequest,
  IAllMenuRequest,
  IPaginationResponse,
  ISpecificMenuRequest,
  ICloneMenuRequest,
  ICopyMenuItemsRequest,
  IBulkMenuItemsRequest,
  IBulkLockMenuItemsRequest,
} from '@/types'

export async function getAllMenus(
  q: IAllMenuRequest,
): Promise<IApiResponse<IPaginationResponse<IMenu>>> {
  const response = await http.get<IApiResponse<IPaginationResponse<IMenu>>>(
    '/menu',
    {
      params: q,
    },
  )
  return response.data
}

export async function getSpecificMenu(
  query: ISpecificMenuRequest,
): Promise<IApiResponse<IPaginationResponse<ISpecificMenu>>> {
  const response = await http.get<
    IApiResponse<IPaginationResponse<ISpecificMenu>>
  >(`/menu/specific`, {
    params: query,
  })
  return response.data
}

export async function getPublicSpecificMenu(
  query: ISpecificMenuRequest,
): Promise<IApiResponse<IPaginationResponse<ISpecificMenu>>> {
  const response = await http.get<
    IApiResponse<IPaginationResponse<ISpecificMenu>>
  >(`/menu/specific/public`, {
    params: query,
  })
  return response.data
}

export async function getSpecificMenuItem(
  slug: string,
): Promise<IApiResponse<IMenuItem>> {
  const response = await http.get<IApiResponse<IMenuItem>>(`/menu-item/${slug}`)
  return response.data
}

export async function createMenu(
  data: ICreateMenuRequest,
): Promise<IApiResponse<IMenu>> {
  const response = await http.post<IApiResponse<IMenu>>('/menu', data)
  return response.data
}

export async function updateMenu(
  data: IUpdateMenuRequest,
): Promise<IApiResponse<IMenu>> {
  const response = await http.patch<IApiResponse<IMenu>>(
    `/menu/${data.slug}`,
    data,
  )
  return response.data
}

export async function deleteMenu(slug: string): Promise<IApiResponse<IMenu>> {
  const response = await http.delete<IApiResponse<IMenu>>(`/menu/${slug}`)
  return response.data
}

export async function addMenuItem(
  params: IAddMenuItemRequest,
): Promise<IApiResponse<IMenuItem>> {
  const response = await http.post<IApiResponse<IMenuItem>>(
    `/menu-item`,
    params,
  )
  return response.data
}

export async function addMenuItems(
  params: IAddMenuItemRequest[],
): Promise<IApiResponse<IMenuItem>> {
  const response = await http.post<IApiResponse<IMenuItem>>(
    `/menu-item/bulk`,
    params,
  )
  return response.data
}

export async function updateMenuItem(
  params: IUpdateMenuItemRequest,
): Promise<IApiResponse<IMenuItem>> {
  const response = await http.patch<IApiResponse<IMenuItem>>(
    `/menu-item/${params.slug}`,
    params,
  )
  return response.data
}

export async function deleteMenuItem(
  slug: string,
): Promise<IApiResponse<IMenuItem>> {
  const response = await http.delete<IApiResponse<IMenuItem>>(
    `/menu-item/${slug}`,
  )
  return response.data
}

/** Khoá / mở bán nhiều món của một thực đơn (một transaction: lỗi thì không món nào đổi) */
export async function bulkLockMenuItems(
  params: IBulkLockMenuItemsRequest,
): Promise<IApiResponse<IMenuItem[]>> {
  const response = await http.patch<IApiResponse<IMenuItem[]>>(
    `/menu-item/bulk/lock`,
    params,
  )
  return response.data
}

/** Xoá nhiều món của một thực đơn (một transaction: lỗi thì không món nào bị xoá) */
export async function bulkDeleteMenuItems(
  params: IBulkMenuItemsRequest,
): Promise<IApiResponse<null>> {
  const response = await http.delete<IApiResponse<null>>(`/menu-item/bulk`, {
    data: params,
  })
  return response.data
}

export async function cloneMenu({
  slug,
  dates,
  isTemplate,
  overwrite,
}: ICloneMenuRequest): Promise<IApiResponse<IMenu[]>> {
  const response = await http.post<IApiResponse<IMenu[]>>(
    `/menu/${slug}/clone`,
    { dates, isTemplate, overwrite },
  )
  return response.data
}

export async function copyMenuItems({
  slug,
  sourceMenuSlug,
}: ICopyMenuItemsRequest): Promise<IApiResponse<IMenu>> {
  const response = await http.post<IApiResponse<IMenu>>(
    `/menu/${slug}/copy-items`,
    { sourceMenuSlug },
  )
  return response.data
}
