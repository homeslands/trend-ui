import { describe, it, expect } from 'vitest'
import { AxiosError } from 'axios'

import { retryUnlessClientError } from '../use-order'

const httpErr = (status: number) =>
  new AxiosError('x', undefined, undefined, undefined, { status, data: {} } as never)

describe('retryUnlessClientError', () => {
  it('does not retry 4xx (order not found, bad slug)', () => {
    expect(retryUnlessClientError(0, httpErr(404))).toBe(false)
    expect(retryUnlessClientError(0, httpErr(400))).toBe(false)
  })
  it('retries network / 5xx errors up to 3 times', () => {
    expect(retryUnlessClientError(0, httpErr(500))).toBe(true)
    expect(retryUnlessClientError(2, new Error('Network Error'))).toBe(true)
    expect(retryUnlessClientError(3, httpErr(500))).toBe(false)
  })
})
