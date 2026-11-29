import { describe, expect, expectTypeOf, it, vi } from 'vitest'

import type {
  ScrapeAction,
  ScrapeActionResult,
  ScrapeActionStatus,
  ScrapeActionType,
  ScrapeRequest,
  ScrapeResponse,
  ScrapeWarningCode,
  ScreenshotBeforeAction,
  ScreenshotRequest,
  ScreenshotScrollAction,
} from '../src/index.js'
import { buildClient, createFetchQueue, jsonResponse, lastCallOf } from './helpers.js'

const searchActions: ScrapeAction[] = [
  { type: 'click', selector: 'button.close-newsletter', optional: true },
  { type: 'type', selector: 'input[name=q]', text: 'night garden', clear: true },
  { type: 'click', selector: 'form.search button' },
  { type: 'wait_for', selector: 'article.book' },
  { type: 'scroll', to: 'bottom', duration_ms: 2000 },
  { type: 'scroll', pixels: -400 },
  { type: 'hover', selector: 'nav .menu' },
  { type: 'hover', x: 10, y: 20 },
  { type: 'select', selector: 'select#sort', value: 'price' },
  { type: 'select', selector: 'select#size', label: 'Large' },
  { type: 'wait', ms: 500 },
]

const actionsResult = {
  url: 'https://shop.example.com/books/?q=night+garden',
  requested_url: 'https://shop.example.com/books/',
  page_status_code: 200,
  markdown: '# Results',
  actions: [
    { type: 'click', status: 'skipped' },
    { type: 'type', status: 'ok' },
    { type: 'click', status: 'ok' },
    { type: 'wait_for', status: 'failed' },
    { type: 'scroll', status: 'not_run' },
  ],
  warnings: ['actions_incomplete'],
  response_meta: { usage: { total_credit_cost: 3, engine: 'browser', proxy: 'basic' } },
}

describe('actions — request', () => {
  it('scrape sends the top-level actions as-is', async () => {
    const q = createFetchQueue()
    q.enqueue(jsonResponse(actionsResult))
    const client = buildClient(q.fetch)

    await client.scrape({ url: 'https://shop.example.com/books/', actions: searchActions })

    const { url, init } = lastCallOf(q.mock)
    expect(url).toBe('https://api.test.example/api/scrape')
    expect(JSON.parse(init.body as string)).toEqual({
      url: 'https://shop.example.com/books/',
      actions: searchActions,
    })
  })

  it('scrapeAsync sends the top-level actions as-is', async () => {
    const q = createFetchQueue()
    q.enqueue(jsonResponse({ job_id: 'job-act' }, 202))
    const client = buildClient(q.fetch)

    await client.scrapeAsync({ url: 'https://shop.example.com/books/', actions: searchActions })

    const { url, init } = lastCallOf(q.mock)
    expect(url).toBe('https://api.test.example/api/scrape/async')
    expect(JSON.parse(init.body as string).actions).toEqual(searchActions)
  })

  it('types actions as an optional list of ScrapeAction', () => {
    expectTypeOf<ScrapeRequest['actions']>().toEqualTypeOf<ScrapeAction[] | undefined>()
    expectTypeOf<ScrapeActionType>().toEqualTypeOf<
      'wait' | 'scroll' | 'wait_for' | 'hover' | 'click' | 'type' | 'select'
    >()
  })

  it('rejects the combinations the api refuses', () => {
    // @ts-expect-error scroll takes pixels or to, not both
    const a: ScrapeAction = { type: 'scroll', pixels: 1, to: 'top' }
    // @ts-expect-error hover takes a selector or x and y, not both
    const b: ScrapeAction = { type: 'hover', selector: 'a', x: 1, y: 2 }
    // @ts-expect-error hover needs y with x
    const c: ScrapeAction = { type: 'hover', x: 1 }
    // @ts-expect-error select takes value or label, not both
    const d: ScrapeAction = { type: 'select', selector: 's', value: 'a', label: 'b' }
    // @ts-expect-error select needs value or label
    const e: ScrapeAction = { type: 'select', selector: 's' }
    // @ts-expect-error click needs a selector
    const f: ScrapeAction = { type: 'click' }
    // @ts-expect-error type needs text
    const g: ScrapeAction = { type: 'type', selector: 'input' }
    // @ts-expect-error scroll needs pixels or to
    const h: ScrapeAction = { type: 'scroll', duration_ms: 500 }
    expect([a, b, c, d, e, f, g, h]).toHaveLength(8)
  })

  it('keeps the deprecated screenshot.actions_before on the same list', () => {
    expectTypeOf<ScreenshotRequest['actions_before']>().toEqualTypeOf<ScrapeAction[] | undefined>()
  })

  it('keeps the deprecated action names at their old shapes', () => {
    expectTypeOf<ScreenshotScrollAction['pixels']>().toEqualTypeOf<number>()
    expectTypeOf<ScreenshotBeforeAction['type']>().toEqualTypeOf<'wait' | 'scroll'>()
    expectTypeOf<ScreenshotBeforeAction>().toExtend<ScrapeAction>()
  })
})

describe('actions — response', () => {
  it('returns what happened to each action, with actions_incomplete', async () => {
    const q = createFetchQueue()
    q.enqueue(jsonResponse(actionsResult))
    const client = buildClient(q.fetch)

    const page = await client.scrape({
      url: 'https://shop.example.com/books/',
      actions: searchActions.slice(0, 5),
    })

    expect(page.actions).toEqual(actionsResult.actions)
    expect(page.warnings).toContain('actions_incomplete')
  })

  it('getScrapeResult returns the actions report', async () => {
    const q = createFetchQueue()
    q.enqueue(jsonResponse(actionsResult))
    const client = buildClient(q.fetch)

    const page = await client.getScrapeResult('job-act')

    expect(page.actions?.map(a => a.status)).toEqual(['skipped', 'ok', 'ok', 'failed', 'not_run'])
  })

  it('waitForScrape returns the actions report from the finished job', async () => {
    vi.useFakeTimers()
    try {
      const q = createFetchQueue()
      q.enqueue(
        jsonResponse({ job_id: 'job-act', status: 'done', created_at: '2026-01-01T00:00:00.000Z' })
      )
      q.enqueue(jsonResponse(actionsResult))
      const client = buildClient(q.fetch)

      const pending = client.waitForScrape('job-act', { intervalMs: 1 })
      await vi.runAllTimersAsync()
      const page = await pending

      expect(page.actions).toEqual(actionsResult.actions)
      expect(page.warnings).toContain('actions_incomplete')
    } finally {
      vi.useRealTimers()
    }
  })

  it('types the actions report', () => {
    expectTypeOf<ScrapeResponse['actions']>().toEqualTypeOf<ScrapeActionResult[] | undefined>()
    expectTypeOf<ScrapeActionStatus>().toEqualTypeOf<'ok' | 'failed' | 'skipped' | 'not_run'>()
    expectTypeOf<'actions_incomplete'>().toExtend<ScrapeWarningCode>()
  })
})
