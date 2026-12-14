/**
 * Async scrape completion webhooks.
 *
 * When you submit a job with {@link Crawlbrulee.scrapeAsync} the API can deliver
 * a `scrape.complete` webhook to your configured endpoint once the job reaches a
 * terminal state. The envelope on the wire is exactly:
 *
 * ```json
 * {
 *   "event_id": "evt_…",
 *   "timestamp": "2026-06-13T12:00:00.000Z",
 *   "event": "scrape.complete",
 *   "data": {
 *     "job_id": "job_…",
 *     "status": "success",
 *     "url": "https://…",
 *     "page_status_code": 200,
 *     "completed_at": "…",
 *     "metadata": { "tenant": "acme" },
 *     "response_meta": {
 *       "usage": {
 *         "total_credit_cost": 1,
 *         "engine_credit_cost": 1,
 *         "proxy_multiplier": 1,
 *         "screenshot_slicing_credit_cost": 0,
 *         "zero_data_retention_credit_cost": 0,
 *         "engine": "http",
 *         "proxy": "basic"
 *       }
 *     }
 *   }
 * }
 * ```
 */

import type { AsyncJobErrorType, ResponseMeta } from './common.js'

/** Terminal status carried by a {@link ScrapeCompleteWebhook}. */
export type ScrapeWebhookStatus = 'success' | 'failed' | 'cancelled'

/** `data` block of a {@link ScrapeCompleteWebhook}. */
export interface ScrapeCompleteWebhookData {
  /** The async job identifier — pass it to `getScrapeResult`. */
  job_id: string
  /** Terminal state of the job. */
  status: ScrapeWebhookStatus
  /** The URL that was scraped. */
  url: string
  /**
   * The HTTP status the target site answered with for the final page, after
   * redirects. Present only on `status: 'success'` deliveries. A 404 page is a
   * `success` delivery with `page_status_code: 404` — see
   * `ScrapeResponse.page_status_code`.
   *
   * Optional also because older api versions do not send it.
   */
  page_status_code?: number
  /** ISO-8601 UTC timestamp when the job reached its terminal state. */
  completed_at: string
  /**
   * Why the job failed, present only when `status === 'failed'`: `'queue_timeout'`,
   * `'insufficient_credits'` or `'scrape_failed'`. See {@link AsyncJobErrorType}.
   */
  error?: AsyncJobErrorType
  /** What went wrong and what you can do, in words. Present only when `status === 'failed'`. */
  error_msg?: string
  /**
   * Correlation data echoed back from the original scrape request's
   * `webhook.metadata`, if any.
   */
  metadata?: Record<string, unknown>
  /**
   * Response metadata — `usage`: the credits charged and how they add up
   * (see `Usage`). Present only on `status: 'success'` deliveries;
   * omitted for `failed` / `cancelled` (nothing was charged).
   */
  response_meta?: ResponseMeta
}

/**
 * Webhook envelope delivered when an async scrape job completes. The `event`
 * discriminator is always the literal `'scrape.complete'`.
 */
export interface ScrapeCompleteWebhook {
  /** Unique event identifier — also delivered in the `X-Cwbl-Event-Id` header. */
  event_id: string
  /** ISO-8601 UTC timestamp when the event was emitted. */
  timestamp: string
  /** Event type discriminator. */
  event: 'scrape.complete'
  /** Event payload. */
  data: ScrapeCompleteWebhookData
}
