import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string, o?: { name?: string }) => `${k}:${o?.name ?? ''}`,
  }),
}))

import WizardStepper from '@/components/app/form/create-product-wizard/wizard-stepper'

const STEPS = ['Details', 'Price', 'Chef area', 'Images', 'Review']

// jsdom không đo được bề rộng: khoá các lớp responsive mà phép tính bề rộng dựa vào
// (360px: chỉ nhãn bước hiện tại, vòng 24px, khe 4px · từ sm: đủ nhãn, vòng 28px, khe 8px)
describe('WizardStepper responsive sizing', () => {
  it.each(STEPS.map((_, i) => i))(
    'step %i: only the active label shows below sm, all labels from sm',
    (current) => {
      const { container } = render(
        <WizardStepper steps={STEPS} current={current} onJump={() => {}} />,
      )
      STEPS.forEach((label, i) => {
        const el = screen.getByText(label)
        if (i === current) {
          expect(el).not.toHaveClass('hidden')
        } else {
          expect(el).toHaveClass('hidden', 'sm:inline')
        }
        expect(el).toHaveClass('whitespace-nowrap')
      })

      const ol = container.querySelector('ol')
      expect(ol).toHaveClass('gap-1', 'sm:gap-2')
      expect(ol).not.toHaveClass('gap-2', 'sm:gap-3')

      const connectors = container.querySelectorAll('li[aria-hidden]')
      expect(connectors).toHaveLength(STEPS.length - 1)
      connectors.forEach((c) => {
        expect(c).toHaveClass('min-w-2', 'flex-1')
        expect(c).not.toHaveClass('min-w-3')
      })

      const circles = container.querySelectorAll(
        'li:not([aria-hidden]) span.rounded-full',
      )
      expect(circles).toHaveLength(STEPS.length)
      circles.forEach((c) => {
        expect(c).toHaveClass('h-6', 'w-6', 'sm:h-7', 'sm:w-7', 'shrink-0')
      })
    },
  )
})
