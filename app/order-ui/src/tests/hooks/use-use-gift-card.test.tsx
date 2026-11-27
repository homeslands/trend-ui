import { describe, it, expect, vi } from 'vitest'
import type { ReactNode } from 'react'
import { renderHook, act } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { useUseGiftCard } from '@/hooks/use-gift-card'

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }))
vi.mock('@/api', async (o) => ({
  ...(await o<typeof import('@/api')>()),
  useGiftCard: vi.fn().mockResolvedValue({}),
}))

describe('useUseGiftCard', () => {
  it('redeeming a card refreshes the gift card count shown on the wallet', async () => {
    const client = new QueryClient()
    const countKey = ['userGiftCards', 'count', 'available', 'u1']
    client.setQueryData(countKey, { result: { total: 2 } })
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
    const { result } = renderHook(() => useUseGiftCard(), { wrapper })

    await act(() => result.current.mutateAsync({ serial: 's', code: 'c', userSlug: 'u1' }))

    expect(client.getQueryState(countKey)?.isInvalidated).toBe(true)
  })
})
