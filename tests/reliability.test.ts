import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { getPoolStats, prisma } from '../src/db/prisma';
import { computeRetryBackoffMs, jobRunner } from '../src/modules/workflows/jobRunner';
import { getAiConcurrencyStats } from '../src/services/ai/ai.service';

describe('Production Reliability, Concurrency & Job Resilience', () => {
  const app = createApp();

  it('generates and propagates X-Request-Id headers on responses', async () => {
    const generated = await request(app).get('/api/v1/health');
    expect(generated.status).toBe(200);
    expect(typeof generated.headers['x-request-id']).toBe('string');
    expect(generated.headers['x-request-id'].length).toBeGreaterThan(8);

    const custom = await request(app)
      .get('/api/v1/health')
      .set('X-Request-Id', 'req-trace-12345');
    expect(custom.status).toBe(200);
    expect(custom.headers['x-request-id']).toBe('req-trace-12345');
  });

  it('handles 25 concurrent requests cleanly with unique request IDs', async () => {
    const responses = await Promise.all(
      Array.from({ length: 25 }, () => request(app).get('/api/v1/health'))
    );
    const ids = new Set(responses.map((r) => r.headers['x-request-id']));
    expect(responses.every((r) => r.status === 200)).toBe(true);
    expect(ids.size).toBe(25);
  });

  it('exposes safe pool and AI concurrency metrics without secrets', () => {
    const poolStats = getPoolStats();
    expect(typeof poolStats.totalCount).toBe('number');
    expect(typeof poolStats.idleCount).toBe('number');
    expect(typeof poolStats.waitingCount).toBe('number');

    const aiStats = getAiConcurrencyStats();
    expect(aiStats.maxConcurrent).toBe(10);
    expect(aiStats.activeCalls).toBeGreaterThanOrEqual(0);
    expect(aiStats.queuedCalls).toBeGreaterThanOrEqual(0);
  });

  it('computes bounded exponential backoff with jitter for job retries', () => {
    const b1 = computeRetryBackoffMs(1);
    const b2 = computeRetryBackoffMs(2);
    const b10 = computeRetryBackoffMs(10);
    expect(b1).toBeGreaterThanOrEqual(1000);
    expect(b1).toBeLessThanOrEqual(1500);
    expect(b2).toBeGreaterThanOrEqual(2000);
    expect(b2).toBeLessThanOrEqual(2500);
    expect(b10).toBeLessThanOrEqual(60500);
  });

  it('skips execution when another worker atomically claimed the background job', async () => {
    const spyUpdateMany = vi
      .spyOn(prisma.backgroundJob, 'updateMany')
      .mockResolvedValueOnce({ count: 0 });
    const spyFindUnique = vi.spyOn(prisma.backgroundJob, 'findUnique');

    const claimed = await jobRunner.processJobById('00000000-0000-0000-0000-000000000001');
    expect(claimed).toBe(false);
    expect(spyUpdateMany).toHaveBeenCalledTimes(1);
    expect(spyFindUnique).not.toHaveBeenCalled();

    spyUpdateMany.mockRestore();
    spyFindUnique.mockRestore();
  });
});
