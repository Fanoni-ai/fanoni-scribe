/* BullMQ producer + worker factory.
 *
 * Queue: 'transcribe' — one job per visit, drained by the worker process.
 *
 * Mode is decided at runtime by env.REDIS_URL:
 *   • set     → BullMQ. /transcribe enqueues, worker drains.
 *   • unset   → null queue. /transcribe runs the pipeline inline (dev fallback).
 *
 * Both modes share the same runTranscribePipeline() so the behaviour is
 * identical except for who's running it.
 */
import { Queue, Worker, type JobsOptions } from 'bullmq';
import IORedis from 'ioredis';
import { env } from './env.js';
import { log } from './log.js';
import { runTranscribePipeline, type PipelineActor } from './services/pipeline.js';

export const TRANSCRIBE_QUEUE = 'transcribe';

export interface TranscribeJobData extends PipelineActor {}

const connectionFor = () =>
  env.REDIS_URL ? new IORedis(env.REDIS_URL, { maxRetriesPerRequest: null }) : null;

let queue: Queue<TranscribeJobData> | null = null;

export function isQueueEnabled(): boolean {
  return !!env.REDIS_URL;
}

export function getQueue(): Queue<TranscribeJobData> | null {
  if (!env.REDIS_URL) return null;
  if (queue) return queue;
  queue = new Queue<TranscribeJobData>(TRANSCRIBE_QUEUE, {
    connection: connectionFor()!,
    defaultJobOptions: {
      // Removed-on-complete: keep last 200 successes for forensic spelunking.
      removeOnComplete: { count: 200 },
      // Failed jobs: keep last 1000, expire after 7 days.
      removeOnFail:     { count: 1000, age: 7 * 24 * 60 * 60 },
      attempts: 3,
      backoff: { type: 'exponential', delay: 5_000 },
    },
  });
  log.info('queue: bullmq enabled', { url: env.REDIS_URL.replace(/:[^@]*@/, ':***@') });
  return queue;
}

export async function getQueueStats() {
  const q = getQueue();
  if (!q) return { enabled: false };
  const counts = await q.getJobCounts('waiting', 'active', 'delayed', 'failed', 'completed');
  return { enabled: true, name: TRANSCRIBE_QUEUE, counts };
}

/* #70 — the BullMQ queue is global across tenants. A tenant Owner/Admin must
 * only ever see / retry THEIR OWN tenant's jobs, otherwise they can read other
 * clinics' visit ids and trigger their (paid) pipelines. We scan a wider window
 * and filter by job.data.tenantId before applying the caller's limit. */
export async function listFailedJobs(tenantId: string, limit = 25) {
  const q = getQueue();
  if (!q) return [];
  // Scan up to 1000 failed jobs (the retention cap) so the tenant filter has a
  // representative window; then slice to the caller's limit.
  const jobs = await q.getJobs(['failed'], 0, 999, false);
  return jobs
    .filter((job) => job.data?.tenantId === tenantId)
    .slice(0, limit)
    .map((job) => ({
      id: job.id,
      name: job.name,
      visitId: job.data.visitId,
      attemptsMade: job.attemptsMade,
      failedReason: job.failedReason,
      timestamp: job.timestamp,
      processedOn: job.processedOn,
      finishedOn: job.finishedOn,
    }));
}

export async function retryFailedJobs(tenantId: string, limit = 25) {
  const q = getQueue();
  if (!q) return { retried: 0 };
  const jobs = await q.getJobs(['failed'], 0, 999, false);
  const mine = jobs.filter((job) => job.data?.tenantId === tenantId).slice(0, limit);
  let retried = 0;
  for (const job of mine) {
    await job.retry('failed');
    retried++;
  }
  return { retried };
}

/* Submit a transcribe job. Returns the job id; visits.status will move from
 * processing → draft / error when the worker finishes. */
export async function enqueueTranscribe(data: TranscribeJobData, opts?: JobsOptions): Promise<string> {
  const q = getQueue();
  if (!q) throw new Error('Queue not enabled — REDIS_URL is unset');
  const job = await q.add(`transcribe:${data.visitId}`, data, {
    jobId: `t-${data.visitId}`,         // dedupe: same visit can't be queued twice
    ...opts,
  });
  return job.id!;
}

/* Spin up the consumer side. Called from worker.ts. */
export function startWorker(): Worker<TranscribeJobData> {
  if (!env.REDIS_URL) throw new Error('Cannot start worker without REDIS_URL');
  const w = new Worker<TranscribeJobData>(
    TRANSCRIBE_QUEUE,
    async (job) => {
      const result = await runTranscribePipeline(job.data);
      if (!result.ok) throw new Error(result.error ?? 'pipeline failed');
      return result;
    },
    {
      connection: connectionFor()!,
      concurrency: Number(env.WORKER_CONCURRENCY ?? 2),
    },
  );

  w.on('completed', (job) => {
    log.info('worker: job completed', { id: job.id, visitId: job.data.visitId });
  });
  w.on('failed', (job, err) => {
    log.error('worker: job failed', { id: job?.id, visitId: job?.data?.visitId, attempts: job?.attemptsMade, err: err.message });
  });

  log.info('worker: started', { queue: TRANSCRIBE_QUEUE, concurrency: env.WORKER_CONCURRENCY ?? 2 });
  return w;
}
