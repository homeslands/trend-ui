import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

import ProfilePicture from '@/components/app/avatar/profile-picture'

describe('ProfilePicture', () => {
  it('shows the fallback (initials) and no external placeholder image when there is no photo', () => {
    render(<ProfilePicture height={70} width={70} fallback="MN" onUpload={vi.fn()} />)
    expect(screen.getByText('MN')).toBeInTheDocument()
    expect(document.querySelector('img[src*="github"]')).toBeNull()
  })
})
