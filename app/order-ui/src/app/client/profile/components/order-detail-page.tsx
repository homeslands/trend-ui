import { useEffect, useState } from 'react'
import {
  Link,
  Navigate,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import moment from 'moment'
import { Clock, Coffee, FileText, Loader2, Receipt } from 'lucide-react'

import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui'
import {
  AccountPageHeader,
  AccountSection,
  EmptyState,
  KeyValueList,
  StatusPill,
  type PillTone,
} from '@/components/app/account'
import { CancelOrderDialog } from '@/components/app/dialog'
import { PointPaymentPayer } from '@/components/app/payment'
import { InvoiceTemplate } from '@/app/client/public-order-detail/components'
import {
  PaymentMethod,
  paymentStatus,
  publicFileURL,
  ROUTE,
  VOUCHER_TYPE,
} from '@/constants'
import {
  DESKTOP_ACCOUNT_QUERY,
  useExportPublicOrderInvoice,
  useMediaQuery,
  useOrderBySlug,
} from '@/hooks'
import { useUpdateOrderStore } from '@/stores'
import { OrderStatus, OrderTypeEnum } from '@/types'
import {
  calculateOrderItemDisplay,
  calculatePlacedOrderTotals,
  capitalizeFirstLetter,
  formatCurrency,
  formatCustomerName,
  getEditMinutesLeft,
  ORDER_STATUS_TONE,
  showToast,
} from '@/utils'

const PAYMENT_METHOD_KEY: Record<string, string> = {
  [PaymentMethod.BANK_TRANSFER]: 'paymentMethod.bankTransfer',
  [PaymentMethod.CASH]: 'paymentMethod.cash',
  [PaymentMethod.POINT]: 'paymentMethod.point',
  [PaymentMethod.CREDIT_CARD]: 'paymentMethod.creditCard',
}

const PAYMENT_TONE: Record<string, PillTone> = {
  [paymentStatus.PENDING]: 'warn',
  [paymentStatus.COMPLETED]: 'ok',
  [paymentStatus.CANCELLED]: 'danger',
}
const PAYMENT_LABEL: Record<string, string> = {
  [paymentStatus.PENDING]: 'paymentMethod.pending',
  [paymentStatus.COMPLETED]: 'paymentMethod.paid',
  [paymentStatus.CANCELLED]: 'paymentMethod.failed',
}

/** Link cũ `/history?order=…` (thông báo, trang thanh toán xong…) → `/profile/history/:slug` */
export function LegacyOrderRedirect() {
  const [searchParams] = useSearchParams()
  const slug = searchParams.get('order')
  return (
    <Navigate
      to={
        slug
          ? `${ROUTE.CLIENT_PROFILE_HISTORY}/${slug}`
          : ROUTE.CLIENT_PROFILE_HISTORY
      }
      replace
    />
  )
}

/** Chi tiết đơn của khách, trong khung Tài khoản (`/profile/history/:slug`) */
export default function OrderDetailPage() {
  const { t } = useTranslation(['menu'])
  const { t: tProfile } = useTranslation(['profile'])
  const { t: tToast } = useTranslation('toast')
  const navigate = useNavigate()
  const { slug = '' } = useParams()
  const isDesktop = useMediaQuery(DESKTOP_ACCOUNT_QUERY)
  const { setOrderItems } = useUpdateOrderStore()
  const { mutate: exportInvoice, isPending: isExporting } =
    useExportPublicOrderInvoice()
  const { data, isLoading } = useOrderBySlug(slug, {
    skipRetryOnClientError: true,
  })
  // đồng hồ cho "Còn N phút để sửa"
  const [now, setNow] = useState(() => moment())
  useEffect(() => {
    const id = setInterval(() => setNow(moment()), 30_000)
    return () => clearInterval(id)
  }, [])

  if (isLoading) {
    return (
      <div
        role="status"
        aria-label={tProfile('profile.account.orderDetail.title')}
        className="flex justify-center py-20"
      >
        <Loader2 className="h-8 w-8 animate-spin text-primary motion-reduce:animate-none" />
      </div>
    )
  }

  const order = data?.result
  if (!order) {
    return (
      <AccountSection>
        <EmptyState
          icon={<Receipt className="h-5 w-5" />}
          title={tProfile('profile.account.orderDetail.notFound')}
          hint={tProfile('profile.account.orderDetail.notFoundHint')}
          action={
            <Button asChild size="sm" variant="outline">
              <Link to={ROUTE.CLIENT_PROFILE_HISTORY}>
                {tProfile('profile.account.orderDetail.backToOrders')}
              </Link>
            </Button>
          }
        />
      </AccountSection>
    )
  }

  const voucher = order.voucher || null
  const displayItems = calculateOrderItemDisplay(
    order.orderItems ?? [],
    voucher,
  )
  const totals = calculatePlacedOrderTotals(
    displayItems,
    voucher,
    order.deliveryFee || 0,
    order.accumulatedPointsToUse || 0,
  )
  const isPending = order.status === OrderStatus.PENDING
  const minutesLeft = isPending ? getEditMinutesLeft(order.createdAt, now) : 0
  const code = `#${order.referenceNumber ?? order.slug.slice(-6)}`

  const handleUpdate = () => {
    setOrderItems(order)
    navigate(`${ROUTE.CLIENT_UPDATE_ORDER}/${order.slug}`)
  }
  const handleExport = () =>
    exportInvoice(order.slug, {
      onSuccess: () => showToast(tToast('toast.exportInvoiceSuccess')),
    })

  const pickup =
    order.type === OrderTypeEnum.AT_TABLE
      ? `${t('order.dineIn')} · ${t('order.tableNumber')} ${order.table?.name ?? ''}`
      : order.type === OrderTypeEnum.DELIVERY
        ? t('menu.delivery')
        : `${t('order.takeAway')} · ${order.timeLeftTakeOut === 0 ? t('menu.immediately') : `${order.timeLeftTakeOut} ${t('menu.minutes')}`}`

  // các dòng giá: chỉ hiện dòng khác 0
  type PriceRow = { label: string; value: number; sign: '' | '−' | '+' }
  const priceRows = (
    [
      {
        label: tProfile('profile.account.orderDetail.subtotal'),
        value: totals?.subTotalBeforeDiscount ?? 0,
        sign: '',
      },
      {
        label: tProfile('profile.account.orderDetail.promotion'),
        value: totals?.promotionDiscount ?? 0,
        sign: '−',
      },
      {
        label: tProfile('profile.account.orderDetail.voucher'),
        value: totals?.voucherDiscount ?? 0,
        sign: '−',
      },
      {
        label: tProfile('profile.account.orderDetail.points'),
        value: order.accumulatedPointsToUse || 0,
        sign: '−',
      },
      {
        label: tProfile('profile.account.orderDetail.deliveryFee'),
        value: order.deliveryFee || 0,
        sign: '+',
      },
      {
        label: tProfile('profile.account.orderDetail.autoDiscount'),
        value: order.loss || 0,
        sign: '−',
      },
    ] as PriceRow[]
  ).filter((r, i) => i === 0 || r.value > 0)

  const actions = (
    <>
      {isPending && (
        <Button
          type="button"
          onClick={() =>
            navigate(`${ROUTE.CLIENT_PAYMENT}?order=${order.slug}`)
          }
        >
          {tProfile('profile.account.orders.pay')}
        </Button>
      )}
      {isPending && minutesLeft > 0 && (
        <Button type="button" variant="outline" onClick={handleUpdate}>
          {tProfile('profile.account.orders.editOrder')}
        </Button>
      )}
      {isPending && (
        <CancelOrderDialog
          order={order}
          trigger={
            <Button
              type="button"
              variant="ghost"
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
            >
              {t('order.cancelOrder')}
            </Button>
          }
        />
      )}
    </>
  )

  const invoiceDialog = (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" size="sm" variant="outline" className="gap-1.5">
          <FileText className="h-4 w-4" aria-hidden="true" />
          {tProfile('profile.account.orderDetail.showInvoice')}
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[90vh] w-[calc(100vw-2rem)] max-w-[560px] flex-col gap-0 rounded-xl p-0">
        <DialogHeader className="border-b px-4 py-3 text-left">
          <DialogTitle>
            {tProfile('profile.account.orderDetail.invoice')}
          </DialogTitle>
        </DialogHeader>
        {/* phiếu in cần ~480px: hẹp (điện thoại) thì cuộn ngang chứ không cắt; dài thì cuộn dọc */}
        <div
          data-testid="invoice-scroll"
          className="min-h-0 flex-1 overflow-auto p-3"
        >
          <div className="mx-auto w-full min-w-[480px]">
            <InvoiceTemplate order={order} />
          </div>
        </div>
        <DialogFooter className="border-t px-4 py-3">
          <Button
            type="button"
            className="gap-1.5"
            disabled={isExporting}
            onClick={handleExport}
          >
            {isExporting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileText className="h-4 w-4" />
            )}
            {tProfile('profile.account.orderDetail.exportInvoice')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )

  return (
    <div className="flex flex-col gap-4">
      <AccountPageHeader
        title={tProfile('profile.account.orderDetail.heading', { code })}
      />
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {!isDesktop && (
            <span className="text-lg font-semibold tabular-nums">{code}</span>
          )}
          <StatusPill tone={ORDER_STATUS_TONE[order.status] ?? 'mute'}>
            {t(`order.${order.status}`)}
          </StatusPill>
          <span className="text-sm tabular-nums text-muted-foreground">
            {moment(order.createdAt).format('HH:mm DD/MM/YYYY')}
          </span>
        </div>
        {isPending && (
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        )}
        {minutesLeft > 0 && (
          <span className="inline-flex items-center gap-1 text-[13px] text-amber-700 dark:text-amber-300">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            {tProfile('profile.account.orders.editLeft', {
              count: minutesLeft,
            })}
          </span>
        )}
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-4">
          <AccountSection
            title={tProfile('profile.account.orderDetail.items', {
              count: order.orderItems?.length ?? 0,
            })}
          >
            <ul>
              {order.orderItems?.map((item) => {
                const display = displayItems.find((d) => d.slug === item.slug)
                const original = (item.variant.price || 0) * item.quantity
                const samePrice =
                  voucher?.type === VOUCHER_TYPE.SAME_PRICE_PRODUCT &&
                  voucher?.voucherProducts?.some(
                    (vp) => vp.product?.slug === item.variant.product.slug,
                  )
                const promo = (display?.promotionDiscount || 0) > 0
                const price = samePrice
                  ? (display?.finalPrice || 0) * item.quantity
                  : promo
                    ? (display?.priceAfterPromotion || 0) * item.quantity
                    : original
                return (
                  <li
                    key={item.slug}
                    className="divider-inset flex gap-3 px-4 py-3 [--divider-inset:76px]"
                  >
                    {item.variant.product.image ? (
                      <img
                        src={`${publicFileURL}/${item.variant.product.image}`}
                        alt=""
                        className="h-12 w-12 shrink-0 rounded-lg bg-muted object-cover"
                      />
                    ) : (
                      <span
                        className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"
                        aria-hidden="true"
                      >
                        <Coffee className="h-5 w-5" />
                      </span>
                    )}
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="break-words font-medium">
                        {item.variant.product.name}
                      </span>
                      <span className="text-[13px] text-muted-foreground">
                        {item.variant.size?.name
                          ? `${capitalizeFirstLetter(item.variant.size.name)} · `
                          : ''}
                        × {item.quantity}
                      </span>
                      {item.note && (
                        <span className="text-[13px] italic text-muted-foreground">
                          {tProfile('profile.account.orderDetail.itemNote', {
                            note: item.note,
                          })}
                        </span>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-col items-end">
                      {(samePrice || promo) && (
                        <span className="text-[13px] tabular-nums text-muted-foreground line-through">
                          {formatCurrency(original)}
                        </span>
                      )}
                      <span className="font-semibold tabular-nums">
                        {formatCurrency(price)}
                      </span>
                    </div>
                  </li>
                )
              })}
            </ul>
          </AccountSection>

          <AccountSection
            title={tProfile('profile.account.orderDetail.pickup')}
          >
            <KeyValueList
              items={[
                { label: t('order.orderType'), value: pickup },
                ...(order.type === OrderTypeEnum.DELIVERY
                  ? [
                      {
                        label: t('order.deliveryAddress'),
                        value: order.deliveryTo?.formattedAddress,
                      },
                      {
                        label: t('order.deliveryPhone'),
                        value: order.deliveryPhone,
                      },
                    ]
                  : []),
                {
                  label: tProfile('profile.account.orderDetail.note'),
                  value: order.description,
                },
                {
                  label: tProfile('profile.account.orderDetail.customer'),
                  value: [
                    formatCustomerName(order.owner),
                    order.owner?.phonenumber,
                  ]
                    .filter(Boolean)
                    .join(' · '),
                },
              ]}
            />
          </AccountSection>
        </div>

        <div className="flex flex-col gap-4">
          <AccountSection
            title={tProfile('profile.account.orderDetail.payment')}
            // hoá đơn mở trong dialog: không thêm khối vào bố cục hai cột
            action={order.status === OrderStatus.PAID && invoiceDialog}
          >
            <div className="flex flex-wrap items-center gap-2 px-4 py-3">
              {order.payment ? (
                <>
                  <span className="font-medium">
                    {t(
                      PAYMENT_METHOD_KEY[order.payment.paymentMethod] ??
                        'paymentMethod.title',
                    )}
                  </span>
                  {/* cùng kiểu nhãn với trạng thái đơn ở đầu trang */}
                  <StatusPill
                    tone={PAYMENT_TONE[order.payment.statusCode] ?? 'warn'}
                  >
                    {t(
                      PAYMENT_LABEL[order.payment.statusCode] ??
                        'paymentMethod.pending',
                    )}
                  </StatusPill>
                  {order.payment.paymentMethod === PaymentMethod.POINT && (
                    <div className="w-full text-sm">
                      <PointPaymentPayer
                        payment={order.payment}
                        ownerSlug={order.owner?.slug}
                      />
                    </div>
                  )}
                  {order.payment.transactionId && (
                    <span className="w-full break-all text-[13px] text-muted-foreground">
                      {tProfile('profile.account.orderDetail.transactionId', {
                        id: order.payment.transactionId,
                      })}
                    </span>
                  )}
                </>
              ) : (
                <StatusPill tone="warn">
                  {tProfile('profile.account.orderDetail.notPaid')}
                </StatusPill>
              )}
            </div>
            <dl>
              {priceRows.map((r) => (
                <div
                  key={r.label}
                  className="divider-inset flex items-center justify-between gap-3 px-4 py-2 text-sm"
                >
                  <dt className="text-muted-foreground">{r.label}</dt>
                  <dd className="tabular-nums">
                    {r.sign}
                    {formatCurrency(r.value)}
                  </dd>
                </div>
              ))}
              <div className="divider-inset flex items-center justify-between gap-3 px-4 py-3">
                <dt className="font-semibold">
                  {tProfile('profile.account.orderDetail.total')}
                </dt>
                <dd className="text-xl font-bold tabular-nums text-primary">
                  {formatCurrency(order.subtotal || 0)}
                </dd>
              </div>
            </dl>
          </AccountSection>
        </div>
      </div>
    </div>
  )
}
