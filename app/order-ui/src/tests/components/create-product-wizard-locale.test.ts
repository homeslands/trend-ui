import { describe, it, expect } from 'vitest'
import vi from '@/locales/vi/product.json'
import en from '@/locales/en/product.json'

const KEYS = [
  'wizardCatalog', 'wizardCatalogRequired', 'wizardCostPriceMin',
  'wizardCostPriceRequiredForGift', 'wizardDescription', 'wizardDescriptionPlaceholder',
  'wizardIsCombo', 'wizardIsCustomPrice', 'wizardIsGift', 'wizardIsLimit',
  'wizardIsLimitHint', 'wizardIsNew', 'wizardIsTopSell', 'wizardMoreOptions',
  'wizardMoreOptionsNone', 'wizardMoreOptionsOn', 'wizardName', 'wizardNameMax',
  'wizardNamePlaceholder', 'wizardNameRequired', 'wizardPriceMin', 'wizardPriceRequired',
  'wizardSizeDuplicate', 'wizardSizeRequired', 'wizardVariantsRequired',
  'wizardAddSize', 'wizardCostPriceLabel', 'wizardPriceLabel', 'wizardRemoveSize',
  'wizardSinglePreselected', 'wizardSingleSizeHint', 'wizardSizeColumn', 'wizardSizesAllUsed',
  'wizardSizesEmpty', 'wizardSizesLoadError', 'wizardSizesRetry',
  'wizardStepInfo', 'wizardStepPrice', 'wizardStepImages', 'wizardStepReview', 'wizardStepJump',
  'wizardCancel', 'wizardBack', 'wizardNext', 'wizardSkip', 'wizardSubmit',
  'wizardImagesDrop', 'wizardImagesDropHint', 'wizardImagesFull', 'wizardImagesEmpty',
  'wizardImagesCount', 'wizardImageMain', 'wizardImageMakeMain', 'wizardImageMakeMainAria',
  'wizardImageRemove', 'wizardImageRemoveAria', 'wizardImageRejectedTitle',
  'wizardImageRejectedType', 'wizardImageRejectedSize', 'wizardImageRejectedLimit',
  'wizardImageRejectedDismiss', 'wizardReviewEdit', 'wizardReviewEditAria', 'wizardReviewOptions',
  'wizardReviewSize', 'wizardReviewCost', 'wizardReviewImages', 'wizardReviewNoImages',
  'wizardTitle', 'wizardDialogDescription', 'wizardDiscardTitle', 'wizardDiscardDescription', 'wizardDiscardContinue', 'wizardDiscardConfirm', 'wizardJobProduct', 'wizardJobVariants',
  'wizardJobImages', 'wizardJobImagesHint', 'wizardJobFailed', 'wizardJobStatusPending',
  'wizardJobStatusRunning', 'wizardJobStatusDone', 'wizardJobStatusFailed', 'wizardRunningHint',
  'wizardVariantsFailedNotice', 'wizardImagesFailedNotice', 'wizardDeleteFailed',
  'wizardNoPriceWarning', 'wizardRetry', 'wizardDeleteCreated', 'wizardCloseAddImagesLater',
  'wizardClose', 'wizardNameExists', 'wizardDoneTitle', 'wizardDoneSize', 'wizardDoneImages',
  'wizardViewProduct', 'wizardCreateAnother',
  'wizardImagesNotAllowed', 'wizardImagesForbiddenNotice',
  'wizardJobVariants_one', 'wizardJobImages_one', 'wizardDoneImages_one',
  'wizardSingleCostHint',
  'wizardChefAreaRequired', 'wizardChefAreaSellColumn', 'wizardChefAreaColumn',
  'wizardChefAreaSellAt', 'wizardChefAreaSelectAria', 'wizardChefAreaPlaceholder',
  'wizardChefAreaEmpty', 'wizardChefAreaLoadError', 'wizardChefAreaRetry',
  'wizardChefAreaNoneWarning', 'wizardBranchesLoadError', 'wizardBranchesEmpty',
  'wizardStepChefArea', 'wizardChefAreaPair', 'wizardReviewNoChefArea', 'wizardJobChefAreas',
  'wizardJobChefAreas_one', 'wizardChefAreasFailedNotice', 'wizardCloseAssignChefAreaLater',
  'wizardDoneChefAreas', 'wizardChefAreasFailedWithImagesNotice',
  'wizardChefAreasFailedWithImagesNotice_one',
]

describe('create product wizard locale keys', () => {
  it.each([['vi', vi], ['en', en]] as const)('%s has every wizard key under product', (_l, json) => {
    const product = (json as unknown as { product: Record<string, string> }).product
    for (const k of KEYS) expect(product[k], k).toBeTruthy()
  })
  it.each([['vi', vi], ['en', en]] as const)('%s chef area copy', (_l, json) => {
    const product = (json as unknown as { product: Record<string, string> }).product
    expect(product.wizardChefAreaSellAt).not.toMatch(/chi nhánh|branch/i)
    expect(product.wizardDialogDescription).toMatch(/khu bếp|chef area/i)
  })
  it('vi and en wizard key sets match', () => {
    const pick = (j: unknown) => Object.keys((j as { product: object }).product).filter((k) => k.startsWith('wizard')).sort()
    expect(pick(vi)).toEqual(pick(en))
  })
})
