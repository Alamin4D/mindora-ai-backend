import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';

describe('Health & Core App Middleware', () => {
  const app = createApp();

  it('GET /api/v1/health returns 200 ok', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.service).toBe('mindora-ai-backend');
  });

  it('returns 404 structured error for unknown routes', async () => {
    const res = await request(app).get('/api/v1/nonexistent-endpoint');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('ROUTE_NOT_FOUND');
  });

  it('sets CORS headers for allowed origins (localhost:3000 and production Vercel frontend)', async () => {
    const localRes = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'http://localhost:3000');
    expect(localRes.status).toBe(200);
    expect(localRes.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(localRes.headers['access-control-allow-credentials']).toBe('true');

    const prodRes = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'https://mindora-ai-frontend-beta.vercel.app');
    expect(prodRes.status).toBe(200);
    expect(prodRes.headers['access-control-allow-origin']).toBe('https://mindora-ai-frontend-beta.vercel.app');
    expect(prodRes.headers['access-control-allow-credentials']).toBe('true');
  });

  it('handles OPTIONS preflight requests and error responses with CORS headers, and blocks unknown origins', async () => {
    const preflight = await request(app)
      .options('/api/v1/auth/login')
      .set('Origin', 'https://mindora-ai-frontend-beta.vercel.app')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'Authorization, Content-Type');
    expect(preflight.status).toBe(204);
    expect(preflight.headers['access-control-allow-origin']).toBe('https://mindora-ai-frontend-beta.vercel.app');
    expect(preflight.headers['access-control-allow-credentials']).toBe('true');
    expect(preflight.headers['access-control-allow-headers']).toContain('Authorization');
    expect(preflight.headers['access-control-allow-headers']).toContain('Content-Type');

    const errorRes = await request(app)
      .get('/api/v1/tasks')
      .set('Origin', 'https://mindora-ai-frontend-beta.vercel.app');
    expect(errorRes.status).toBe(401);
    expect(errorRes.headers['access-control-allow-origin']).toBe('https://mindora-ai-frontend-beta.vercel.app');

    const blocked = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'https://untrusted-origin.example.com');
    expect(blocked.status).toBe(403);
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
  });
});
