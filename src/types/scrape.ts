import type {
  ProxyTier,
  RequestPriority,
  ResponseMeta,
  ScrapeAction,
  ScrapeActionType,
  ScreenshotRequest,
  ScreenshotType,
} from './common.js'

/**
 * What an `extract.elements` spec reads from each match: its `text` (the
 * default), its outer `html`, or one `attribute`.
 */
export type ScrapeElementOutput = 'text' | 'html' | 'attribute'

/** What every spec has, with or without `fields`. */
interface ScrapeElementSpecBase {
  /** CSS selector. At most 500 characters. */
  selector: string
  /** Return every match as a list instead of the first match. Default `false`. */
  all?: boolean
}

/**
 * A spec that reads one value from each match, with no `fields`. It is also the
 * innermost spec: {@link ScrapeElementSpec} nests `fields` up to 3 levels, and a
 * spec inside the third `fields` must be this one.
 *
 * See https://crawlbrulee.com/docs/scrape/targeted-extraction for the selector rules and limits.
 */
export interface ScrapeElementLeafSpec extends ScrapeElementSpecBase {
  /** What to read from the match. Default `text`. */
  output?: ScrapeElementOutput
  /**
   * The attribute to read, at most 100 characters. Required when `output` is
   * `attribute`, and not allowed with any other `output`. `href` and `src` come
   * back as full urls. A match without the attribute is `null`, and is left out
   * of an `all: true` list.
   */
  attribute?: string
  /** Not allowed here. Use a spec with `fields` instead. */
  fields?: never
}

/**
 * A spec with `fields`: each match becomes an object. `fields` can't be
 * combined with `output` or `attribute`, and an empty `fields` is refused.
 */
interface ScrapeElementSpecWithFields<Field> extends ScrapeElementSpecBase {
  /** Values read inside each match, by name; `:scope` reads the match itself. At least one. */
  fields: Record<string, string | Field>
  /** Not allowed with `fields`. */
  output?: never
  /** Not allowed with `fields`. */
  attribute?: never
}

/**
 * A spec inside the second `fields`. If it has `fields` of its own, that is the
 * third and last `fields`, and the specs inside it have no `fields`.
 */
export type ScrapeElementNestedFieldSpec =
  | ScrapeElementLeafSpec
  | ScrapeElementSpecWithFields<ScrapeElementLeafSpec>

/** A spec inside the first `fields` (the one on a {@link ScrapeElementSpec}). */
export type ScrapeElementFieldSpec =
  | ScrapeElementLeafSpec
  | ScrapeElementSpecWithFields<ScrapeElementNestedFieldSpec>

/**
 * The full spec for one name in `extract.elements`.
 *
 * With `fields` (instead of `output` and `attribute`, never both), each match
 * becomes an object: every field is a name and a selector read inside that
 * match; the selector `:scope` reads the match itself, for example the matched
 * element's own `href`. So a list of products can return a title, price and url per
 * product. An empty `fields` is refused. Fields nest up to 3 levels; the types
 * stop you from going deeper.
 *
 * See https://crawlbrulee.com/docs/scrape/targeted-extraction for the selector rules and limits.
 */
export type ScrapeElementSpec =
  | ScrapeElementLeafSpec
  | ScrapeElementSpecWithFields<ScrapeElementFieldSpec>

/**
 * Named values to read from the page by CSS selector, sent as
 * `extract.elements`. Each key is a name you pick; each value is a selector
 * string (the text of the first match) or a {@link ScrapeElementSpec}. The
 * values come back on {@link ScrapeResponse.elements} under the same names.
 *
 * ```ts
 * const elements: ScrapeElements = {
 *   heading: 'h1',
 *   books: {
 *     selector: 'article.book',
 *     all: true,
 *     fields: {
 *       title: { selector: 'h3 a', output: 'attribute', attribute: 'title' },
 *       price: '.price',
 *     },
 *   },
 * }
 * ```
 *
 * See https://crawlbrulee.com/docs/scrape/targeted-extraction.
 */
export type ScrapeElements = Record<string, string | ScrapeElementSpec>

/** One match read with `fields`: field name → value. */
export interface ScrapeElementObject {
  [name: string]: ScrapeElementValue
}

/**
 * The value for one name in {@link ScrapeResponse.elements}: a string, an
 * object (a spec with `fields`), a list of either (`all: true`), or `null` when
 * nothing matched (`[]` with `all: true`).
 */
export type ScrapeElementValue =
  | string
  | ScrapeElementObject
  | (string | ScrapeElementObject)[]
  | null

/**
 * Which content formats to extract from the scraped page. Every field is
 * optional; the server defaults are noted on each field. The default request
 * extracts `{ markdown: true, metadata: true }`. Naming other formats keeps
 * these two on; set `markdown: false` or `metadata: false` to turn one off.
 *
 * `extract` only selects what is returned — changing it does not change whether
 * an otherwise identical request can be served from cache. The exceptions are
 * `screenshot` and `pdf`: a cached copy answers them only when it has a
 * screenshot or PDF made with the same settings.
 */
export interface ScrapeExtract {
  /** Extract page metadata (title, description, OG/Twitter tags, etc.). Default `true`. */
  metadata?: boolean
  /** Extract cleaned HTML: the page body with scripts, styles, ads and cookie banners removed. Default `false`. */
  cleaned_html?: boolean
  /** Extract the page as clean Markdown. Default `true`. */
  markdown?: boolean
  /**
   * Return the page HTML with its classes and attributes, after `cleanup` and
   * after any `actions`. Default `false`. Scripts and styles are removed,
   * except the JSON-LD blocks (`<script type="application/ld+json">`), which
   * are kept up to 100 KB per page. Capped at 10 000 000 characters per page;
   * past that the HTML is truncated at a tag boundary and a
   * `raw_html_truncated` warning is returned. For the page without cleanup,
   * set `cleanup.ads_and_popups` to `false` and send no
   * `cleanup.exclude_selectors` (see {@link ScrapeCleanup}).
   */
  raw_html?: boolean
  /**
   * Extract the links found on the page. Default `false`. At most 30 000 links
   * per page — beyond that the list is truncated and a `links_truncated`
   * warning is returned.
   */
  links?: boolean
  /**
   * Extract the inline images found on the page. Default `false`. Image URLs
   * preserve their query string, and document-relative `src`s are resolved
   * against the full page URL (browser parity) — same rules as `links`. At most
   * 10 000 images per page — beyond that the list is truncated and an
   * `inline_images_truncated` warning is returned.
   */
  images?: boolean
  /**
   * Named values to read from the page by CSS selector. They come back on the
   * top-level `elements` field under the same names. Read after `cleanup`, from
   * the same page as `links` and `images`. No extra credits, also when the
   * page comes from cache. See {@link ScrapeElements} and
   * https://crawlbrulee.com/docs/scrape/targeted-extraction.
   */
  elements?: ScrapeElements
  /** Capture a screenshot. Omit to skip; set to a `ScreenshotRequest` to enable. */
  screenshot?: ScreenshotRequest
  /**
   * Save the page as a PDF. Omit to skip; set to a {@link PdfRequest} to
   * enable, where `{}` takes every default. The PDF comes back on the
   * top-level `pdf` field. See {@link PdfRequest}.
   */
  pdf?: PdfRequest
}

/**
 * How a PDF lays out the page:
 *
 * - `pages` (the default): the page on sheets of paper, laid out as in the
 *   browser window and shrunk to fit the paper width.
 * - `single_page`: one page as wide as the browser window and as tall as the
 *   web page, up to 15 000 px.
 */
export type PdfLayout = 'pages' | 'single_page'

/** Paper size for a PDF with `layout: 'pages'`. */
export type PdfPaper = 'a4' | 'letter'

/**
 * Which style of the site a PDF shows: `screen` (the default), the page as it
 * looks on screen, or `print`, the site's own print style.
 */
export type PdfMedia = 'screen' | 'print'

/**
 * PDF settings. Pass this on `extract.pdf`; `{}` takes every default.
 *
 * The PDF is a real document with selectable text and working links,
 * backgrounds printed, and no header or footer added. The request runs in a
 * browser. It costs what a screenshot costs, and a PDF and a screenshot in one
 * request are billed once. When the PDF can't be made (it would be over 50 MB,
 * it takes too long, or the page could not be loaded), the rest of the scrape
 * still comes back with the `pdf_unavailable` warning, and the request costs
 * what it costs without the PDF.
 *
 * A cached copy of the page answers only when it has a PDF made with the same
 * settings, in the same browser window (the screenshot's `device_mode`,
 * `viewport` and `color_scheme`, when the request also asks for a screenshot).
 * `cache.max_age: 0` always makes a new one.
 *
 * A PDF on its own is made with the light theme: the PDF has no color setting
 * of its own.
 * When the same request also asks for a screenshot with
 * `color_scheme: 'dark'`, the PDF is dark too.
 *
 * ```ts
 * const pdf: PdfRequest = { paper: 'letter', landscape: true }
 * ```
 */
export interface PdfRequest {
  /**
   * `pages` (default): the page on sheets of paper, laid out as in the browser
   * window (the desktop default, or the screenshot's device and viewport when
   * the request also asks for one) and shrunk to fit the paper width.
   * `single_page`: one page as wide as the browser window and as tall as the
   * web page, up to 15 000 px; a taller page goes on over more pages, with the
   * `pdf_single_page_overflow` warning.
   */
  layout?: PdfLayout
  /** Paper size for `layout: 'pages'`. Defaults to `a4`. Not allowed with `single_page`. */
  paper?: PdfPaper
  /**
   * Turn the paper sideways, for `layout: 'pages'`. Defaults to `false`. Not
   * allowed with `single_page`.
   */
  landscape?: boolean
  /**
   * `screen` (default): the page as it looks on screen. `print`: the site's
   * own print style, which on many sites hides menus and images; a site
   * without one looks as on screen.
   */
  media?: PdfMedia
}

/**
 * What is removed from the page, once, when it has loaded: before any output
 * is built and before the `actions` run. A page a click loads is cleaned when
 * it loads. Something the page adds later, such as a popup that opens after a
 * delay, is not removed.
 *
 * Applies to every output on every engine: `markdown`, `cleaned_html`,
 * `raw_html`, `metadata`, `links`, `images`, `elements`, the screenshot and
 * the PDF. To get the page without cleanup, set `ads_and_popups` to `false`
 * and send no `exclude_selectors`.
 */
export interface ScrapeCleanup {
  /**
   * Remove ads, cookie banners, consent dialogs and chat widgets. Defaults to
   * `true` server-side. Set it to `false` to get the page as-is, or to get
   * past a site that refuses to serve content to an ad-blocking client.
   */
  ads_and_popups?: boolean
  /**
   * CSS selectors whose elements are removed before anything is captured. Use
   * it for a banner or widget `ads_and_popups` does not recognise. Standard
   * CSS only: a selector browsers do not support, such as `:contains()`,
   * removes nothing. An element removed here can't be used by an action
   * later: a `click` on it fails.
   *
   * At most 100 selectors, each at most 500 characters. A cached result is
   * only reused for a request that removes the same selectors.
   */
  exclude_selectors?: string[]
}

/**
 * Cache settings for a scrape request. `max_age` is the only cache control.
 * A cached result has to match the url, the screenshot setup (type, viewport,
 * device mode, color scheme), the PDF settings, `cleanup.ads_and_popups`,
 * `cleanup.exclude_selectors` and `location.locale`, and `require_js: true`
 * only matches browser-rendered results. A request with `actions` (or the
 * deprecated `extract.screenshot.actions_before`) that do something, or with
 * `headers` or `cookies`, never reads from or writes to the cache. An empty
 * list, a `wait` of 0 or a `scroll` of 0 pixels does not count.
 */
export interface ScrapeCache {
  /**
   * Maximum cache age. Either a number of seconds (non-negative integer) or
   * an ISO-8601 datetime cutoff — cached entries older than this are skipped.
   * Defaults to 2 days when omitted.
   */
  max_age?: number | string
}

/** Optional locale + country emulation for the scrape. */
export interface ScrapeLocation {
  /**
   * BCP-47 locale (e.g. `en-US`, `de-DE`, `pt-BR`): the language to ask the
   * site for.
   */
  locale?: string
  /**
   * ISO 3166-1 alpha-2 country code (e.g. `US`, `DE`, `BR`). Drives the
   * emulated browser timezone. Case-insensitive.
   */
  country?: string
}

/**
 * One cookie to send to the site, sent as `cookies` on a scrape request. The
 * `name` can't be empty. The `value` may not hold `;` or start or end with a
 * space. See https://crawlbrulee.com/docs/scrape/custom-headers-and-cookies.
 */
export interface ScrapeCookie {
  name: string
  value: string
}

/** Request body for `POST /api/scrape` (and `POST /api/scrape/async`). */
export interface ScrapeRequest {
  /**
   * The URL to scrape. Known tracking parameters are removed before the page is
   * fetched, so they reach neither the target site nor the cache. Every other query
   * parameter is kept verbatim.
   */
  url: string
  /** Which content formats to extract. Defaults to `markdown + metadata`. */
  extract?: ScrapeExtract
  /** Cache settings for this request. */
  cache?: ScrapeCache
  /**
   * Go straight to a headless browser to render JavaScript before scraping.
   * Without it, we still move to a browser on our own when a page needs one;
   * set it when you already know the page needs JavaScript, to save time.
   * Default `false`.
   */
  require_js?: boolean
  /**
   * What is removed from the page when it has loaded, before any output is
   * built and before the `actions` run. Shapes every output, `raw_html`,
   * `metadata`, the screenshot and the PDF included. See {@link ScrapeCleanup}.
   */
  cleanup?: ScrapeCleanup
  /**
   * Things to do on the page, in order, before it is read: `wait`, `scroll`,
   * `wait_for` (an element), `hover`, `click`, `type` (text into a field) and
   * `select` (an option of a dropdown). To fill in and send a form, such as a
   * search box, `type` into the field, then `click` its button. Every output,
   * the screenshot and the PDF included, shows the page as the actions left it.
   *
   * - Up to 12 actions, and 60 s for the whole list, waits, scroll durations
   *   and typing included.
   * - A list with an action that does something runs in a browser, so it is
   *   billed as a browser scrape, and never reads from or writes to the cache.
   *   The actions themselves cost no extra credits.
   * - The actions run after `cleanup`. A popup that opens later can still be in
   *   the way of a click, so click its close button first.
   * - An action that fails stops the list: the page still comes back as it is
   *   then, billed as usual, with the `actions_incomplete` warning. Mark an
   *   action `optional` to go on past it. The response reports each action in
   *   {@link ScrapeResponse.actions}.
   * - A click (or a `type` or `select` whose page sends the form) that loads a
   *   new page is followed: the response is that page, and the rest of the list
   *   runs there. A click that opens a new tab is ignored.
   * - If a try fails and we try again, the actions run again from the start,
   *   so don't use them for anything that must happen only once, such as an
   *   order.
   * - A request that `type`s has a lower rate limit of its own.
   *
   * See https://crawlbrulee.com/docs/scrape/actions.
   */
  actions?: ScrapeAction[]
  /**
   * Proxy tier. Defaults to `auto`: we start with the lightest way to get the
   * page and step up our effort on our own when a site needs more (a stronger
   * proxy, a real browser, or both), billed at the delivered tier. `basic` or
   * `advanced` pins the tier.
   */
  proxy?: ProxyTier
  /** Optional locale + country emulation. */
  location?: ScrapeLocation
  /**
   * Keeps the result out of the shared cache; anything stored to deliver it is
   * kept for 24 hours, then deleted. Adds 1 credit. Must be enabled for your
   * organization, or the request fails with {@link ZeroDataRetentionNotEnabledError}.
   * See https://crawlbrulee.com/docs/zero-data-retention.
   */
  zero_data_retention?: boolean
  /**
   * Your own HTTP headers to send to the site with the request, for example
   * `Authorization`, an api key, or a fixed `User-Agent` that the site has on
   * an allowlist. Sent only to the origin of `url`
   * (same scheme, host and port), or to its https version when `url` is http,
   * and not on a redirect to another origin.
   *
   * Up to 10 headers; headers and cookies together up to 16384 bytes. Values
   * are printable ASCII, with no space or tab at either end. A `Referer` must be
   * the full http or https url of a public page, with no username or password.
   * Use `cookies` for cookies and `location.locale` for the language. `Range`,
   * conditional headers such as `If-None-Match`, and headers a browser doesn't
   * let a web page set can't be set here either: a `400`
   * ({@link ValidationError}) names the header. Your own `User-Agent` can lower
   * the success rate and adds the `custom_user_agent` warning. Never put
   * secrets in the `User-Agent`.
   *
   * A request with headers or cookies never reads from or writes to the
   * cache. On a plain http url they travel unencrypted.
   * See https://crawlbrulee.com/docs/scrape/custom-headers-and-cookies.
   */
  headers?: Record<string, string>
  /**
   * Your own cookies to send to the site with the request. Sent only to
   * the host of `url`. Cookies the site sets while redirecting are not kept.
   *
   * Up to 20 cookies, each up to 4096 bytes (name and value), counted toward
   * the limit on `headers`. A `__Secure-`, `__Host-` or `__Http-` cookie needs
   * an https url. A request with headers or cookies never reads from or writes
   * to the cache. See https://crawlbrulee.com/docs/scrape/custom-headers-and-cookies.
   */
  cookies?: ScrapeCookie[]
  /**
   * What to do when every concurrency slot of your plan is in use, for example when you run
   * async jobs at your account's maximum concurrency. `'normal'` (the default) fails at once
   * with a 429 {@link UsageAllocationError} (`reason: 'concurrency_limit'`). `'high'` waits up
   * to 30 seconds for a free slot, ahead of your waiting async jobs, instead of failing at
   * once; if none frees up in that time, it fails the same way. Same price. A `'high'` call
   * can take up to 30 seconds longer, so give a `timeoutMs` you set that much more room.
   * See https://crawlbrulee.com/docs/rate-limits#priority.
   */
  priority?: RequestPriority
}

/**
 * Per-job completion webhook, attached when submitting an ASYNC scrape via
 * {@link Crawlbrulee.scrapeAsync}. Async-only: the synchronous `scrape()`
 * response IS the notification, so {@link ScrapeRequest} deliberately omits
 * this field and the sync `/api/scrape` endpoint rejects it.
 *
 * Configure the signing secret used for deliveries in the dashboard
 * (Account → Webhooks) — there is no per-request secret.
 */
export interface AsyncScrapeWebhook {
  /**
   * Endpoint that receives a single signed `POST` when the job reaches a
   * terminal state. Must be an `http`/`https` URL (HTTPS is required in
   * production) of at most 2048 characters. The body is a
   * `scrape.complete` envelope signed with your organization webhook secret
   * on the `X-Cwbl-Signature` header — verify it with `verifyWebhookSignature`.
   */
  url: string
  /**
   * Opaque correlation object echoed verbatim in the webhook payload's
   * `data.metadata`. Must serialize to at most 2048 bytes (UTF-8 JSON). Use it
   * to route deliveries without keeping your own `job_id` mapping.
   */
  metadata?: Record<string, unknown>
}

/**
 * Request body for `POST /api/scrape/async`: a {@link ScrapeRequest} plus an
 * optional per-job completion {@link AsyncScrapeWebhook}. The `webhook` field
 * is async-only and is not accepted by the synchronous `scrape()` endpoint.
 * It has no `priority`: the api refuses it on async jobs, which wait their turn.
 */
export interface AsyncScrapeRequest extends Omit<ScrapeRequest, 'priority'> {
  /** Optional completion webhook delivered when this job finishes. */
  webhook?: AsyncScrapeWebhook
}

/** Viewport metadata returned alongside a captured screenshot. */
export interface ScreenshotViewportInfo {
  width: number
  height: number
  device_scale_factor: number
}

/** Image-level properties of a captured screenshot (or tile). */
export interface ScreenshotProperties {
  /** File name of the image asset. */
  file_name: string
  /** MIME type (e.g. `image/png`). */
  mime: string
  /** Image width in pixels. */
  width: number
  /** Image height in pixels. */
  height: number
  /** Viewport dimensions used during capture. */
  viewport: ScreenshotViewportInfo
}

/** One horizontal tile of a sliced full-page screenshot. */
export interface ScreenshotSlice {
  /** 0-based row index of this slice. */
  row_nr: number
  /**
   * Signed URL to download this slice image. Expires 24 hours after the scrape (for an async scrape, 24 hours after
   * it was submitted). Download the image; don't keep the link.
   */
  url: string
  type: 'slice'
  /** Image-level properties of this slice. */
  properties: ScreenshotProperties
}

/** Result block returned when a screenshot was requested. */
export interface ScreenshotResult {
  /**
   * Signed URL to download the full screenshot image. Expires 24 hours after the scrape (for an async scrape, 24 hours
   * after it was submitted). Download the image; don't keep the link.
   */
  url: string
  /** Capture mode that was used. */
  type: ScreenshotType
  /** Image-level properties of the full screenshot. */
  properties: ScreenshotProperties
  /** Tile slices, present only when the `slice` `actions_after` was requested. */
  slices?: ScreenshotSlice[]
}

/** Result block returned when a PDF was requested and could be made. */
export interface PdfResult {
  /**
   * Signed URL to download the PDF. Expires 24 hours after the scrape (for an
   * async scrape, 24 hours after it was submitted; fetching the result again
   * does not extend it). Download the file; don't keep the link.
   */
  url: string
  /** Size of the PDF file in bytes. */
  bytes: number
}

/** A single inline image discovered on the page. */
export interface PageInlineImage {
  /**
   * Absolute URL of the image, query string preserved. Document-relative
   * `src`s are resolved against the full page URL (browser parity).
   */
  url: string
  /** Alt text of the image, or `null` if not set. */
  alt: string | null
}

/** A single link discovered on the page. */
export interface PageLink {
  /** Anchor text of the link. */
  text: string
  /**
   * The link URL as written on the page, resolved to an absolute URL.
   * Verbatim otherwise: query string, fragment, and duplicates are preserved.
   * Non-http(s) hrefs (`mailto:`, `tel:`, …) are dropped.
   */
  href: string
  /**
   * Whether the link points to the same domain as the scraped page. `www` and
   * the bare domain are equivalent; other subdomains are external.
   */
  internal: boolean
}

/** Structured page metadata extracted from `<head>`. */
export interface ScrapeMetadata {
  title?: string
  description?: string
  keywords?: string[]
  canonical?: string

  og_url?: string
  og_title?: string
  og_description?: string
  og_type?: string
  og_site_name?: string
  og_locale?: string
  og_locale_alternate?: string[]
  og_image?: string

  author?: string
  date_modified?: string
  date_published?: string

  twitter_site?: string
  twitter_card?: string
  twitter_description?: string
  twitter_title?: string
  twitter_image?: string

  robots?: string
  favicon_url?: string | null
}

/**
 * Non-error notices returned on {@link ScrapeResponse.warnings}. Stable codes —
 * safe to switch on. They come in three groups.
 *
 * Truncation — the output is there, but capped:
 *
 * - `screenshot_truncated` — a long page exceeded the scrolling-screenshot
 *   height cap.
 * - `links_truncated` — the page had more than 30 000 links.
 * - `inline_images_truncated` — the page had more than 10 000 inline images.
 * - `raw_html_truncated` — the page body exceeded 10 000 000 characters of HTML.
 * - `elements_truncated` — at least one `elements` value hit a limit: a list
 *   was cut, or a value too large to return is `null` (never cut short). See
 *   https://crawlbrulee.com/docs/scrape/targeted-extraction for the limits.
 * - `pdf_single_page_overflow` — a `single_page` PDF was taller than the
 *   15 000 px page limit, so it goes on over more pages.
 *
 * Unavailability — that section's extraction failed, so the field is omitted
 * or empty while the rest of the scrape succeeded. These let you tell "the page
 * had none" apart from "we couldn't read them":
 *
 * - `links_unavailable` — link extraction failed.
 * - `inline_images_unavailable` — image extraction failed.
 * - `metadata_unavailable` — metadata extraction failed.
 * - `screenshot_unavailable` — a screenshot was asked for, but the page came
 *   back without one. The rest of the result is there.
 * - `pdf_unavailable` — a PDF was asked for, but the page came back without
 *   one: it would have been over 50 MB, it did not finish in time, or the page
 *   could not be loaded in a browser (the site answered an empty error page,
 *   for example). The rest of the result is there.
 *
 * Request notices:
 *
 * - `custom_user_agent`: the request set its own `User-Agent` header; this
 *   can lower the success rate.
 * - `actions_incomplete`: at least one action in `actions` failed or never
 *   ran. {@link ScrapeResponse.actions} says which, and the page is the one
 *   the actions left.
 *
 * The page body has no such code: if it can't be extracted the scrape fails
 * outright rather than returning a hollow `200`, and isn't billed.
 *
 * `metadata_truncated` is deprecated: metadata no longer has a size limit of
 * its own, so new scrapes never send it. It stays in the union because results
 * stored before that change can still carry it. Don't rely on it in new code.
 */
export type ScrapeWarningCode =
  | 'screenshot_truncated'
  | 'links_truncated'
  | 'inline_images_truncated'
  | 'raw_html_truncated'
  | 'metadata_truncated'
  | 'elements_truncated'
  | 'pdf_single_page_overflow'
  | 'links_unavailable'
  | 'inline_images_unavailable'
  | 'metadata_unavailable'
  | 'screenshot_unavailable'
  | 'pdf_unavailable'
  | 'custom_user_agent'
  | 'actions_incomplete'

/**
 * What happened to one action:
 *
 * - `ok`: it was done.
 * - `failed`: it could not be done, for example its element was not found or
 *   was covered by something else, or the page a click loaded failed to load.
 * - `skipped`: it could not be done, but it was `optional`, so the list went
 *   on. A `hover` is always skipped on a mobile device, which has no mouse.
 * - `not_run`: the list never got to it.
 */
export type ScrapeActionStatus = 'ok' | 'failed' | 'skipped' | 'not_run'

/** One entry of {@link ScrapeResponse.actions}. */
export interface ScrapeActionResult {
  /** The action type, as sent. */
  type: ScrapeActionType
  /** What happened to it. */
  status: ScrapeActionStatus
}

/**
 * Successful response from `POST /api/scrape` and `GET /api/scrape/result/:jobId`.
 *
 * A successful response means we reached the site and got its final page —
 * whatever status the site answered with. A 404, 410, 401 or 503 page comes
 * back here with its content, and the site's own status is in
 * {@link ScrapeResponse.page_status_code}. It is not thrown as an error.
 */
export interface ScrapeResponse {
  /**
   * The URL that was actually scraped, after any redirects, in cleaned
   * canonical form (tracking params and fragment removed) — the base that
   * `links`, `images`, and `internal` labels are computed against.
   */
  url: string
  /** The URL you requested, echoed verbatim — before any redirects. */
  requested_url: string
  /**
   * The HTTP status the target site answered with for the final page, after
   * redirects. When the page is rendered in a browser, it is the status of the
   * main document, not of images or scripts.
   *
   * A page the site really served is a successful result, whatever its
   * status: a 404 page comes back here as `404` with its content — it is not
   * thrown as an error. Check this field when the page's status matters to
   * you, for example `if (page.page_status_code === 404)`.
   *
   * Billing follows this status: 2xx and 4xx pages are billed, except 403,
   * 407, 408, 429, 444 and 451; 5xx pages are never billed.
   *
   * Optional only because older api versions do not send it.
   */
  page_status_code?: number
  /** `Content-Type` header returned by the origin. */
  content_type?: string
  /**
   * Extract fields that were requested but aren't supported for this
   * content type (e.g. asking for `metadata` or `elements` of a JSON file).
   */
  unsupported_fields?: string[]
  /** Page content converted to clean Markdown (when `extract.markdown`, on by default). */
  markdown?: string
  /** Cleaned HTML of the main page content (when `extract.cleaned_html`). */
  cleaned_html?: string
  /**
   * The page HTML with its classes and attributes, after `cleanup` and after
   * any `actions` (when `extract.raw_html`). Scripts and styles are removed,
   * except the JSON-LD blocks (`<script type="application/ld+json">`), kept
   * up to 100 KB per page. Truncated at a tag boundary past 10 000 000
   * characters, with a `raw_html_truncated` warning.
   */
  raw_html?: string
  /** Inline images discovered on the page (when `extract.images`). */
  images?: PageInlineImage[]
  /** Links discovered on the page (when `extract.links`). */
  links?: PageLink[]
  /**
   * The values asked for in `extract.elements`, under the same names. Every
   * requested name is present, at every level of `fields`; a name with no
   * match is `null` (`[]` with `all: true`). See {@link ScrapeElementValue}.
   */
  elements?: Record<string, ScrapeElementValue>
  /**
   * Captured screenshot (when `extract.screenshot`). In rare cases a screenshot
   * can't be captured; when you also requested other outputs those are still
   * returned and this field is left out (so it reads back as `undefined`), with
   * a `screenshot_unavailable` warning on `warnings` to tell this case apart —
   * guard with `page.screenshot?.url`. A screenshot-only request (every other
   * format off: `markdown: false` and `metadata: false`, and no `cleaned_html`,
   * `raw_html`, `links`, `images` or `elements`) that can't deliver fails
   * instead of returning an empty response: a `422`
   * with `unsupported_screenshot_output` when the content type can't be
   * screenshotted, a `500` when the capture itself failed — and isn't billed.
   * A request with only a screenshot and a PDF counts as screenshot-only here.
   *
   * An async job like that ends `failed` and isn't billed either: reading its
   * result throws the same `422` ({@link ValidationError}) when the content
   * type can't be captured, or a `400` `job_failed` when no capture could be
   * made.
   */
  screenshot?: ScreenshotResult
  /**
   * The PDF of the page (when `extract.pdf` and it could be made). When it
   * can't be made, this field is left out and `warnings` carries
   * `pdf_unavailable`, while the rest of the scrape comes back. Guard with
   * `page.pdf?.url`. A PDF-only request (every other format off:
   * `markdown: false` and `metadata: false`, and no `cleaned_html`,
   * `raw_html`, `links`, `images`, `elements` or screenshot) whose content
   * type can't be made into a PDF fails with a `422`
   * `unsupported_pdf_output` ({@link ValidationError}) and isn't billed; when
   * no PDF could be made, it fails with a `500` and isn't billed.
   *
   * An async job like that ends `failed` and isn't billed either: reading its
   * result throws the same `422` when the content type can't be made into a
   * PDF, or a `400` `job_failed` when no PDF could be made.
   */
  pdf?: PdfResult
  /** Extracted page metadata (when `extract.metadata`, on by default). */
  metadata?: ScrapeMetadata
  /**
   * What happened to each action the request sent, in the same order. Present
   * only when the request sent actions. When any action is `failed` or
   * `not_run`, `warnings` has `actions_incomplete`. When the page could not be
   * loaded in a browser and was fetched without one, every action that acts on
   * the page is `not_run`.
   */
  actions?: ScrapeActionResult[]
  /**
   * Non-error notices about the scrape: an output was capped (`*_truncated`,
   * `pdf_single_page_overflow`), could not be extracted (`*_unavailable`), or
   * not every action ran (`actions_incomplete`);
   * see {@link ScrapeWarningCode}
   * for what each one means. The codes are stable and safe to switch on, but
   * the array stays widened to `string` so a newly introduced code doesn't
   * break your build.
   *
   * Warnings are stored with the result, so cache hits and async result
   * fetches carry them too, filtered to the outputs you requested —
   * `raw_html_truncated` always surfaces, since a truncated body also feeds
   * `markdown` and `cleaned_html`.
   */
  warnings?: (ScrapeWarningCode | (string & {}))[]
  /**
   * Response metadata. Carries `usage`: the credits charged
   * (`total_credit_cost`) and how they add up (`engine_credit_cost`,
   * `proxy_multiplier`, `screenshot_slicing_credit_cost`), plus the billed
   * `engine` and the resolved `proxy` tier. See `Usage`.
   */
  response_meta: ResponseMeta
}
