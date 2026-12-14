import { describe, expect, it } from 'vitest'

import {
  CrawlbruleeError,
  JobFailedError,
  QueueFullError,
  RateLimitError,
  type AsyncScrapeRequest,
  type ScrapeCompleteWebhook,
} from '../src/index.js'

import { buildClient, createFetchQueue, jsonResponse, lastCallOf } from './helpers.js'

const sentBody = (mock: Parameters<typeof lastCallOf>[0]) =>
  JSON.parse(lastCallOf(mock).init.body as string) as Record<string, unknown>

const usage = {
  total_credit_cost: 1,
  engine_credit_cost: 1,
  proxy_multiplier: 1,
  zero_data_retention_credit_cost: 0,
  engine: 'http',
  proxy: 'basic',
}

describe('priority on scrape and map', () => {
  it('sends priority on a sync scrape', async () => {
    const q = createFetchQueue()
    q.enqueue(jsonResponse({ url: 'https://example.com/', response_meta: { usage } }))
    const client = buildClient(q.fetch)

    await client.scrape({ url: 'https://example.com', priority: 'high' })

    expect(sentBody(q.mock)).toMatchObject({ priority: 'high' })
  })

  it('sends priority on a map', async () => {
    const q = createFetchQueue()
    q.enqueue(jsonResponse({ links: [], response_meta: { usage } }))
    const client = buildClient(q.fetch)

    await client.map({ url: 'https://example.com', priority: 'high' })

    expect(sentBody(q.mock)).toMatchObject({ priority: 'high' })
  })

  it('sends no priority when it is left out', async () => {
    const q = createFetchQueue()
    q.enqueue(jsonResponse({ url: 'https://example.com/', response_meta: { usage } }))
    const client = buildClient(q.fetch)

    await client.scrape({ url: 'https://example.com' })

    expect(sentBody(q.mock)).not.toHaveProperty('priority')
  })

  it('has no priority on the async request type', () => {
    // @ts-expect-error async jobs don't take priority
    const request: AsyncScrapeRequest = { url: 'https://example.com', priority: 'high' }
    expect(request.url).toBe('https://example.com')
  })
})

describe('queue_full on async submit', () => {
  it('raises QueueFullError with the limit, not a RateLimitError', async () => {
    const q = createFetchQueue()
    q.enqueue(
      jsonResponse(
        {
          name: 'queue_full',
          message: 'Your account has reached its limit of 1,500 async jobs waiting to start.',
          details: { error_name: 'queue_full', max_waiting_jobs: 1500 },
        },
        429
      )
    )
    const client = buildClient(q.fetch)

    const err = await client.scrapeAsync({ url: 'https://example.com' }).catch((e: unknown) => e)

    expect(err).toBeInstanceOf(QueueFullError)
    expect(err).toBeInstanceOf(CrawlbruleeError)
    expect(err).not.toBeInstanceOf(RateLimitError)
    expect(err).toMatchObject({ status: 429, errorName: 'queue_full', maxWaitingJobs: 1500 })
  })
})

describe('a failed async job says why', () => {
  const failedStatus = (error: string, errorMsg: string) => ({
    job_id: 'job-fail',
    status: 'failed',
    created_at: '2026-01-01T00:00:00.000Z',
    error,
    error_msg: errorMsg,
  })

  for (const type of ['queue_timeout', 'insufficient_credits', 'scrape_failed', 'a_new_type']) {
    it(`waitForScrape throws JobFailedError for ${type}`, async () => {
      const q = createFetchQueue()
      q.enqueue(jsonResponse(failedStatus(type, `text for ${type}`)))
      const client = buildClient(q.fetch)

      const err = await client.waitForScrape('job-fail', { intervalMs: 1 }).catch((e: unknown) => e)

      expect(err).toBeInstanceOf(JobFailedError)
      expect(err).toMatchObject({
        errorName: 'job_failed',
        failureType: type,
        message: `text for ${type}`,
      })
    })
  }

  it('never uses a null error_msg as the message', async () => {
    const q = createFetchQueue()
    q.enqueue(
      jsonResponse({
        job_id: 'job-fail',
        status: 'failed',
        created_at: '2026-01-01T00:00:00.000Z',
        error: 'scrape_failed',
        error_msg: null,
      })
    )
    const client = buildClient(q.fetch)

    const err = await client.waitForScrape('job-fail', { intervalMs: 1 }).catch((e: unknown) => e)

    expect(err).toBeInstanceOf(JobFailedError)
    expect((err as JobFailedError).message).toBe('scrape_failed')
  })

  it('getScrapeResult reads the failure type from a 400 job_failed', async () => {
    const q = createFetchQueue()
    q.enqueue(
      jsonResponse(
        {
          name: 'job_failed',
          message: 'The job waited too long to start, so it was not run.',
          details: { error_name: 'job_failed', error: 'queue_timeout' },
        },
        400
      )
    )
    const client = buildClient(q.fetch)

    const err = await client.getScrapeResult('job-fail').catch((e: unknown) => e)

    expect(err).toBeInstanceOf(JobFailedError)
    expect(err).toMatchObject({ status: 400, failureType: 'queue_timeout' })
  })

  it('a failed webhook gives error_msg as the message and error as the type', async () => {
    const webhook: ScrapeCompleteWebhook = {
      event_id: 'evt_1',
      timestamp: '2026-06-13T12:00:00.000Z',
      event: 'scrape.complete',
      data: {
        job_id: 'job-42',
        status: 'failed',
        url: 'https://example.com/',
        completed_at: '2026-06-13T12:00:00.000Z',
        error: 'insufficient_credits',
        error_msg: 'Your account did not have enough credits left when the job was about to start.',
      },
    }
    const client = buildClient(createFetchQueue().fetch)

    const err = await client.fetchScrapeResultFromWebhook(webhook).catch((e: unknown) => e)

    expect(err).toBeInstanceOf(JobFailedError)
    expect(err).toMatchObject({
      failureType: 'insufficient_credits',
      message: 'Your account did not have enough credits left when the job was about to start.',
    })
  })
})
