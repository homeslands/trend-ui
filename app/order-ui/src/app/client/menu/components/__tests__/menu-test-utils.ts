import { useOrderFlowStore, useUserStore } from '@/stores'
import { IMenuItem } from '@/types'

interface IMenuItemOptions {
  slug?: string
  name?: string
  sizes?: [string, number][]
  promotion?: number
  isLocked?: boolean
  isLimit?: boolean
  currentStock?: number | null
}

export function makeMenuItem(options: IMenuItemOptions = {}): IMenuItem {
  const {
    slug = 'mi-ca-phe-sua',
    name = 'Cà phê sữa',
    sizes = [['M', 29000]],
    promotion,
    isLocked = false,
    isLimit = false,
    currentStock = null,
  } = options
  return {
    slug,
    isLocked,
    currentStock,
    defaultStock: currentStock,
    promotion: promotion ? { slug: 'promo', value: promotion } : null,
    product: {
      slug: `p-${slug}`,
      name,
      description: 'Phin truyền thống',
      image: '',
      isLimit,
      isGift: false,
      isTopSell: false,
      isNew: false,
      catalog: { slug: 'coffee', name: 'cà phê' },
      variants: sizes.map(([size, price]) => ({
        slug: `${slug}-${size}`,
        price,
        size: { slug: `size-${size}`, name: size },
      })),
    },
  } as unknown as IMenuItem
}

/** Giỏ trống, store đã hydrate, chưa đăng nhập. */
export function resetCart() {
  useUserStore.setState({ userInfo: null })
  useOrderFlowStore.setState({ isHydrated: true, orderingData: null })
  useOrderFlowStore.getState().initializeOrdering()
}

export function cartLines() {
  return useOrderFlowStore.getState().orderingData?.orderItems ?? []
}
