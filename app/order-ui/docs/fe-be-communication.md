# Giao tiếp FE ↔ BE trong `order-ui`

Tài liệu mô tả toàn bộ đường đi của một request từ UI tới backend NestJS và ngược lại: tầng `api/`, `hooks/`, `types/`, `utils/` (đặc biệt `http.ts`), cách xử lý success/error, refresh token, token hết hạn, đăng nhập/đăng xuất và route guard.

> Đọc kỹ mục **9. Những điểm lệch & rủi ro đã biết** trước khi sửa bất cứ thứ gì liên quan tới HTTP/auth — có vài chỗ code đang chạy khác với những gì tên hàm, comment và CLAUDE.md mô tả.

---

## Mục lục

1. [Tổng quan kiến trúc](#1-tổng-quan-kiến-trúc)
2. [Cấu hình môi trường & proxy](#2-cấu-hình-môi-trường--proxy)
3. [HTTP client: `utils/http.ts`](#3-http-client-utilshttpts)
4. [Refresh token & token hết hạn](#4-refresh-token--token-hết-hạn)
5. [Tầng `api/`](#5-tầng-api)
6. [Tầng `hooks/` (TanStack Query)](#6-tầng-hooks-tanstack-query)
7. [Xử lý lỗi & thông báo thành công](#7-xử-lý-lỗi--thông-báo-thành-công)
8. [Vòng đời phiên: khởi động, đăng nhập, guard, đăng xuất](#8-vòng-đời-phiên-khởi-động-đăng-nhập-guard-đăng-xuất)
9. [Những điểm lệch & rủi ro đã biết](#9-những-điểm-lệch--rủi-ro-đã-biết)
10. [Checklist khi thêm một API mới](#10-checklist-khi-thêm-một-api-mới)

---

## 1. Tổng quan kiến trúc

```
Component / Page
   │  gọi hook: useXxx() / mutate(data, { onSuccess, onError })
   ▼
src/hooks/use-*.ts          ← TanStack Query: useQuery / useMutation / useInfiniteQuery
   │  queryFn / mutationFn
   ▼
src/api/*.ts                ← hàm async thuần, gọi http.get/post/..., trả về response.data
   │
   ▼
src/utils/http.ts           ← axios instance + interceptors (token, refresh, loading bar)
   │
   ▼
Backend NestJS (/api/v1/...)
```

Các module phụ trợ:

| File | Vai trò |
|---|---|
| [src/utils/http.ts](../src/utils/http.ts) | Axios instance **đang được dùng** (export `http` qua `@/utils`) |
| [src/utils/http.unified.ts](../src/utils/http.unified.ts) | Bản gần giống `http.ts` nhưng **không được import ở đâu** |
| [src/utils/toast.ts](../src/utils/toast.ts) | Map mã lỗi nghiệp vụ → key i18n, `showToast`, `showErrorToast` |
| [src/app/App.tsx](../src/app/App.tsx) | `QueryClient` + global `onError` cho query/mutation, cổng `isAuthInitialized` |
| [src/stores/auth.store.ts](../src/stores/auth.store.ts) | Token, refresh token, thời điểm hết hạn, `isAuthenticated()` |
| [src/stores/request.store.ts](../src/stores/request.store.ts) / [loading.store.ts](../src/stores/loading.store.ts) | Bộ đếm request cho NProgress, cờ `isLoading` |
| [src/stores/current-url.store.ts](../src/stores/current-url.store.ts) | Nhớ URL để quay lại sau khi đăng nhập |
| [src/utils/current-url-manager.ts](../src/utils/current-url-manager.ts) | Tính URL điều hướng sau login, chống vòng lặp điều hướng |
| [src/utils/auth-helpers.ts](../src/utils/auth-helpers.ts) | `getDetailedAuthState`, `isAuthLoading`, `isAuthorization` |
| [src/hooks/use-post-auth-actions.ts](../src/hooks/use-post-auth-actions.ts) | `useHandleAuthSuccess` — lưu token, lấy profile, điều hướng |
| [src/hooks/use-session-cleanup.ts](../src/hooks/use-session-cleanup.ts) | Dọn phiên khi đăng xuất / xoá tài khoản |
| [src/hooks/useGlobalTokenValidator.ts](../src/hooks/useGlobalTokenValidator.ts) | Dọn token hết hạn lúc app mount |
| [src/components/app/elements/protected-element.tsx](../src/components/app/elements/protected-element.tsx) | Route guard: xác thực + phân quyền |
| [src/types/base.type.ts](../src/types/base.type.ts) | `IApiResponse`, `IApiErrorResponse`, `IPaginationResponse` |
| [src/types/auth.type.ts](../src/types/auth.type.ts) | Request/response của auth, `IRefreshTokenResponse`, `IToken` |
| [src/types/axios-extensions.d.ts](../src/types/axios-extensions.d.ts) | Bổ sung `doNotShowLoading` vào `InternalAxiosRequestConfig` |
| [src/constants/query.ts](../src/constants/query.ts) | `QUERYKEY` tập trung |

---

## 2. Cấu hình môi trường & proxy

- `baseURL = import.meta.env.VITE_BASE_API_URL` ([src/constants/env.ts](../src/constants/env.ts)).
- `.env` hiện tại: `VITE_BASE_API_URL=/api/v1` → trình duyệt gọi đường dẫn tương đối, tránh CORS.
- Dev server ([vite.config.ts](../vite.config.ts)) proxy `/api/v1/*` tới `VITE_API_PROXY_TARGET` (fallback `VITE_BASE_API_URL`) và **cắt bỏ tiền tố `/api/v1`**.
- Trên bản build/Capacitor, `VITE_BASE_API_URL` phải là URL tuyệt đối tới backend (không có dev proxy).

---

## 3. HTTP client: `utils/http.ts`

### 3.1. File nào đang chạy?

- [src/utils/index.ts](../src/utils/index.ts) có dòng `export { default as http } from './http'`. Mọi file trong `api/` đều `import { http } from '@/utils'` → **client thật là `http.ts`**.
- `http.ts` dài ~400 dòng nhưng **nửa trên (dòng 1–207) là bản cũ bị comment**; code chạy bắt đầu từ dòng ~209.
- `http.unified.ts` gần như trùng với phần chạy của `http.ts` nhưng **thiếu đoạn đồng bộ FCM token** sau refresh và không được import ở đâu.
- CLAUDE.md của `order-ui` đang ghi ngược lại ("dùng `http.unified.ts`, `http.ts` là legacy") và mô tả tính năng "redirect về login khi 401" — **không đúng với code hiện tại** (xem mục 9).

### 3.2. Cấu hình instance

```ts
const axiosInstance = axios.create({
  baseURL,
  timeout: 10000,        // 10 giây cho MỌI request, kể cả export PDF/Excel
  withCredentials: true,
})
```

Biến module-level:

```ts
let isRefreshing = false                 // khoá refresh trong phạm vi module
let failedQueue: { resolve, reject }[]   // request chờ trong lúc đang refresh
```

### 3.3. Request interceptor — thứ tự xử lý

```
request đi ra
 │
 ├─ (A) có token && expireTime đã qua && !isRefreshing
 │       → tự refresh (mục 4), rồi đi tiếp xuống (C)
 │
 ├─ (B) isRefreshing === true (request khác đang refresh)
 │       → đẩy vào failedQueue, trả về Promise treo
 │         · refresh OK   → gắn Authorization = token mới, gửi đi
 │         · refresh FAIL → reject với lỗi của /auth/refresh (request gốc KHÔNG được gửi)
 │
 └─ (C) nếu có token (biến `token` đọc ở ĐẦU interceptor)
         → header Authorization: Bearer <token>
         → nếu !doNotShowLoading: isLoading = true, NProgress.start() khi queue = 0,
           requestQueueSize++
     không có token → gửi như khách (guest), không đụng loading bar
```

Chi tiết cần nhớ:

- Refresh là **chủ động (proactive)**: dựa vào `expireTime` lưu ở client so với **đồng hồ máy người dùng** (`moment().isAfter(expireTime)`). Không có cơ chế "gặp 401 thì refresh rồi retry".
- Ở nhánh (A), sau khi refresh thành công, dòng `config.headers['Authorization'] = Bearer ${token}` dùng biến `token` **đã destructure trước khi refresh** — tức là token CŨ đã hết hạn. Xem mục 9.1.
- Request trong hàng đợi (nhánh B) `return` sớm nên **không tăng `requestQueueSize`**, nhưng response interceptor vẫn giảm.

### 3.4. Response interceptor

```ts
onFulfilled: isLoading = false; nếu !doNotShowLoading → setProgressBarDone(); return response
onRejected:  isLoading = false; nếu !doNotShowLoading → setProgressBarDone(); return Promise.reject(error)
```

- **Không** unwrap `response.data`, **không** xử lý 401/403, **không** hiện toast. Lỗi được ném nguyên vẹn (`AxiosError`) lên hook → TanStack Query → global handler trong `App.tsx`.
- `setProgressBarDone()`: `requestQueueSize--`; còn > 0 thì `NProgress.inc()`, ngược lại `NProgress.done()`.
- `isLoading` bị đặt `false` ngay khi **bất kỳ** response nào về, dù còn request khác đang chạy.

### 3.5. Option `doNotShowLoading`

Truyền trong config của axios để không bật NProgress/`isLoading` (polling, export file, log, notification…):

```ts
http.get(url, {
  // @ts-expect-error doNotShowLoading is not in AxiosRequestConfig
  doNotShowLoading: true,
  params,
})
```

`axios-extensions.d.ts` chỉ augment `InternalAxiosRequestConfig` (kiểu interceptor nhận), không augment `AxiosRequestConfig` (kiểu `http.get` nhận), nên nơi gọi phải dùng `@ts-expect-error`. Muốn bỏ các comment này, augment thêm `AxiosRequestConfig`.

---

## 4. Refresh token & token hết hạn

### 4.1. Dữ liệu token

Lưu trong `useAuthStore` (persist localStorage key `auth-storage`):

| Field | Nguồn |
|---|---|
| `token` | `accessToken` |
| `refreshToken` | `refreshToken` |
| `expireTime` | ISO string, hạn access token |
| `expireTimeRefreshToken` | ISO string, hạn refresh token |
| `isRefreshing` | cờ UI (song song với biến module `isRefreshing` trong `http.ts`) |
| `slug` | slug người dùng |

### 4.2. Luồng refresh

```mermaid
sequenceDiagram
    participant C as Component/Hook
    participant I as http.ts request interceptor
    participant S as useAuthStore
    participant BE as Backend

    C->>I: request #1 (token hết hạn theo expireTime)
    I->>S: setIsRefreshing(true)
    I->>BE: POST {baseURL}/auth/refresh { refreshToken, accessToken }<br/>(axios trần, không qua interceptor)
    C->>I: request #2 (trong lúc refresh)
    I-->>I: đẩy #2 vào failedQueue
    alt refresh thành công
        BE-->>I: result { accessToken, refreshToken, expireTime, expireTimeRefreshToken }
        I->>S: setToken / setRefreshToken / setExpireTime / setExpireTimeRefreshToken
        I-->>C: processQueue(null, newToken) → #2 gửi với token mới
        I-->>I: (native) kiểm tra FCM token async, đổi thì unregister cũ + enqueue đăng ký mới
        I->>BE: #1 gửi đi (header vẫn là token cũ — xem 9.1)
    else refresh thất bại
        BE-->>I: lỗi
        I-->>C: processQueue(error) → #2 reject bằng lỗi refresh
        I->>S: setLogout()
        I-->>C: showErrorToast(1017)
        I->>S: lưu window.location.pathname vào useCurrentUrlStore (nếu hợp lệ)
        I->>BE: #1 vẫn được gửi (header token cũ) → nhận 401
    end
    I->>S: finally: isRefreshing = false, setIsRefreshing(false)
```

Lưu ý:

- Request refresh dùng `axios.post` gốc: không `withCredentials`, không timeout 10s, không qua interceptor (tránh vòng lặp).
- Refresh thất bại **không điều hướng** sang trang login. Việc đá về login do `ProtectedElement` đảm nhiệm khi nó thấy `isAuthenticated()` = false (chỉ trên các route được bọc guard). Trang client công khai sẽ chỉ "rơi" về trạng thái khách.
- `showErrorToast(1017)`: mã `1017` **không có** trong bảng `errorCodes` → toast hiện `toast.requestFailed` (thông báo chung), không phải "phiên hết hạn".
- Đồng bộ FCM (chỉ native): chạy sau `processQueue`, lỗi bị nuốt để không ảnh hưởng auth.

### 4.3. `isAuthenticated()` và `isTokenValid()`

Cả hai trả `false` nếu thiếu bất kỳ field nào, sai kiểu, hoặc `moment` parse không hợp lệ.

| Tình huống | `isAuthenticated()` | `isTokenValid()` |
|---|---|---|
| Refresh token đã hết hạn | `false` | `false` |
| Access token còn hạn | `true` | `true` |
| Access hết hạn, refresh còn hạn, **không** đang refresh | `true` | `true` |
| Access hết hạn, refresh còn hạn, **đang** refresh | `false` | `true` |

Hệ quả: một phiên có access token hết hạn vẫn được coi là "đã đăng nhập" — request kế tiếp sẽ kích hoạt refresh.

`getAuthState()` / `getDetailedAuthState()` (trong `auth-helpers.ts`) trả `REFRESHING` → `UNAUTHENTICATED` → `LOADING` (có token nhưng chưa có `userInfo`) → `AUTHENTICATED`.

### 4.4. Những nơi dọn token hết hạn

| Nơi | Khi nào | Làm gì |
|---|---|---|
| `useGlobalTokenValidator` | Mount `App` | `token && !isAuthenticated()` → `setLogout()` + `removeUserInfo()` |
| `App.tsx` effect | Mount `App`, trước khi render UI | Như trên; nếu lỗi (localStorage hỏng) → xoá `auth-storage`, `user-info`; lỗi nặng → `localStorage.clear()`; luôn `setIsAuthInitialized(true)` |
| `Login.tsx` | Mount trang login | Như trên |
| `http.ts` | Refresh thất bại | `setLogout()` (không xoá `userInfo`) |
| `ProtectedElement` | Mỗi lần đổi route/auth state | `!isAuthenticated()` → logout, xoá user & cart, toast `sessionExpired`, về login |

---

## 5. Tầng `api/`

### 5.1. Quy ước

- Mỗi domain một file (`order.ts`, `voucher.ts`, `chef-area.ts`, …), re-export qua [src/api/index.ts](../src/api/index.ts). Một số file (`coin-policy`, `card-order-revenue`, `point-transaction`, `loyalty-point`…) không nằm trong index → import trực tiếp `@/api/<file>`.
- Hàm là `async function` thuần, **không** dùng React, **không** try/catch (trừ khi cần dọn state như download), **trả về `response.data`** — tức là trả nguyên body backend dạng `IApiResponse<T>`.

```ts
export async function createChefArea(
  data: ICreateChefAreaRequest,
): Promise<IApiResponse<IChefArea>> {
  const response = await http.post('/chef-area', data)
  return response.data
}
```

- Danh sách phân trang: `IApiResponse<IPaginationResponse<T>>`.
- Query string truyền qua `{ params }`.

### 5.2. Tải file (PDF/Excel)

Pattern trong `chef-area.ts`, `card-order.ts`, `card-order-revenue.ts`, …:

```ts
const { setProgress, setFileName, setIsDownloading, reset } = useDownloadStore.getState()
setFileName(`...pdf`)
setIsDownloading(true)
try {
  const response = await http.get(url, {
    responseType: 'blob',
    headers: { Accept: 'application/pdf' },
    onDownloadProgress: (e) => setProgress(Math.round((e.loaded * 100) / (e.total ?? 1))),
    // @ts-expect-error doNotShowLoading is not in AxiosRequestConfig
    doNotShowLoading: true,
  })
  return response.data   // Blob
} finally {
  setIsDownloading(false)
  reset()
}
```

Với `responseType: 'blob'`, body lỗi cũng là `Blob` → `error.response.data.statusCode` là `undefined` → global handler **không** hiện toast. Nơi gọi phải tự xử lý lỗi.

### 5.3. Types liên quan ([src/types/base.type.ts](../src/types/base.type.ts))

```ts
interface IApiResponse<T> {
  code: number; error: boolean; message: string
  method: string; path: string; timestamp: number; result: T
}
interface IApiErrorResponse {
  statusCode: number; timestamp: boolean; message: string; method: string; path: string
}
interface IPaginationResponse<T> {
  items: T[]; total: number; page: number; pageSize: number
  totalPages: number; hasNext: boolean; hasPrevios: boolean  // đúng chính tả backend
}
```

Hình dạng **thật** backend trả về (`app/order-api/src/app/app.dto.ts`, `http-exception.filter.ts`):

```jsonc
// Thành công
{ "statusCode": 200, "timestamp": "...", "method": "GET", "path": "...", "message": "...", "result": { } }

// Lỗi
{ "statusCode": 101001, "timestamp": "...", "path": "...", "method": "POST", "message": "..." }
```

- Với lỗi, `statusCode` trong body là **mã nghiệp vụ** (ví dụ `101001`) nếu exception có `_errorCodeValue` hoặc message khớp `AppValidation`/`AuthValidation`; nếu không thì bằng HTTP status (400, 401, 403…).
- Lỗi validation map được sẽ có HTTP status `422`.
- Body **không có** field `code` hay `error` → `IApiResponse.code`/`error` trên FE không tồn tại lúc runtime (xem 9.2).

---

## 6. Tầng `hooks/` (TanStack Query)

### 6.1. `QueryClient`

Tạo một lần trong `App.tsx`, **không** cấu hình `defaultOptions` → dùng mặc định TanStack Query v5:

- Query: `retry: 3` (backoff lũy thừa), `staleTime: 0`, `refetchOnWindowFocus: true`, `refetchOnReconnect: true`.
- Mutation: `retry: 0`.

Nghĩa là một query bị 401/403/404 sẽ thử lại 3 lần trước khi báo lỗi.

### 6.2. Query hook

```ts
export const useGetChefAreas = (branch: string) =>
  useQuery({
    queryKey: [QUERYKEY.chefAreas, branch],
    queryFn: () => getChefAreas(branch),
    placeholderData: keepPreviousData,
  })
```

Pattern hay gặp:

| Option | Mục đích |
|---|---|
| `placeholderData: keepPreviousData` (41 chỗ) | Giữ data cũ khi đổi page/filter, tránh nháy |
| `enabled: !!slug` / `!!params && !!enabled` | Chỉ gọi khi đủ tham số |
| `refetchInterval` | Polling (vd. `useGiftCardPolling` 30s, dừng khi `COMPLETED`/hết hạn/lỗi) |
| `refetchOnWindowFocus: false` | Tắt refetch khi focus lại tab |
| `useInfiniteQuery` | Danh sách cuộn vô hạn |
| `meta: { ignoreGlobalError: true }` | Tắt toast global, nơi gọi tự xử lý |

### 6.3. Query key

- Tập trung ở `QUERYKEY` ([src/constants/query.ts](../src/constants/query.ts)); **mỗi giá trị đã là mảng**, ví dụ `QUERYKEY.chefAreas = ['chefAreas']`.
- Có hai kiểu dùng cùng tồn tại:
  - Lồng: `queryKey: [QUERYKEY.chefAreas, branch]` → `[['chefAreas'], 'branch-1']` (phần lớn hooks).
  - Trải: `queryKey: [...QUERYKEY.campaign, slug]` → `['campaign', 'slug']` (`use-campaign.ts`).
- Invalidate chỉ khớp khi dùng **cùng kiểu** với lúc khai báo query. Trộn hai kiểu = invalidate trượt, UI không refetch.
- Nhiều hook cũ dùng chuỗi tự do (`['authority-group', JSON.stringify(q)]`).

### 6.4. Mutation hook & refetch sau thành công

Hook mutation đa số **mỏng**, chỉ bọc `mutationFn`:

```ts
export const useCreateChefArea = () =>
  useMutation({ mutationFn: (data: ICreateChefAreaRequest) => createChefArea(data) })
```

Việc sau thành công (invalidate, toast, đóng dialog, reset form) nằm ở **component** qua callback của `mutate`:

```ts
createChefArea(data, {
  onSuccess: () => {
    queryClient.invalidateQueries({ queryKey: [QUERYKEY.chefAreas], exact: false, refetchType: 'all' })
    onSubmit(false)
    form.reset()
    showToast(t('toast.createChefAreaSuccess'))
  },
})
```

Một số hook mới hơn (`use-printer.ts`, `use-campaign.ts`, `use-profile.tsx`) tự invalidate trong `onSuccess` của `useMutation`. Trường hợp đặc biệt:

- `useDeleteAccount` dùng `removeQueries` thay vì `invalidateQueries` — tài khoản đã xoá, refetch sẽ nhận 401.
- `useHandleAuthSuccess` gọi thẳng `getProfile()` rồi `queryClient.setQueryData([QUERYKEY.profile], profile)` để mồi cache, thay vì mount `useProfile()` (hook đó không có `enabled`, mount trước khi có token sẽ bắn chuỗi 401 + retry).
- Push notification (`notification-provider.tsx`) cũng invalidate cache khi có sự kiện từ server.

---

## 7. Xử lý lỗi & thông báo thành công

### 7.1. Đường đi của một lỗi

```
BE trả lỗi (HTTP 4xx/5xx, body { statusCode, message, ... })
 → axios reject AxiosError
 → response interceptor: tắt loading, re-throw
 → api fn (không catch) → hook
 → TanStack Query:
     ├─ query:    retry 3 lần → QueryCache.onError
     └─ mutation: MutationCache.onError
                  + mutate(..., { onError }) của component (nếu có)
```

### 7.2. Global handler trong `App.tsx`

```ts
// QueryCache
if (query.meta?.ignoreGlobalError) return
if (isAxiosError(error) && error.response?.data.code)          // ← field `code`
  showErrorToast(error.response.data.code, error.response.data.message)

// MutationCache
if (mutation.meta?.ignoreGlobalError) return
if (isAxiosError(error) && error.response?.data.statusCode)    // ← field `statusCode`
  showErrorToast(error.response.data.statusCode, error.response.data.message)
```

- Cả hai bọc try/catch và chỉ `console.error` nếu handler tự lỗi.
- Lỗi không phải Axios (throw trong `mutationFn`), lỗi mạng/timeout (không có `response`), lỗi body blob → **không có toast**.
- Query handler đọc `data.code` — backend không bao giờ trả field này → **thực tế query lỗi không hiện toast global** (xem 9.2). Chỉ mutation có toast global.

### 7.3. `utils/toast.ts`

| Hàm | Dùng khi |
|---|---|
| `showToast(key, options?)` | Thành công; dịch `key` trong namespace `toast` (nhiều nơi truyền chuỗi đã `t()` sẵn — i18next trả lại nguyên văn khi không thấy key) |
| `showErrorToast(code, serverMessage?)` | Lỗi theo mã: có trong `errorCodes` → bản dịch; không có → `serverMessage` từ BE; không có nữa → `toast.requestFailed` |
| `showErrorToastMessage(key)` | Lỗi theo key i18n |
| `showErrorToastText(text)` | Lỗi từ chuỗi **đã dịch** (vd. voucher cần nội suy biến) |
| `useErrorToast(code)` | Tên như hook nhưng là hàm thường; không fallback `serverMessage` |

`errorCodes` là bảng ~350 mã: HTTP (401, 403, 409, 429), mã nghiệp vụ backend theo module (`101xxx` order, `119xxx` auth/user, `123xxx` payment, `143xxx` voucher/revenue, `154xxx` chef order/printer, `158xxx` gift card, `159xxx` campaign/membership…) và vài mã client (`1000`–`1006`). **Khi backend thêm mã lỗi mới, thêm vào bảng này và vào `src/locales/*/toast.json`.**

### 7.4. Tự xử lý lỗi ở nơi gọi

Đặt `meta: { ignoreGlobalError: true }` trên hook (hoặc nhận option như `useGetUserBalance(..., { ignoreGlobalError })`) rồi xử lý trong `onError`:

```ts
onError: (error) => {
  const statusCode = (error as AxiosError<IApiErrorResponse>).response?.data?.statusCode
  if (statusCode === 119050) { /* resend quá sớm → đếm ngược */ return }
  showErrorToast(statusCode ?? 0)
}
```

Nơi đang làm vậy: đăng ký (`register-phone-form`, `register-otp-password-form`), quên mật khẩu (`forgot-password-by-email/phone`), `update-gift-card-sheet` (bắt 409).

Kiểu thứ hai là **giữ toast global** và trong `onError` chỉ dọn state cục bộ, không toast thêm. Ví dụ `useVerifyOTPForgotPassword` (không có `ignoreGlobalError`): trang quên mật khẩu đọc `statusCode` `119008`/`119038` chỉ để reset đếm ngược OTP.

⚠️ Nếu **không** đặt `ignoreGlobalError` mà vẫn tự toast trong `onError` → người dùng thấy **2 toast**.

### 7.5. Thành công

Không có handler success global. Quy ước: component gọi `showToast(t('toast.xxxSuccess'))` trong `onSuccess` của `mutate`, kèm invalidate/đóng dialog/reset form.

---

## 8. Vòng đời phiên: khởi động, đăng nhập, guard, đăng xuất

### 8.1. Khởi động app

```
main.tsx → App
 ├─ useGlobalTokenValidator()           dọn token hết hạn
 ├─ effect: deepLinkHandler.initialize() (async, lỗi chỉ log)
 ├─ effect: validate auth đồng bộ, sync ngôn ngữ từ userInfo
 │          finally → isAuthInitialized = true
 └─ chưa init → màn "Đang khởi tạo..." ; init xong → QueryClientProvider + RouterProvider
```

**Không bỏ hoặc di chuyển cổng `isAuthInitialized`** — nó tồn tại để tránh race condition giữa localStorage cũ/hỏng và các request đầu tiên.

### 8.2. Đăng nhập

```mermaid
sequenceDiagram
    participant F as LoginForm
    participant H as useHandleAuthSuccess
    participant BE as Backend
    F->>BE: useLogin → POST /auth/login (khách, không header)
    BE-->>F: { result: { accessToken, refreshToken, expireTime, expireTimeRefreshToken } }
    F->>H: handleAuthSuccess(response.result)
    H->>H: clearCart(); lưu 4 field token vào useAuthStore
    H->>BE: getProfile() (có token)
    BE-->>H: profile
    H->>H: setQueryData([QUERYKEY.profile]); setUserInfo
    H->>H: jwtDecode(accessToken).scope.permissions
    H->>H: calculateSmartNavigationUrl({ userInfo, permissions, currentUrl })
    H->>F: safeNavigate(...) → clearUrl()
    F->>F: showToast(loginSuccess)
    Note over H: Lỗi bất kỳ → setLogout + removeUserInfo, ném lại → form mở khoá nút
```

- `useLogin` không có `ignoreGlobalError` → sai mật khẩu hiện toast global (`119010 invalidCredentials`).
- Hoàn tất đăng ký (`completeRegister`) dùng cùng `useHandleAuthSuccess`, có thể truyền `options.onSuccess(navigationUrl)` để tự điều hướng.
- `calculateSmartNavigationUrl`: có `currentUrl` hợp lệ và có quyền → về đó; nếu không → Customer về `HOME`, Staff về route sidebar đầu tiên có quyền, không có → `FORBIDDEN`.
- `safeNavigate` phát hiện vòng lặp login ↔ forbidden, về `HOME` khi lặp.
- Trang `Login.tsx` tự điều hướng nếu đã có phiên hợp lệ (token + userInfo + `isAuthenticated()` + `isTokenValid()`).

### 8.3. Quyền (permissions)

- Lấy từ JWT: `jwtDecode<IToken>(token).scope` (có thể là chuỗi JSON → `JSON.parse`) → `scope.permissions: string[]`.
- `ProtectedElement` so với `sidebarRoutes[].permission`; route không có trong `sidebarRoutes` → mặc định **cho phép**.
- `isAuthorization(code)` trong `auth-helpers.ts` kiểm tra `userInfo.role.permissions[].authority.code` (nguồn khác với JWT).
- Backend vẫn là nơi kiểm soát thật (CASL, `RolesGuard`); FE chỉ ẩn/chặn UI.

### 8.4. `ProtectedElement` (route guard)

```
isRefreshing           → spinner, không kiểm tra
isAuthLoading()        → "Đang tải thông tin người dùng..."
có token, chưa userInfo, isAuthenticated() → chờ 500ms rồi mới kiểm tra
!isAuthenticated()     → lưu currentUrl, setLogout + removeUserInfo + clearCart,
                          toast sessionExpired, safeNavigate(LOGIN)
không có userInfo      → navigate(HOME)
Customer vào /system   → FORBIDDEN
Staff: public staff route (profile, order payment, order success) → cho qua
Staff: thiếu permission cho route → FORBIDDEN
Đang ở HOME + đã có userInfo → chuyển sang route cho phép đầu tiên
```

### 8.5. Đăng xuất

`LogoutDialog` → `useSessionCleanup()` → `navigate(HOME)` → toast `logoutSuccess`.

`useSessionCleanup` (dùng chung cho đăng xuất và xoá tài khoản):

1. Đọc `deviceToken` **trước** khi dọn store, gọi `unregisterDeviceToken` (lỗi bị nuốt).
2. `tokenRegistrationQueue.clearQueue()`, `fcmTokenManager.stopScheduler()`, xoá `fcm_token_registered_at`.
3. `setLogout`, `removeUserInfo`, `clearUserData`, `removeBranch`, `clearCart`, `clearAllData` (order flow), `clearMenuItems`, `clearSelectedChefOrder`, `clearMenuFilter`, `setDeviceToken('')`.

Ghi chú:

- Không gọi API logout/thu hồi refresh token ở backend — refresh token vẫn hợp lệ tới khi hết hạn.
- Không `queryClient.clear()` → cache TanStack Query của người dùng trước vẫn còn trong bộ nhớ tới khi reload/refetch.
- `ForbiddenPage` và `ProtectedElement` có luồng đăng xuất riêng, **không** qua `useSessionCleanup` (không huỷ FCM token, không dọn order flow).

---

## 9. Những điểm lệch & rủi ro đã biết

Đây là các điểm quan sát được khi đọc code (chưa sửa). Mỗi mục ghi rõ vị trí để kiểm tra lại.

### 9.1. Request kích hoạt refresh vẫn gửi token cũ

[src/utils/http.ts](../src/utils/http.ts) — `token` được destructure từ `useAuthStore.getState()` ở đầu interceptor. Sau khi refresh xong (hoặc thất bại), nhánh `if (token)` gắn `Bearer ${token}` là **token cũ đã hết hạn**. Request đầu tiên sau khi hết hạn nhiều khả năng nhận 401 dù refresh thành công; chỉ các request trong hàng đợi dùng token mới. Kết hợp `retry: 3` của query, lần retry sau sẽ dùng token mới nên lỗi thường bị che đi, nhưng mutation (retry 0) thì thất bại thật.

Hướng sửa: sau refresh, đọc lại `useAuthStore.getState().token` hoặc dùng `newToken`; khi refresh thất bại thì reject request thay vì gửi tiếp.

### 9.2. `IApiResponse` không khớp backend; toast lỗi của query không bao giờ hiện

- Backend trả `statusCode`, FE khai báo `code` + `error`.
- `QueryCache.onError` kiểm tra `response.data.code` → luôn `undefined` → **không toast** cho mọi query lỗi.
- `MutationCache.onError` dùng `statusCode` → hoạt động.

Hướng sửa: đổi QueryCache sang `statusCode` (cân nhắc số lượng toast mới xuất hiện, vì query có retry và refetch nền), sửa `IApiResponse` cho đúng hình dạng thật.

### 9.3. Không có xử lý 401/403 phản ứng

Response interceptor không làm gì với 401. Access token bị backend thu hồi/không hợp lệ trong khi `expireTime` ở client vẫn còn → mọi request đều 401 cho tới khi `ProtectedElement` hoặc người dùng tự đăng xuất. Đồng hồ thiết bị lệch cũng làm refresh chủ động chạy quá sớm hoặc quá muộn.

### 9.4. Bộ đếm loading bar lệch

- Tăng `requestQueueSize` chỉ khi **có token**; giảm với **mọi** response không có `doNotShowLoading` (kể cả request khách như `/auth/login`).
- Request từ hàng đợi refresh không tăng nhưng vẫn giảm.
- Request interceptor lỗi không giảm.

→ `requestQueueSize` có thể âm; khi âm, điều kiện `=== 0` để `NProgress.start()` không còn đúng → thanh tiến trình không hiện cho tới khi reload. `isLoading` cũng bị tắt khi request đầu tiên về dù còn request khác.

### 9.5. Mã `1017` không có bản dịch

Refresh thất bại gọi `showErrorToast(1017)`, mã không có trong `errorCodes` và không có `serverMessage` → hiện "yêu cầu thất bại" chung chung, sau đó `ProtectedElement` hiện thêm `sessionExpired` → 2 toast.

### 9.6. Timeout 10 giây cho mọi request

Export PDF/Excel, báo cáo doanh thu lớn có thể vượt 10s → `ECONNABORTED`, không có `response` → không có toast global.

### 9.7. Query key không nhất quán

- Trộn kiểu lồng `[QUERYKEY.x, ...]` và kiểu trải `[...QUERYKEY.x, ...]`.
- [src/hooks/use-banner.ts](../src/hooks/use-banner.ts) dòng ~35: `queryKey: [QUERYKEY, slug]` — đưa **cả object `QUERYKEY`** vào key; không invalidate được bằng `QUERYKEY.banners`.

### 9.8. Tài liệu & file thừa

- CLAUDE.md (`order-ui`) mô tả sai client đang dùng và hành vi 401.
- `http.ts` giữ ~200 dòng code comment; `http.unified.ts` không dùng. Dễ sửa nhầm file.

---

## 10. Checklist khi thêm một API mới

1. **Type** — thêm request/response vào `src/types/<domain>.type.ts`, export qua `types/index.ts`. Kiểu trả về: `IApiResponse<T>` hoặc `IApiResponse<IPaginationResponse<T>>`.
2. **API** — thêm `async function` trong `src/api/<domain>.ts`, dùng `http` từ `@/utils`, trả `response.data`. Polling/export/log thì thêm `doNotShowLoading: true`. Export trong `api/index.ts` nếu file mới.
3. **Query key** — thêm vào `QUERYKEY`, dùng **một** kiểu (lồng hoặc trải) thống nhất cho cả query lẫn invalidate.
4. **Hook** — `src/hooks/use-<domain>.ts`:
   - Query: có `enabled` khi phụ thuộc tham số/đăng nhập; `keepPreviousData` cho danh sách phân trang.
   - Mutation: invalidate đúng key trong `onSuccess` (hook hoặc component).
   - Tự xử lý lỗi → bắt buộc `meta: { ignoreGlobalError: true }`.
5. **Lỗi nghiệp vụ mới** — thêm mã vào `errorCodes` trong `utils/toast.ts` và key vào `src/locales/{vi,en}/toast.json`.
6. **Component** — `mutate(data, { onSuccess })`: toast thành công, invalidate, đóng dialog/reset form. Không tự toast lỗi trừ khi đã tắt global.
7. **Không** dùng `axios` trực tiếp trong component/hook; mọi request đi qua `http` để có token, refresh và loading bar.
