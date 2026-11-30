import { httpMock } from '../__mocks__/httpMock'
import { describe, it, expect, beforeEach, vi, Mock } from 'vitest'
import { http } from '@/utils'
import {
  getAllMenus,
  getSpecificMenu,
  getSpecificMenuItem,
  createMenu,
  updateMenu,
  deleteMenu,
  addMenuItem,
  addMenuItems,
  updateMenuItem,
  deleteMenuItem,
  getPublicSpecificMenu,
  cloneMenu,
  copyMenuItems,
  bulkLockMenuItems,
  bulkDeleteMenuItems,
} from '@/api'
import { SERVER_ERROR } from '../constants'

vi.mock('@/utils', () => ({
  http: httpMock,
}))

describe('Menu API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('getAllMenus', () => {
    const queryParams = {
      page: 1,
      pageSize: 10,
      order: 'DESC' as const,
      branch: 'test-branch',
    }

    it('should fetch all menus with correct parameters', async () => {
      const mockResponse = {
        data: {
          items: [
            {
              slug: 'menu-1',
              date: '2024-01-01',
              branchSlug: 'test-branch',
              dayIndex: 1,
              isTemplate: false,
              menuItems: [],
            },
          ],
          meta: {
            page: 1,
            total: 1,
            totalPages: 1,
          },
        },
      }
      ;(http.get as Mock).mockResolvedValue(mockResponse)

      const result = await getAllMenus(queryParams)
      expect(http.get).toHaveBeenCalledWith('/menu', { params: queryParams })
      expect(result).toEqual(mockResponse.data)
    })

    it('should handle server error', async () => {
      ;(http.get as Mock).mockRejectedValue(SERVER_ERROR)
      await expect(getAllMenus(queryParams)).rejects.toEqual(SERVER_ERROR)
    })
  })

  describe('getSpecificMenu', () => {
    const query = {
      slug: 'menu-1',
      catalog: 'test-catalog',
      page: 1,
      size: 10,
      sort: ['createdAt:desc'],
      hasPaging: true,
    }

    const paginatedMenu = {
      slug: 'menu-1',
      date: '2024-01-01',
      menuItems: [],
      dayIndex: 1,
      isTemplate: false,
    }

    it('should fetch specific menu with correct parameters', async () => {
      const mockResponse = {
        data: {
          items: [paginatedMenu],
          total: 1,
          page: 1,
          pageSize: 10,
          totalPages: 1,
          hasNext: false,
          hasPrevios: false,
        },
      }
      ;(http.get as Mock).mockResolvedValue(mockResponse)

      const result = await getSpecificMenu(query)
      expect(http.get).toHaveBeenCalledWith('/menu/specific', { params: query })
      expect(result).toEqual(mockResponse.data)
    })

    it('should fetch public specific menu with correct parameters', async () => {
      const mockResponse = {
        data: {
          items: [paginatedMenu],
          total: 1,
          page: 1,
          pageSize: 10,
          totalPages: 1,
          hasNext: false,
          hasPrevios: false,
        },
      }
      ;(http.get as Mock).mockResolvedValue(mockResponse)
      const result = await getPublicSpecificMenu(query)
      expect(http.get).toHaveBeenCalledWith('/menu/specific/public', {
        params: query,
      })
      expect(result).toEqual(mockResponse.data)
    })

    it('should fetch specific menu without paging when hasPaging is false', async () => {
      const noPagingQuery = { slug: 'menu-1', hasPaging: false }
      const mockResponse = {
        data: {
          items: [paginatedMenu],
          total: 1,
          page: 1,
          pageSize: 1,
          totalPages: 1,
          hasNext: false,
          hasPrevios: false,
        },
      }
      ;(http.get as Mock).mockResolvedValue(mockResponse)

      const result = await getSpecificMenu(noPagingQuery)
      expect(http.get).toHaveBeenCalledWith('/menu/specific', {
        params: noPagingQuery,
      })
      expect(result).toEqual(mockResponse.data)
    })

    it('should handle server error', async () => {
      ;(http.get as Mock).mockRejectedValue(SERVER_ERROR)
      await expect(getSpecificMenu(query)).rejects.toEqual(SERVER_ERROR)
    })
  })

  describe('getSpecificMenuItem', () => {
    const slug = 'menu-item-1'
    it('should fetch specific menu item with correct parameters', async () => {
      const mockResponse = {
        data: {
          slug: 'menu-item-1',
          promotion: 'test-promotion',
          product: 'test-product',
          defaultStock: 10,
          currentStock: 10,
        },
      }
      ;(http.get as Mock).mockResolvedValue(mockResponse)
      const result = await getSpecificMenuItem(slug)
      expect(http.get).toHaveBeenCalledWith(`/menu-item/${slug}`)
      expect(result).toEqual(mockResponse.data)
    })

    it('should handle server error', async () => {
      ;(http.get as Mock).mockRejectedValue(SERVER_ERROR)
      await expect(getSpecificMenuItem(slug)).rejects.toEqual(SERVER_ERROR)
    })
  })

  describe('createMenu', () => {
    const menuData = {
      date: '2024-01-01',
      branchSlug: 'test-branch',
      isTemplate: false,
    }

    it('should create menu with correct data', async () => {
      const mockResponse = {
        data: {
          slug: 'new-menu',
          ...menuData,
        },
      }
      ;(http.post as Mock).mockResolvedValue(mockResponse)

      const result = await createMenu(menuData)
      expect(http.post).toHaveBeenCalledWith('/menu', menuData)
      expect(result).toEqual(mockResponse.data)
    })

    it('should handle server error', async () => {
      ;(http.post as Mock).mockRejectedValue(SERVER_ERROR)
      await expect(createMenu(menuData)).rejects.toEqual(SERVER_ERROR)
    })
  })

  describe('updateMenu', () => {
    const menuData = {
      slug: 'menu-1',
      date: '2024-01-02',
      branchSlug: 'test-branch',
    }

    it('should update menu with correct data', async () => {
      const mockResponse = {
        data: {
          ...menuData,
        },
      }
      ;(http.patch as Mock).mockResolvedValue(mockResponse)

      const result = await updateMenu(menuData)
      expect(http.patch).toHaveBeenCalledWith('/menu/menu-1', menuData)
      expect(result).toEqual(mockResponse.data)
    })

    it('should handle server error', async () => {
      ;(http.patch as Mock).mockRejectedValue(SERVER_ERROR)
      await expect(updateMenu(menuData)).rejects.toEqual(SERVER_ERROR)
    })
  })

  describe('deleteMenu', () => {
    it('should delete menu with correct slug', async () => {
      const mockResponse = {
        data: {
          slug: 'menu-1',
          status: 'deleted',
        },
      }
      ;(http.delete as Mock).mockResolvedValue(mockResponse)

      const result = await deleteMenu('menu-1')
      expect(http.delete).toHaveBeenCalledWith('/menu/menu-1')
      expect(result).toEqual(mockResponse.data)
    })

    it('should handle server error', async () => {
      ;(http.delete as Mock).mockRejectedValue(SERVER_ERROR)
      await expect(deleteMenu('menu-1')).rejects.toEqual(SERVER_ERROR)
    })
  })

  describe('addMenuItem', () => {
    const itemData = {
      menuSlug: 'menu-1',
      productSlug: 'product-1',
      defaultStock: 10,
    }

    it('should add menu item with correct data', async () => {
      const mockResponse = {
        data: {
          slug: 'menu-item-1',
          ...itemData,
        },
      }
      ;(http.post as Mock).mockResolvedValue(mockResponse)

      const result = await addMenuItem(itemData)
      expect(http.post).toHaveBeenCalledWith('/menu-item', itemData)
      expect(result).toEqual(mockResponse.data)
    })

    it('should handle server error', async () => {
      ;(http.post as Mock).mockRejectedValue(SERVER_ERROR)
      await expect(addMenuItem(itemData)).rejects.toEqual(SERVER_ERROR)
    })
  })

  describe('addMenuItems', () => {
    const itemsData = [
      {
        menuSlug: 'menu-1',
        productSlug: 'product-1',
        defaultStock: 10,
      },
    ]

    it('should add multiple menu items with correct data', async () => {
      const mockResponse = {
        data: {
          items: itemsData.map((item, index) => ({
            slug: `menu-item-${index + 1}`,
            ...item,
          })),
        },
      }
      ;(http.post as Mock).mockResolvedValue(mockResponse)

      const result = await addMenuItems(itemsData)
      expect(http.post).toHaveBeenCalledWith('/menu-item/bulk', itemsData)
      expect(result).toEqual(mockResponse.data)
    })

    it('should handle server error', async () => {
      ;(http.post as Mock).mockRejectedValue(SERVER_ERROR)
      await expect(addMenuItems(itemsData)).rejects.toEqual(SERVER_ERROR)
    })
  })

  describe('updateMenuItem', () => {
    const itemData = {
      slug: 'menu-item-1',
      menuSlug: 'menu-1',
      productSlug: 'product-1',
      defaultStock: 15,
      isLocked: false,
      isResetCurrentStock: false,
    }

    it('should update menu item with correct data', async () => {
      const mockResponse = {
        data: {
          ...itemData,
        },
      }
      ;(http.patch as Mock).mockResolvedValue(mockResponse)

      const result = await updateMenuItem(itemData)
      expect(http.patch).toHaveBeenCalledWith(
        '/menu-item/menu-item-1',
        itemData,
      )
      expect(result).toEqual(mockResponse.data)
    })

    it('should handle server error', async () => {
      ;(http.patch as Mock).mockRejectedValue(SERVER_ERROR)
      await expect(updateMenuItem(itemData)).rejects.toEqual(SERVER_ERROR)
    })
  })

  describe('deleteMenuItem', () => {
    it('should delete menu item with correct slug', async () => {
      const mockResponse = {
        data: {
          slug: 'menu-item-1',
          status: 'deleted',
        },
      }
      ;(http.delete as Mock).mockResolvedValue(mockResponse)

      const result = await deleteMenuItem('menu-item-1')
      expect(http.delete).toHaveBeenCalledWith('/menu-item/menu-item-1')
      expect(result).toEqual(mockResponse.data)
    })

    it('should handle server error', async () => {
      ;(http.delete as Mock).mockRejectedValue(SERVER_ERROR)
      await expect(deleteMenuItem('menu-item-1')).rejects.toEqual(SERVER_ERROR)
    })
  })

  describe('bulkLockMenuItems', () => {
    it('patches /menu-item/bulk/lock with the menu, item slugs and lock status', async () => {
      const mockResponse = { data: { result: [] } }
      ;(http.patch as Mock).mockResolvedValue(mockResponse)
      const req = { menuSlug: 'm1', menuItemSlugs: ['a', 'b'], isLocked: true }

      const result = await bulkLockMenuItems(req)
      expect(http.patch).toHaveBeenCalledWith('/menu-item/bulk/lock', req)
      expect(result).toEqual(mockResponse.data)
    })

    it('should handle server error', async () => {
      ;(http.patch as Mock).mockRejectedValue(SERVER_ERROR)
      await expect(
        bulkLockMenuItems({ menuSlug: 'm1', menuItemSlugs: ['a'], isLocked: false }),
      ).rejects.toEqual(SERVER_ERROR)
    })
  })

  describe('bulkDeleteMenuItems', () => {
    it('sends the menu and item slugs as the DELETE body', async () => {
      const mockResponse = { data: { result: null } }
      ;(http.delete as Mock).mockResolvedValue(mockResponse)
      const req = { menuSlug: 'm1', menuItemSlugs: ['a', 'b'] }

      const result = await bulkDeleteMenuItems(req)
      expect(http.delete).toHaveBeenCalledWith('/menu-item/bulk', { data: req })
      expect(result).toEqual(mockResponse.data)
    })

    it('should handle server error', async () => {
      ;(http.delete as Mock).mockRejectedValue(SERVER_ERROR)
      await expect(
        bulkDeleteMenuItems({ menuSlug: 'm1', menuItemSlugs: ['a'] }),
      ).rejects.toEqual(SERVER_ERROR)
    })
  })

  describe('cloneMenu', () => {
    it('should post dates, isTemplate and overwrite to the clone endpoint', async () => {
      const mockResponse = { data: { result: [] } }
      ;(http.post as Mock).mockResolvedValue(mockResponse)

      const result = await cloneMenu({
        slug: 'm1',
        dates: ['2026-11-24'],
        isTemplate: false,
        overwrite: true,
      })
      expect(http.post).toHaveBeenCalledWith('/menu/m1/clone', {
        dates: ['2026-11-24'],
        isTemplate: false,
        overwrite: true,
      })
      expect(result).toEqual(mockResponse.data)
    })

    it('should handle server error', async () => {
      ;(http.post as Mock).mockRejectedValue(SERVER_ERROR)
      await expect(
        cloneMenu({ slug: 'm1', dates: ['2026-11-24'] }),
      ).rejects.toEqual(SERVER_ERROR)
    })
  })

  describe('copyMenuItems', () => {
    it('should post sourceMenuSlug to the copy-items endpoint', async () => {
      const mockResponse = { data: { result: { slug: 'm2' } } }
      ;(http.post as Mock).mockResolvedValue(mockResponse)

      const result = await copyMenuItems({
        slug: 'm2',
        sourceMenuSlug: 'm1',
      })
      expect(http.post).toHaveBeenCalledWith('/menu/m2/copy-items', {
        sourceMenuSlug: 'm1',
      })
      expect(result).toEqual(mockResponse.data)
    })

    it('should handle server error', async () => {
      ;(http.post as Mock).mockRejectedValue(SERVER_ERROR)
      await expect(
        copyMenuItems({ slug: 'm2', sourceMenuSlug: 'm1' }),
      ).rejects.toEqual(SERVER_ERROR)
    })
  })
})
