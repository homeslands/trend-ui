import toast from 'react-hot-toast'
import i18next from 'i18next'
import moment from 'moment'

import { extractMenuDates } from './menu-sync'

// Map error codes from JSON to corresponding toast messages
const errorCodes: { [key: number]: string } = {
  409: 'toast.conflict',
  1: 'toast.invalidQuery',
  429: 'toast.tooManyRequests',
  401: 'toast.unauthorized',
  403: 'toast.forbidden',
  119009: 'toast.forgotPasswordTokenExists',
  119010: 'toast.invalidCredentials',
  119014: 'toast.invalidDob',
  11000: 'toast.branchRequired',
  131007: 'toast.orderItemNotFound',
  1041: 'toast.createTrackingFailed',
  1042: 'toast.unloggedIn',
  101000: 'toast.ownerNotFound',
  101001: 'toast.orderNotFound',
  // Module `accumulated-point` có mã "Order not found" RIÊNG (159011) bên cạnh
  // 101001 của module `order`. Cả hai cùng nghĩa nên dùng chung một bản dịch.
  // Khách gọi tới được: `POST /accumulated-point/order/:slug/apply-points` với
  // slug đơn không tồn tại ⇒ 400/159011. Thiếu dòng này thì `showErrorToast`
  // rơi về `serverMessage` và hiện tiếng Anh "Order not found". Lỗ có từ trước,
  // bổ sung 11/11/2026 khi rà mã lỗi của bước 2.15.
  159011: 'toast.orderNotFound',
  101002: 'toast.orderStatusInvalid',
  101003: 'toast.requestQuantityExcessCurrentQuantity',
  101004: 'toast.orderSlugInvalid',
  101005: 'toast.subtotalNotValid',
  101006: 'toast.orderTypeInvalid',
  101007: 'toast.createOrderError',
  101008: 'toast.orderIdInvalid',
  101009: 'toast.orderInvalid',
  103000: 'toast.acbConnectorConfigNotFound',
  103001: 'toast.xOwnerNumberInvalid',
  103002: 'toast.xOwnerTypeInvalid',
  103003: 'toast.xProviderIdInvalid',
  103004: 'toast.beneficiaryNameInvalid',
  103005: 'toast.virtualAccountPrefixInvalid',
  103006: 'toast.xServiceInvalid',
  103007: 'toast.acbConnectorConfigExist',
  103008: 'toast.getAcbTokenFail',
  103009: 'toast.initiateQrCodeFail',
  107000: 'toast.invalidCatalogName',
  107001: 'toast.catalogExists',
  107002: 'toast.catalogNotFound',
  107003: 'toast.deleteCatalogError',
  109000: 'toast.exportDatabaseError',
  109001: 'toast.uploadDatabaseError',
  111000: 'toast.createInvoiceError',
  113000: 'toast.menuItemNotFound',
  113001: 'toast.menuItemExist',
  115000: 'toast.productNotFound',
  115001: 'toast.productNameExist',
  115002: 'toast.productNameRequired',
  115003: 'toast.productLimitRequired',
  115004: 'toast.productActiveRequired',
  115005: 'toast.productNotFoundInTodayMenu',
  117001: 'toast.invalidDay',
  117002: 'toast.menuNotFound',
  117003: 'toast.templateExist',
  119000: 'toast.invalidPhoneNumber',
  119001: 'toast.invalidPassword',
  119002: 'toast.invalidFirstName',
  119003: 'toast.invalidLastName',
  119004: 'toast.invalidUserId',
  119005: 'toast.userExists',
  119007: 'toast.invalidOldPassword',
  119008: 'toast.forgotTokenExpired',
  119017: 'toast.emailTokenExists',
  119016: 'toast.emailAlreadyExists',
  119018: 'toast.emailTokenNotFound',
  119019: 'toast.emailTokenExpired',
  119020: 'toast.errorWhenConfirmEmailVerification',
  119021: 'toast.emailAlreadyExists',
  119022: 'toast.invalidEmail',
  119027: 'toast.verifyPhoneNumberTokenExists',
  119030: 'toast.verifyPhoneNumberTokenNotFound',
  119033: 'toast.accountDisabled',
  119038: 'toast.forgotPasswordTokenNotExists',
  119035: 'toast.userPhoneNumberNotVerified',
  119028: 'toast.sendOtpFailed',
  119041: 'toast.phoneNumberAlreadyExists',
  119046: 'toast.registerOtpAlreadySent',
  119047: 'toast.registerOtpNotFound',
  119048: 'toast.registerOtpExpired',
  119049: 'toast.registerOtpInvalid',
  119050: 'toast.registerOtpResendTooSoon',
  119051: 'toast.registerOtpMaxAttempts',
  121000: 'toast.fileNotFound',
  123000: 'toast.paymentQueryInvalid',
  123001: 'toast.paymentMethodInvalid',
  123002: 'toast.paymentNotFound',
  123003: 'toast.transactionNotFound',
  123008: 'toast.orderAlreadyHasPayment',
  123010: 'toast.creditCardTransactionIdRequired',
  125000: 'toast.tableNameExist',
  125001: 'toast.tableNotFound',
  125002: 'toast.tableDoNotHaveLocation',
  125003: 'toast.locationNotFound',
  125004: 'toast.locationAssigned',
  127000: 'toast.variantNotFound',
  127001: 'toast.variantDoesExist',
  129000: 'toast.waitForCurrentShipmentCompleted',
  129001: 'toast.orderTakeOutCannotUseRobot',
  129002: 'toast.ordersMustBelongToOneTable',
  129003: 'toast.invalidDataCreateTrackingOrderItem',
  129004: 'toast.trackingNotFound',
  129005: 'toast.createTrackingError',
  131000: 'toast.orderItemNotBelongToAnyOrder',
  131001: 'toast.requestOrderItemGreaterOrderItemQuantity',
  131002: 'toast.allOrderItemMustBelongToAOrder',
  133000: 'toast.mustAddWorkflowForBranch',
  133001: 'toast.workflowNotFound',
  133002: 'toast.workflowDoesExist',
  133003: 'toast.branchHaveAWorkflow',
  135000: 'toast.robotBusy',
  135001: 'toast.getRobotDataFailed',
  135002: 'toast.runWorkflowFromRobotApiFailed',
  135003: 'toast.getLocationFromRobotApiFailed',
  135501: 'toast.sizeNotFound',
  135502: 'toast.sizeNameDoesExist',
  135503: 'toast.mustChangeSizeOfVariantsBeforeDelete',
  137000: 'toast.userNotFound',
  137003: 'toast.languageNotFound',
  137006: 'toast.cannotAssignCustomerRole',
  139000: 'toast.roleNotFound',
  140000: 'toast.systemConfigKeyInvalid',
  140001: 'toast.systemConfigValueInvalid',
  140002: 'toast.systemConfigNotFound',
  140003: 'toast.createSystemConfigError',
  140004: 'toast.systemConfigQueryInvalid',
  140005: 'toast.systemConfigInvalid',
  143202: 'toast.newRevenueNotFound',
  143407: 'toast.voucherAlreadyUsed',
  143417: 'toast.voucherHasOrder',
  143421: 'toast.productNotAppliedToVoucher',
  143422: 'toast.voucherProductNotApplicable',
  143424: 'toast.allProductMustBeAppliedToVoucher',
  143425: 'toast.atLeastOneProductMustBeAppliedToVoucher',
  143426: 'toast.voucherExpired',
  143428: 'toast.mustVerifyIdentityToUseVoucher',
  143429: 'toast.voucherPaymentMethodAlreadyExists',
  143431: 'toast.voucherPaymentMethodValidationError',
  143435: 'toast.requireVerificationForUserGroup',
  143443: 'toast.voucherNotAssignedToUser',
  143444: 'toast.verificationIdentityMustBeTrueIfCustomerTypeIsPerson',
  143446: 'toast.assignedUserRequired',
  // Error data duplicate product and branch in product chef area
  154501: 'toast.duplicateProductAndBranch',
  158116: 'toast.voucherPaymentMethodInvalid',

  // client error
  1000: 'toast.voucherNotFound',
  1001: 'toast.minOrderNotMet',
  1002: 'toast.voucherExpired',
  1003: 'toast.voucherNotValid',
  1004: 'toast.minOrderValueNotMet',
  1005: 'toast.giftCardValidationError',
  1006: 'toast.giftCardUpdated',
  105000: 'toast.invalidBranchAddress',
  105001: 'toast.invalidBranchName',
  105002: 'toast.branchNotFound',
  105003: 'toast.invalidBranchSlug',
  105004: 'toast.errorWhenDeleteBranch',
  113002: 'toast.updateMenuItemError',
  113003: 'toast.invalidAction',
  115006: 'toast.createManyProductsFailed',
  121001: 'toast.fileSizeExceedsLimitAllowed',
  121002: 'toast.numberOfFilesExceedLimitAllowed',
  121003: 'toast.limitUnexpectedFile',
  121004: 'toast.limitPartCount',
  121005: 'toast.limitFieldKey',
  121006: 'toast.limitFieldCount',
  121007: 'toast.limitFieldValue',
  121008: 'toast.multerError',
  121009: 'toast.errorWhenUploadFile',
  121010: 'toast.mustExcelFile',
  121011: 'toast.excelFileWrongHeader',
  125005: 'toast.createTableFailed',
  125006: 'toast.invalidTableName',
  125007: 'toast.updateTableFailed',
  125008: 'toast.deleteTableFailed',
  125009: 'toast.fromNumberMustLessOrEqualToNumber',
  131004: 'toast.createOrderItemError',
  131005: 'toast.deleteOrderItemError',
  131006: 'toast.updateOrderItemError',
  137001: 'toast.errorCreateUser',
  137002: 'toast.cannotUpdateCustomerRole',
  139501: 'toast.productAnalysisNotFound',
  143001: 'toast.createBranchRevenueError',
  143002: 'toast.refreshBranchRevenueError',
  143003: 'toast.duplicateBranchRevenue',
  143004: 'toast.cannotRefreshBranchRevenue',
  143201: 'toast.createRevenueError',
  143203: 'toast.duplicateRevenue',
  143204: 'toast.cannotRefreshRevenue',
  143205: 'toast.startDateNotEmpty',
  143206: 'toast.endDateNotEmpty',
  143207: 'toast.startDateOnlySmallerOrEqualEndDate',
  143208: 'toast.updateRevenueError',
  143401: 'toast.voucherNotFound',
  143402: 'toast.duplicateVoucherCode',
  143403: 'toast.findAllVoucherFailed',
  143404: 'toast.findOneVoucherFailed',
  143405: 'toast.updateVoucherFailed',
  143406: 'toast.deleteVoucherFailed',
  143408: 'toast.voucherNotActive',
  143409: 'toast.orderValueLessThanMinOrderValue',
  143410: 'toast.voucherNoRemainingUsage',
  150000: 'toast.staticPageKeyInvalid',
  150001: 'toast.staticPageContentInvalid',
  150002: 'toast.staticPageTitleInvalid',
  150003: 'toast.staticPageKeyExists',
  150004: 'toast.staticPageNotFound',
  150501: 'toast.promotionNotFound',
  150502: 'toast.denyDeletePromotion',
  150503: 'toast.errorGetMenuItemByPromotion',
  150504: 'toast.errorUpdatePromotion',
  150505: 'toast.promotionAppliedCannotUpdateBranch',
  150506: 'toast.promotionAppliedCannotUpdateTime',
  150507: 'toast.promotionAppliedCannotUpdateStartTime',
  150508: 'toast.updateEndTimeMustBeGreaterToday',
  150509: 'toast.promotionExpiredCannotUpdateTime',
  150510: 'toast.endTimeGreaterOrEqualStartTime',
  150511: 'toast.endTimeGreaterOrEqualToday',
  150512: 'toast.promotionAppliedCannotDelete',
  150513: 'toast.errorValidatePromotion',
  151001: 'toast.applicablePromotionNotFound',
  151002: 'toast.errorDeleteApplicablePromotion',
  151003: 'toast.errorCreateApplicablePromotion',
  151004: 'toast.applicablePromotionExists',
  151005: 'toast.errorGetMenuItemByApplicablePromotion',
  151006: 'toast.mustHavePromotionAndApplicableSlug',
  152001: 'toast.bannerNotFound',
  152002: 'toast.createBannerFailed',
  152003: 'toast.updateBannerFailed',
  153001: 'toast.permissionExists',
  154002: 'toast.chefAreaProductExists',
  154504: 'toast.chefOrderItemsNotCompleted',
  101010: 'toast.invalidOrderOwner',
  101011: 'toast.invalidOrderApproval',
  101012: 'toast.invalidOrderItems',
  101013: 'toast.updateOrderError',
  101014: 'toast.invalidOrderSlug',
  101015: 'toast.invalidVoucherSlug',
  101019: 'toast.invalidTableSlug',
  101020: 'toast.invalidVoucherSlug',
  155004: 'toast.onlyUpdateChefOrderItemStatusWhenChefOrderStatusIsAccepted',
  103010: 'toast.acbConnectorConfigCreationFailed',
  103011: 'toast.acbConnectorConfigUpdateFailed',
  105005: 'toast.errorWhenUpdateBranch',
  105006: 'toast.errorWhenCreateBranch',
  113004: 'toast.menuItemIsLocked',
  113005: 'toast.updateCurrentStockMustLargerOrEqualExistedCurrentStock',
  113006: 'toast.productNotBelongToAnyChefAreaOfThisBranch',
  113007: 'toast.menuSlugInvalid',
  113008: 'toast.menuItemSlugsInvalid',
  113009: 'toast.menuItemLockStatusInvalid',
  113010: 'toast.menuItemsNotInMenu',
  113011: 'toast.lockMenuItemsFailed',
  113012: 'toast.deleteMenuItemsFailed',
  115007: 'toast.defaultQuantityRequired',
  115008: 'toast.productNotLimit',
  115009: 'toast.duplicateProductName',
  117004: 'toast.createMenuFailed',
  117005: 'toast.updateMenuFailed',
  117007: 'toast.menuDateExist',
  117008: 'toast.targetMenuExist',
  117009: 'toast.duplicateTargetDate',
  117010: 'toast.targetDateInPast',
  117011: 'toast.sourceAndTargetMenuSame',
  117012: 'toast.menuNotSameBranch',
  117013: 'toast.cloneMenuFailed',
  117014: 'toast.copyMenuItemsFailed',
  117015: 'toast.invalidTargetDates',
  117016: 'toast.invalidSourceMenuSlug',
  117017: 'toast.invalidCloneMenuOption',
  117018: 'toast.restoreMenuFailed',
  123004: 'toast.onlyBankTransferCanExport',
  125010: 'toast.errorWhenUpdateStatusTableInScheduler',
  139001: 'toast.roleCreateFailed',
  139002: 'toast.roleUpdateFailed',
  139003: 'toast.roleRemoveFailed',
  139502: 'toast.canNotRefreshProductAnalysisManuallyFrom0hTo2h',
  143008: 'toast.branchSlugIsNotEmpty',
  143209: 'toast.exportBranchRevenueError',
  143210: 'toast.startDateAndEndDateMustBeProvided',
  143211: 'toast.noOrdersFoundInRangeTime',
  143212: 'toast.numberOfOrdersNotMatch',
  143415: 'toast.duplicateVoucherTitle',
  151007: 'toast.errorWhenHandleDataToDeleteApplicablePromotion',
  153002: 'toast.permissionCreateFailed',
  153003: 'toast.permissionRemoveFailed',
  153501: 'toast.chefAreaNotFound',
  153502: 'toast.notFoundAnyChefAreasInThisBranch',
  154001: 'toast.productChefAreaNotFound',
  154003: 'toast.errorWhenCreateManyProductChefAreas',
  154502: 'toast.chefOrdersAlreadyExistFromThisOrder',
  154503: 'toast.chefOrderNotFound',
  154505: 'toast.chefOrderStatusCanNotChangeToPending',
  154506: 'toast.errorWhenUpdateStatusToCompletedForChefOrder',
  154507: 'toast.startDateCanNotBeEmpty',
  154508: 'toast.endDateCanNotBeEmpty',
  154509: 'toast.productNotBelongToAnyChefArea',
  155501: 'toast.notificationNotFound',
  155503: 'toast.receiverNotFound',
  156001: 'toast.authorityNotFound',
  156002: 'toast.authorityUpdateFailed',
  156003: 'toast.authorityDeleteFailed',
  1010010: 'toast.invalidOrderOwner',
  1010011: 'toast.invalidOrderApproval',
  1010012: 'toast.invalidOrderItems',
  1010013: 'toast.updateOrderError',
  1010014: 'toast.invalidOrderSlug',
  1010015: 'toast.requestQuantityMustOtherInfinity',
  1010016: 'toast.errorWhenCreateChefOrdersFromOrder',
  1010019: 'toast.invalidTableSlug',
  1010020: 'toast.invalidVoucherSlug',
  1010021: 'toast.orderIsNotPending',
  1010033: 'toast.requireCustomPrice',
  1010036: 'toast.invalidCustomQuantity',
  1010037: 'toast.cannotAddItemToAnOrderContainsCustomPriceProduct',
  1010039: 'toast.orderCannotBeCompleted',
  115010: 'toast.productHasRelation',
  123005: 'toast.initiatePublicPaymentDenied',
  143411: 'toast.userMustBeCustomer',
  143412: 'toast.validateVoucherUsageFailed',
  143413: 'toast.invalidVoucherType',
  143414: 'toast.invalidNumberOfUsagePerUser',
  143416: 'toast.mustVerifyIdentityToUseVoucher',
  143434: 'toast.userNotInUserGroupToApplyVoucher',
  143437: 'toast.cannotUpdateAppliedVoucherForUserGroup',
  154510: 'toast.printerIpEmpty',
  154511: 'toast.printerPortEmpty',
  154512: 'toast.printerConnectError',
  154513: 'toast.printerWriteError',
  154514: 'toast.chefOrderMustBeAccepted',
  157001: 'toast.voucherGroupNotFound',
  157002: 'toast.voucherGroupAlreadyExists',
  // Gift card error codes
  158205: 'toast.insufficientBalance',
  158402: 'toast.giftCardNotFound',
  158404: 'toast.errorWhenRemoveGiftCard',
  158406: 'toast.errorWhenUseGiftCard',
  158408: 'toast.giftCardExpired',
  158409: 'toast.giftCardAlreadyUsed',
  159008: 'toast.featureOnlyForRegisteredCustomer',
  159601: 'toast.voucherForUserGroupAlreadyExists',
  159605: 'toast.cannotApplyPublicVoucherToUserGroup',
  159016: 'toast.loyaltyPointAlreadyReserved',
  159017: 'toast.userGroupMemberNotFound',
  159203: 'toast.accountDisabled',
  159305: 'toast.branchConfigNotFound',
  // User error code
  119006: 'toast.userNotFound',
  159706: 'toast.exceedMaxBalance',
  159707: 'toast.userBalanceExceedMaximum',
  159704: 'toast.policyValueMustBeInteger',
  159802: 'toast.membershipCardCodeRequired',
  159908: 'toast.campaignDurationRequiredWhenHasNoEndDate',
  159901: 'toast.campaignNotFound',
  159902: 'toast.campaignVoucherGroupNotFound',
  159903: 'toast.campaignProductNotFound',
  159906: 'toast.campaignInvalidDateRange',
  159907: 'toast.campaignInvalidStatusTransition',
  159909: 'toast.campaignHasVouchers',
  159910: 'toast.campaignTemplateRequiredForType',
  159911: 'toast.campaignTemplateTypeMismatch',
  159912: 'toast.campaignGiftNotYetSupported',
  159914: 'toast.campaignBirthdayAlreadyRunningInPeriod',
  159917: 'toast.campaignNewUserAlreadyRunningInPeriod',
  159805: 'toast.membershipCardAlreadyExists',
  // Tu buoc 2.5 the thanh vien do `shared-user` giu, nen bon ma nay di
  // nguyen tu do ra UI thay vi bi `trend` dich het ve 159805. Truoc 2.5
  // chung chua bao gio toi UI nen chua co cau dich.
  159801: 'toast.membershipCardNotFound',
  159803: 'toast.userAlreadyHasAMembershipCard',
  159807: 'toast.membershipCardCodeAlreadyExists',
  159808: 'toast.membershipCardExpired',
  159806: 'toast.errorWhenDeleteMembershipCard',
  159809: 'toast.errorWhenCreateMembershipCards',
  159804: 'toast.userSlugRequired',
  159810: 'toast.membershipCardUserIsNotTheOrderOwner',
  158006: 'toast.cardPointAlreadyExists',
  158007: 'toast.cardTitleAlreadyExists',
  160201: 'toast.qrTokenIsInvalidOrExpired',
  160206: 'toast.pointQrNotFound',
  160207: 'toast.pointQrAlreadyPaid',
  160208: 'toast.pointQrCancelled',
  160209: 'toast.pointQrOrderNotPayable',
  160210: 'toast.pointQrDataRequired',
  160211: 'toast.pointQrCreateFailed',
  160212: 'toast.pointQrDataInvalid',
  160213: 'toast.pointQrDataMismatch',
  160301: 'toast.registerBlockedAfterDeletion',
  160108: 'toast.printerConnectorAlreadyExistsInThisBranch',
  // `trend` khong goi duoc `shared-user` (HTTP 503 - sai lech D9). Ma chung
  // cua moi loi nay tu buoc 2.4, khai song doi voi `terminal-ui`.
  162001: 'toast.sharedUserUnavailable',
  // O tim SDT khop qua 500 nguoi o `shared-user` (buoc 7.2,
  // search-by-phonenumber). `trend` tra 400 ma nay thay vi cat bot danh
  // sach - UI phai noi "tim hep lai", khong de nguoi dung tuong "khong co ai".
  137007: 'toast.phonenumberSearchTooBroad',
  // Khoang sinh nhat khop qua 5000 nguoi o `shared-user` (buoc 8.2,
  // by-birthday). `trend` tra 400 ma nay o `GET /user` / `GET /user/export`
  // thay vi cat bot - UI phai noi "chon khoang ngan hon", khong noi "khong co ai".
  137008: 'toast.birthdaySearchTooBroad',
}

export function showToast(message: string) {
  toast.success(i18next.t(message, { ns: 'toast' }))
}

/**
 * Hiện lỗi theo mã nghiệp vụ server trả về.
 *
 * `serverMessage` là trường `message` trong body lỗi. Nó được dùng khi mã chưa
 * có trong `errorCodes`: body lỗi LUÔN kèm sẵn lý do, nên hiện "Yêu cầu thất
 * bại" trong tình huống đó là tự vứt đi thông tin mình đang cầm — người dùng
 * không biết chuyện gì xảy ra, còn lập trình viên phải cắm log mới lần ra được
 * mã nào đang thiếu.
 *
 * Bản dịch vẫn được ưu tiên: `serverMessage` thường là tiếng Anh và mang giọng
 * kỹ thuật, chỉ dùng khi không còn gì tốt hơn.
 */
/** Số điện thoại bị khoá đăng ký lại sau khi xoá tài khoản (TRE-484). */
export const REGISTER_BLOCKED_AFTER_DELETION = 160301

/** Mốc hết khoá trong message của BE, dạng "...until 02/11/2026 08:32". */
const BLOCKED_UNTIL_PATTERN = /(\d{1,2}\/\d{1,2}\/\d{4}(?:[ ,]+\d{1,2}:\d{2})?)/

export function extractBlockedUntilDate(serverMessage?: string): string | undefined {
  return serverMessage?.match(BLOCKED_UNTIL_PATTERN)?.[1]
}

/** Mã lỗi menu mà BE kèm danh sách ngày (YYYY-MM-DD) trong message. */
const MENU_DATES_MESSAGE_KEYS: { [key: number]: string } = {
  117007: 'toast.menuDateExistWithDates',
  117008: 'toast.targetMenuExistWithDates',
  117010: 'toast.targetDateInPastWithDates',
}

/**
 * Câu lỗi cần dữ liệu nằm trong message của BE thay vì một chuỗi dịch cố định.
 * 160301 kèm mốc hết khoá — bỏ mốc đó đi thì khách không biết bao giờ đăng ký lại được,
 * mà giữ nguyên message của BE thì khách Việt đọc câu tiếng Anh.
 */
export function getDynamicErrorMessage(
  code: number,
  serverMessage?: string,
): string | undefined {
  const menuDatesKey = MENU_DATES_MESSAGE_KEYS[code]
  if (menuDatesKey) {
    const dates = extractMenuDates(serverMessage).map((d) => moment(d).format('DD/MM'))
    return dates.length
      ? i18next.t(menuDatesKey, { ns: 'toast', dates: dates.join(', ') })
      : undefined
  }
  if (code !== REGISTER_BLOCKED_AFTER_DELETION) return undefined
  const until = extractBlockedUntilDate(serverMessage)
  return until
    ? i18next.t('toast.registerBlockedAfterDeletionUntil', { ns: 'toast', date: until })
    : i18next.t('toast.registerBlockedAfterDeletion', { ns: 'toast' })
}

export function showErrorToast(code: number, serverMessage?: string) {
  const dynamicMessage = getDynamicErrorMessage(code, serverMessage)
  if (dynamicMessage) {
    toast.error(dynamicMessage)
    return
  }

  const messageKey = errorCodes[code]
  if (messageKey) {
    toast.error(i18next.t(messageKey, { ns: 'toast' }))
    return
  }

  if (serverMessage?.trim()) {
    toast.error(serverMessage.trim())
    return
  }

  toast.error(i18next.t('toast.requestFailed', { ns: 'toast' }))
}

/** Key dịch của một mã lỗi nghiệp vụ, cho nơi hiện lỗi ngay trên trang thay vì toast. */
export function getErrorMessageKey(code: number | undefined): string | undefined {
  return code == null ? undefined : errorCodes[code]
}

export function useErrorToast(code: number) {
  const messageKey = errorCodes[code] || 'toast.requestFailed'
  toast.error(i18next.t(messageKey, { ns: 'toast' }))
}

export function showErrorToastMessage(message: string) {
  toast.error(i18next.t(message, { ns: 'toast' }))
}

/**
 * Hiện lỗi từ một chuỗi ĐÃ dịch sẵn.
 *
 * Khác `showErrorToastMessage` ở chỗ không dịch lại: dùng cho những nơi đã gọi
 * `t()` rồi, ví dụ `getVoucherErrorMessage` trong các sheet voucher — nó ghép
 * biến vào câu (tên khung giờ, số tiền tối thiểu) nên phải dịch tại chỗ.
 * Đẩy chuỗi đã dịch qua `i18next.t` lần nữa là dựa vào việc i18next trả lại
 * nguyên văn khi không tìm thấy khoá — chạy được nhưng do may, không do đúng.
 */
export function showErrorToastText(text: string) {
  if (!text?.trim()) return
  toast.error(text.trim())
}
