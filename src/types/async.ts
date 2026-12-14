import type { AsyncJobErrorType, ResponseMeta } from './common.js'

/** Job lifecycle states for an async scrape. */
export type AsyncJobStatus = 'pending' | 'running' | 'done' | 'failed'

/** Response body of `POST /api/scrape/async`. */
export interface AsyncScrapeResponse {
  /** Job identifier — pass it to `getScrapeStatus` / `getScrapeResult`. */
  job_id: string
}

/** Response body of `GET /api/scrape/status/:jobId`. */
export interface AsyncJobStatusResponse {
  /** The job identifier. */
  job_id: string
  /** Current state of the job. */
  status: AsyncJobStatus
  /** ISO-8601 UTC timestamp when the job was created. */
  created_at: string
  /**
   * Why the job failed, present only when it ended `failed`: `'queue_timeout'`,
   * `'insufficient_credits'` or `'scrape_failed'`. See {@link AsyncJobErrorType}.
   */
  error?: AsyncJobErrorType
  /** What went wrong and what you can do, in words. Present only when the job ended `failed`. */
  error_msg?: string
  /**
   * Response envelope metadata — present only when the job has reached the
   * terminal `done` state. Carries `usage`: the credits charged and how they
   * add up. See `Usage`.
   */
  response_meta?: ResponseMeta
}
