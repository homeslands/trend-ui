import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { FormProvider, useForm, type UseFormReturn } from 'react-hook-form'

import vi_ from '@/locales/vi/product.json'

const dict = (vi_ as unknown as { product: Record<string, string> }).product
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string, o?: { name?: string }) =>
      (dict[k.replace('product.', '')] ?? k).replace('{{name}}', o?.name ?? ''),
  }),
}))

type TQuery = { data: unknown; isLoading: boolean; isError: boolean; refetch: () => void }
const useBranchMock = vi.fn<() => TQuery>()
const chefAreaStates: Record<string, TQuery> = {}
vi.mock('@/hooks', () => ({
  useBranch: () => useBranchMock(),
  useGetChefAreas: (slug: string) => chefAreaStates[slug],
}))

import CreateProductStepChefArea from '@/components/app/form/create-product-wizard/step-chef-area'
import { CREATE_PRODUCT_WIZARD_DEFAULTS, type TCreateProductWizardFormValues } from '@/schemas'
import { useUserStore } from '@/stores'
import type { IUserInfo } from '@/types'

const ok = (result: unknown): TQuery => ({
  data: { result },
  isLoading: false,
  isError: false,
  refetch: vi.fn(),
})
const branch = (slug: string) => ({ slug, name: slug.toUpperCase() })
const area = (slug: string) => ({ slug, name: `Bếp ${slug}` })

const setUserBranch = (slug?: string) =>
  useUserStore.setState({
    userInfo: (slug ? { branch: { slug } } : {}) as unknown as IUserInfo,
  })

let formRef: UseFormReturn<TCreateProductWizardFormValues>
function Wrapper({
  initialized = false,
  onInitialized = () => {},
  chefAreas = [],
}: {
  initialized?: boolean
  onInitialized?: () => void
  chefAreas?: TCreateProductWizardFormValues['chefAreas']
}) {
  const form = useForm<TCreateProductWizardFormValues>({
    defaultValues: { ...CREATE_PRODUCT_WIZARD_DEFAULTS, chefAreas },
  })
  formRef = form
  return (
    <FormProvider {...form}>
      <CreateProductStepChefArea initialized={initialized} onInitialized={onInitialized} />
    </FormProvider>
  )
}

const checkbox = (name: string) =>
  screen.getByRole('checkbox', { name: `Bán ở ${name}` })
const select = (name: string) => screen.getByRole('combobox', { name: `Khu bếp của ${name}` })

async function choose(trigger: HTMLElement, option: string) {
  fireEvent.keyDown(trigger, { key: 'Enter' })
  const listbox = await screen.findByRole('listbox')
  fireEvent.click(within(listbox).getByRole('option', { name: option }))
}

describe('CreateProductStepChefArea', () => {
  beforeAll(() => {
    // Radix Select cần mấy API jsdom chưa có
    Element.prototype.hasPointerCapture ??= () => false
    Element.prototype.releasePointerCapture ??= () => {}
    Element.prototype.scrollIntoView ??= () => {}
  })

  beforeEach(() => {
    useBranchMock.mockReset()
    useBranchMock.mockReturnValue(ok([branch('b1'), branch('b2'), branch('b3')]))
    for (const k of Object.keys(chefAreaStates)) delete chefAreaStates[k]
    chefAreaStates.b1 = ok([area('ca1')])
    chefAreaStates.b2 = ok([area('ca2'), area('ca3')])
    chefAreaStates.b3 = ok([])
    setUserBranch('b1')
  })

  it("pre-checks the creator's branch with its only chef area and reports initialized once", async () => {
    const onInitialized = vi.fn()
    render(<Wrapper onInitialized={onInitialized} />)
    await waitFor(() =>
      expect(formRef.getValues('chefAreas')).toEqual([{ branch: 'b1', chefArea: 'ca1' }]),
    )
    expect(checkbox('B1')).toBeChecked()
    expect(checkbox('B2')).not.toBeChecked()
    expect(onInitialized).toHaveBeenCalledTimes(1)
    expect(select('B1')).toHaveTextContent('Bếp ca1')
  })

  it('branch without chef areas cannot be checked and says so', () => {
    render(<Wrapper />)
    expect(checkbox('B3')).toBeDisabled()
    expect(screen.getByText(dict.wizardChefAreaEmpty)).toBeInTheDocument()
  })

  it('select is disabled until its row is checked', async () => {
    render(<Wrapper />)
    await waitFor(() => expect(checkbox('B1')).toBeChecked())
    expect(select('B2')).toBeDisabled()
    expect(select('B1')).not.toBeDisabled()
  })

  it('checking a branch adds its first chef area; changing the select updates the value', async () => {
    render(<Wrapper />)
    await waitFor(() => expect(checkbox('B1')).toBeChecked())
    fireEvent.click(checkbox('B2'))
    await waitFor(() =>
      expect(formRef.getValues('chefAreas')).toEqual([
        { branch: 'b1', chefArea: 'ca1' },
        { branch: 'b2', chefArea: 'ca2' },
      ]),
    )
    await choose(select('B2'), 'Bếp ca3')
    await waitFor(() =>
      expect(formRef.getValues('chefAreas')).toEqual([
        { branch: 'b1', chefArea: 'ca1' },
        { branch: 'b2', chefArea: 'ca3' },
      ]),
    )
  })

  it('unchecking removes the branch; unchecking all shows the warning', async () => {
    render(<Wrapper />)
    await waitFor(() => expect(checkbox('B1')).toBeChecked())
    expect(screen.queryByText(dict.wizardChefAreaNoneWarning)).not.toBeInTheDocument()
    fireEvent.click(checkbox('B2'))
    await waitFor(() => expect(formRef.getValues('chefAreas')).toHaveLength(2))
    fireEvent.click(checkbox('B1'))
    await waitFor(() =>
      expect(formRef.getValues('chefAreas')).toEqual([{ branch: 'b2', chefArea: 'ca2' }]),
    )
    fireEvent.click(checkbox('B2'))
    await waitFor(() => expect(formRef.getValues('chefAreas')).toEqual([]))
    expect(screen.getByText(dict.wizardChefAreaNoneWarning)).toBeInTheDocument()
  })

  it('already initialized with nothing chosen: does not auto-check again', async () => {
    const onInitialized = vi.fn()
    render(<Wrapper initialized onInitialized={onInitialized} chefAreas={[]} />)
    expect(checkbox('B1')).not.toBeChecked()
    await new Promise((r) => setTimeout(r, 0))
    expect(formRef.getValues('chefAreas')).toEqual([])
    expect(onInitialized).not.toHaveBeenCalled()
    expect(screen.getByText(dict.wizardChefAreaNoneWarning)).toBeInTheDocument()
  })

  it('keeps an earlier selection when coming back to the step', () => {
    render(<Wrapper initialized chefAreas={[{ branch: 'b2', chefArea: 'ca3' }]} />)
    expect(checkbox('B1')).not.toBeChecked()
    expect(checkbox('B2')).toBeChecked()
    expect(select('B2')).toHaveTextContent('Bếp ca3')
  })

  it('creator without a branch: nothing checked, no error, still initialized', async () => {
    setUserBranch(undefined)
    const onInitialized = vi.fn()
    render(<Wrapper onInitialized={onInitialized} />)
    await waitFor(() => expect(onInitialized).toHaveBeenCalledTimes(1))
    expect(formRef.getValues('chefAreas')).toEqual([])
    expect(checkbox('B1')).not.toBeChecked()
  })

  it("creator's branch has no chef area: nothing checked, still initialized", async () => {
    setUserBranch('b3')
    const onInitialized = vi.fn()
    render(<Wrapper onInitialized={onInitialized} />)
    await waitFor(() => expect(onInitialized).toHaveBeenCalledTimes(1))
    expect(formRef.getValues('chefAreas')).toEqual([])
  })

  it('chef areas of one branch fail: that row offers retry, other rows still work', async () => {
    const refetch = vi.fn()
    chefAreaStates.b2 = { data: undefined, isLoading: false, isError: true, refetch }
    render(<Wrapper />)
    await waitFor(() => expect(checkbox('B1')).toBeChecked())
    expect(screen.getByText(dict.wizardChefAreaLoadError)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: dict.wizardChefAreaRetry }))
    expect(refetch).toHaveBeenCalled()
    expect(checkbox('B2')).toBeDisabled()
    fireEvent.click(checkbox('B1'))
    await waitFor(() => expect(formRef.getValues('chefAreas')).toEqual([]))
  })

  it('chef areas of a row loading: shows a placeholder and the row cannot be checked yet', () => {
    chefAreaStates.b2 = { data: undefined, isLoading: true, isError: false, refetch: vi.fn() }
    render(<Wrapper />)
    expect(checkbox('B2')).toBeDisabled()
    expect(screen.getAllByTestId('chef-area-row-loading')).toHaveLength(1)
  })

  it('branches loading: shows a placeholder for the whole step', () => {
    useBranchMock.mockReturnValue({ data: undefined, isLoading: true, isError: false, refetch: vi.fn() })
    render(<Wrapper />)
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(document.querySelector('[aria-busy="true"]')).toBeInTheDocument()
  })

  it('branches fail: shows an error with retry for the whole step', () => {
    const refetch = vi.fn()
    useBranchMock.mockReturnValue({ data: undefined, isLoading: false, isError: true, refetch })
    render(<Wrapper />)
    expect(screen.getByText(dict.wizardBranchesLoadError)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: dict.wizardChefAreaRetry }))
    expect(refetch).toHaveBeenCalled()
  })
})
