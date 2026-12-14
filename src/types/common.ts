/**
 * Shared primitive types used across crawlbrulee request and response shapes.
 */

/**
 * Proxy tier used to route the fetch.
 *
 * - `basic` — basic proxy, lowest cost.
 * - `advanced` — enhanced proxy tier with a higher success rate.
 * - `auto` — we start with the lightest way to get the page and step up our
 *   effort on our own when a site needs more: a stronger proxy, a real browser,
 *   or both (a map steps up the proxy only). Billed at the delivered tier. This
 *   is the default when `proxy` is omitted.
 *
 * See https://crawlbrulee.com/docs/proxies#how-auto-works.
 */
export type ProxyTier = 'basic' | 'advanced' | 'auto'

/**
 * Proxy tier the server actually used to route a fetch, as reported back in
 * {@link Usage.proxy}. Unlike the request-side {@link ProxyTier}, this never
 * includes `auto` — when a request asks for `auto`, the server resolves it to a
 * concrete tier and echoes the resolved value here.
 */
export type ResolvedProxyTier = 'basic' | 'advanced'

/**
 * Engine base the operation was billed at. This reflects what the server
 * delivered, not what the request asked for. `cache` identifies a cache hit.
 */
export type BillingEngine = 'http' | 'browser' | 'screenshot' | 'cache'

/**
 * Usage accounting for a single scrape, returned on `response_meta.usage` of
 * scrape and async-status (when terminal) responses, and on completion
 * webhooks.
 *
 * The response explains its own price:
 * `total_credit_cost = engine_credit_cost × proxy_multiplier + screenshot_slicing_credit_cost + zero_data_retention_credit_cost`.
 *
 * The `*_credit_cost` / `proxy_multiplier` fields are optional in this type
 * because older api versions do not send them.
 */
export interface Usage {
  /**
   * Credits charged for this request. Always equals
   * `engine_credit_cost × proxy_multiplier + screenshot_slicing_credit_cost + zero_data_retention_credit_cost`.
   * `0` when nothing is billed: a cache hit, or a page whose status is not
   * billed (see `page_status_code` on the scrape result).
   *
   * Optional only because older api versions do not send it.
   */
  total_credit_cost?: number
  /**
   * The engine base charged, before the proxy multiplier: `1` for `http`, `3`
   * for `browser`, `5` for `screenshot`, `0` for `cache`. Also `0` when the
   * page is not billed.
   */
  engine_credit_cost?: number
  /**
   * The multiplier of the proxy tier the request ran on: `1` for `basic`, `5`
   * for `advanced`. Always reported, even when the engine cost is `0`.
   */
  proxy_multiplier?: number
  /**
   * The screenshot slicing add-on: `1` when the screenshot was split into
   * slices on this request (a flat +1 credit outside the proxy multiplier,
   * however many slices it made), otherwise `0`.
   */
  screenshot_slicing_credit_cost?: number
  /**
   * Credits added by zero data retention: `1` on a billed, fresh result,
   * otherwise `0`. Absent on an older api version; read it as
   * `usage.zero_data_retention_credit_cost ?? 0`.
   */
  zero_data_retention_credit_cost?: number
  /**
   * Engine the delivered result was billed at: `http`, `browser`,
   * `screenshot`, or `cache` (served from cache).
   */
  engine: BillingEngine
  /**
   * The proxy tier the server resolved and used (never `auto`). `advanced`
   * multiplies the engine base by 5.
   */
  proxy: ResolvedProxyTier
}

/**
 * Response envelope `response_meta` carried by scrape responses and async-status
 * responses (terminal state only). Map responses use a narrower usage shape.
 */
export interface ResponseMeta {
  /** Usage accounting for the operation. */
  usage: Usage
}

/** Screenshot capture mode: visible viewport or the full scrollable page. */
export type ScreenshotType = 'viewport' | 'full_page'

/** Emulated device class for the viewport (drives default width/height). */
export type ScreenshotDeviceMode = 'desktop' | 'mobile'

/**
 * Which theme to ask the site for: `light` (the default) or `dark`. See
 * {@link ScreenshotRequest.color_scheme}.
 */
export type ScreenshotColorScheme = 'light' | 'dark'

/** Fields every action takes. */
interface ScrapeActionBase {
  /**
   * When `true`, a failure of this action does not stop the list: it is
   * reported as `skipped` and the next action runs. A page that moves on to
   * another page during the action still stops the list. Defaults to `false`.
   */
  optional?: boolean
}

/** Wait for a set time. */
export interface ScrapeWaitAction extends ScrapeActionBase {
  type: 'wait'
  /** Milliseconds to wait, from 0 to 60 000. */
  ms: number
}

/** Scroll by a number of pixels. */
export interface ScrapeScrollByAction extends ScrapeActionBase {
  type: 'scroll'
  /** Pixels to scroll down. Negative scrolls up. */
  pixels: number
  to?: never
  /**
   * How long the scroll takes, in milliseconds, up to 60 000. A slow scroll
   * gives images further down the page time to load on the way; 0 jumps at
   * once. Without it, the page scrolls at a steady pace, taking up to 5 s.
   */
  duration_ms?: number
}

/** Scroll to an edge of the page or to an element. */
export interface ScrapeScrollToAction extends ScrapeActionBase {
  type: 'scroll'
  /**
   * `top`, `bottom`, `left` or `right` of the page, or a CSS selector, which
   * brings the first match to the middle of the window. It waits up to 5 s for
   * the element.
   */
  to: 'top' | 'bottom' | 'left' | 'right' | (string & {})
  pixels?: never
  /** How long the scroll takes, in milliseconds. See {@link ScrapeScrollByAction.duration_ms}. */
  duration_ms?: number
}

/** Scroll the page: by `pixels`, or `to` a place. Use one of the two, not both. */
export type ScrapeScrollAction = ScrapeScrollByAction | ScrapeScrollToAction

/** Wait for an element to appear. */
export interface ScrapeWaitForAction extends ScrapeActionBase {
  type: 'wait_for'
  /**
   * CSS selector. The action waits until the first match is on the page and
   * visible, for up to 10 s; after that it fails.
   */
  selector: string
}

/**
 * Move the mouse over an element, or to a point in the window. Desktop only:
 * on a mobile device it is always `skipped`.
 */
export type ScrapeHoverAction = ScrapeActionBase & { type: 'hover' } & (
    | {
        /** CSS selector: the mouse goes to the first match, brought into view first. */
        selector: string
        x?: never
        y?: never
      }
    | {
        selector?: never
        /** Pixels from the left edge of the window, 0 to 10 000. */
        x: number
        /** Pixels from the top edge of the window, 0 to 10 000. */
        y: number
      }
  )

/** Click an element (a tap on a mobile device). */
export interface ScrapeClickAction extends ScrapeActionBase {
  type: 'click'
  /**
   * CSS selector: the first match on the page itself (not inside a frame or a
   * shadow root), brought into view first.
   */
  selector: string
}

/**
 * Type text into a field, such as a search box. To send the form, `click` its
 * button next.
 */
export interface ScrapeTypeAction extends ScrapeActionBase {
  type: 'type'
  /**
   * CSS selector of a field you can type into: the first match on the page
   * itself (not inside a frame or a shadow root).
   */
  selector: string
  /**
   * The text, 1 to 200 characters, with no line breaks or tabs. Typing takes
   * up to 90 ms a character, and that time counts toward the list's 60 s.
   */
  text: string
  /** When `true`, the field is emptied first. Defaults to `false`. */
  clear?: boolean
}

/**
 * Pick an option in a `<select>` dropdown, by `value` or by `label`. A dropdown
 * the page builds from other elements takes two `click`s instead.
 */
export type ScrapeSelectAction = ScrapeActionBase & {
  type: 'select'
  /**
   * CSS selector of the `<select>`: the first match on the page itself (not
   * inside a frame or a shadow root).
   */
  selector: string
} & (
    | {
        /** The option's value. */
        value: string
        label?: never
      }
    | {
        value?: never
        /** The option's text as the page shows it (spaces at either end do not count). */
        label: string
      }
  )

/**
 * One thing to do on the page before it is read. The list runs in order, up
 * to 12 actions and 60 s in total. See https://crawlbrulee.com/docs/scrape/actions.
 */
export type ScrapeAction =
  | ScrapeWaitAction
  | ScrapeScrollAction
  | ScrapeWaitForAction
  | ScrapeHoverAction
  | ScrapeClickAction
  | ScrapeTypeAction
  | ScrapeSelectAction

/** The `type` of a {@link ScrapeAction}. */
export type ScrapeActionType = ScrapeAction['type']

/** @deprecated Use {@link ScrapeWaitAction}. */
export type ScreenshotWaitAction = ScrapeWaitAction

/**
 * @deprecated Use {@link ScrapeScrollAction}. Kept at its old shape: a scroll
 * by `pixels`.
 */
export type ScreenshotScrollAction = ScrapeScrollByAction

/**
 * @deprecated Use {@link ScrapeAction}. Kept at its old shape: a `wait` or a
 * scroll by `pixels`. `actions_before` itself takes every {@link ScrapeAction}.
 */
export type ScreenshotBeforeAction = ScrapeWaitAction | ScrapeScrollByAction

/**
 * Action performed after the screenshot is taken. Currently only `slice` is
 * supported — it cuts the screenshot into horizontal tiles of `height` px.
 */
export interface ScreenshotSliceAction {
  type: 'slice'
  /** Tile height in pixels. Minimum 500. */
  height: number
}

export type ScreenshotAfterAction = ScreenshotSliceAction

/** Custom browser viewport dimensions used during a screenshot capture. */
export interface ScreenshotViewport {
  /** Viewport width in pixels. Integer in `[16, 10000]`; out-of-range values are rejected with a 400. */
  width: number
  /** Viewport height in pixels. Integer in `[16, 10000]`; out-of-range values are rejected with a 400. */
  height: number
  /**
   * Device pixel ratio (e.g. 2 for retina). Fractional values are allowed;
   * must be in `[1, 3]`. Defaults to 1 server-side.
   */
  device_scale_factor?: number
}

/** Screenshot capture configuration. Pass this on `extract.screenshot`. */
export interface ScreenshotRequest {
  /** Capture mode: `viewport` (visible only) or `full_page`. */
  type: ScreenshotType
  /** Custom viewport. If omitted, the `device_mode` defaults are used. */
  viewport?: ScreenshotViewport
  /** Emulate desktop or mobile. Defaults to `desktop`. */
  device_mode?: ScreenshotDeviceMode
  /**
   * `light` (the default) or `dark`. `dark` asks the site for its dark theme,
   * if it has one, and the screenshot shows it. A site without a dark theme,
   * or whose dark theme is only a switch on the page, looks the same as with
   * `light`. When the request also asks for `extract.pdf`, the PDF shows the
   * dark theme too. No extra credits.
   */
  color_scheme?: ScreenshotColorScheme
  /**
   * @deprecated Use the top-level {@link ScrapeRequest.actions}, which takes
   * the same list and runs it at the same time. Sending a non-empty list in
   * both is a `400`. This field will be removed on 2027-02-01.
   */
  actions_before?: ScrapeAction[]
  /** Post-capture actions (e.g. slice into tiles). Maximum 1 entry. */
  actions_after?: ScreenshotAfterAction[]
}

/**
 * Machine-readable error names returned by the crawlbrulee API. Stable
 * identifiers — clients can switch on them.
 */
export type ApiErrorName =
  | 'usage_allocation_error'
  | 'request_timeout'
  | 'invalid_url'
  | 'url_too_long'
  | 'client_closed_request'
  | 'reset_password_token_expired'
  | 'user_not_found'
  | 'unsupported_url_schema'
  | 'url_credentials_not_supported'
  | 'blocked_url'
  | 'scrape_error'
  | 'job_failed'
  | 'incorrect_login_method_used'
  | 'not_found'
  | 'invalid_credentials'
  | 'resource_already_exists'
  | 'access_denied'
  | 'internal_server_error'
  | 'service_unavailable'
  | 'too_many_requests'
  | 'unsupported_content'
  | 'unsupported_screenshot_output'
  | 'unsupported_pdf_output'
  | 'validation_error'
  | 'antibot_blocked'
  | 'too_many_redirects'
  | 'page_too_large'
  | 'target_unreachable'
  | 'zero_data_retention_not_enabled'
  | 'queue_full'

/** Reason a usage allocation was denied (when `error_name = usage_allocation_error`). */
export type UsageAllocationReason =
  | 'credit_limit'
  | 'concurrency_limit'
  | 'duplicate_reservation'
  | 'internal_error'

/** Snapshot of the org's current usage at the moment the error was raised. */
export interface UsageLimitDetails {
  /** Current credit usage in the billing period. */
  current_usage?: number
  /** Credits currently reserved by in-flight jobs. */
  current_reserved?: number
  /** Maximum credits allowed in the billing period. */
  max_credits?: number
  /** Number of currently running concurrent jobs. */
  current_concurrent?: number
  /** Maximum concurrent jobs allowed. */
  max_concurrent?: number
}

/** Discriminated detail for `error_name = usage_allocation_error`. */
export interface UsageAllocationErrorDetails {
  error_name: 'usage_allocation_error'
  reason: UsageAllocationReason
  details?: UsageLimitDetails
}

/** Discriminated detail for `error_name = too_many_requests`. */
export interface RateLimitErrorDetails {
  error_name: 'too_many_requests'
  /** Suggested wait time before retrying. */
  retry_after_ms?: number
  /** Which rate limit was exceeded (e.g. `org`, `ip`). */
  limited_by?: string
}

/** Discriminated detail for `error_name = job_failed`: why the async job failed. */
export interface JobFailedErrorDetails {
  error_name: 'job_failed'
  /** The failure type, the same value as `error` on the job's status. See {@link AsyncJobErrorType}. */
  error: AsyncJobErrorType
}

/** Discriminated detail for `error_name = queue_full`. */
export interface QueueFullErrorDetails {
  error_name: 'queue_full'
  /** How many async jobs your account may have waiting to start. */
  max_waiting_jobs: number
}

/** Union of all known `details` payloads on an `ApiErrorResponse`. */
export type ApiErrorDetails =
  | UsageAllocationErrorDetails
  | RateLimitErrorDetails
  | JobFailedErrorDetails
  | QueueFullErrorDetails

/**
 * `'normal'` or `'high'`, on {@link ScrapeRequest} and {@link MapRequest}. See their
 * `priority` field.
 */
export type RequestPriority = 'normal' | 'high'

/**
 * Why an async job failed:
 *
 * - `'queue_timeout'`: the job waited too long to start, so it was not run. Not billed.
 *   Submit it again when fewer of your jobs are waiting.
 * - `'insufficient_credits'`: your account did not have enough credits left when the job
 *   was about to start, so it was not run. Not billed.
 * - `'scrape_failed'`: any other failure.
 *
 * More values may come later: treat one you don't know as `'scrape_failed'`.
 */
export type AsyncJobErrorType =
  | 'queue_timeout'
  | 'insufficient_credits'
  | 'scrape_failed'
  | (string & {})

/** Standard JSON error shape returned for any non-2xx response. */
export interface ApiErrorResponse {
  /** Machine-readable identifier — safe to switch on. */
  name: ApiErrorName
  /** Human-readable error message. */
  message: string
  /** Error-specific structured detail; only present for some `name`s. */
  details?: ApiErrorDetails
}
