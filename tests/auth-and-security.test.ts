import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { onboardingSchema } from '../src/modules/auth/auth.validator';
import { hashToken, signAccessToken, signRefreshToken, verifyAccessToken, verifyRefreshToken } from '../src/utils/jwt';

describe('Authentication, JWT & Validation Security', () => {
  const app = createApp();

  it('signs and verifies access and refresh tokens', () => {
    const access = signAccessToken({ id: 'user-123', email: 'test@mindora.ai', role: 'USER' });
    const decodedAccess = verifyAccessToken(access);
    expect(decodedAccess.sub).toBe('user-123');
    expect(decodedAccess.role).toBe('USER');
    expect(decodedAccess.type).toBe('access');

    const refresh = signRefreshToken('user-123');
    const decodedRefresh = verifyRefreshToken(refresh.token);
    expect(decodedRefresh.sub).toBe('user-123');
    expect(decodedRefresh.type).toBe('refresh');
    expect(hashToken(refresh.token)).toHaveLength(64);
  });

  it('rejects unauthenticated requests to protected routes with 401', async () => {
    const res = await request(app).get('/api/v1/tasks');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('rejects invalid registration payload via Zod validation (400)', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      email: 'not-an-email',
      password: 'weak',
      fullName: 'A',
    });
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(res.body.error.details)).toBe(true);
  });

  it('rejects unauthenticated POST /api/v1/auth/onboarding with 401', async () => {
    const res = await request(app).post('/api/v1/auth/onboarding').send({
      roleTitle: 'Senior Backend Engineer',
      experienceLevel: 'senior',
      primaryGoals: ['Master deep work & daily focus'],
      copilotTone: 'concise',
      dailyFocusTargetHours: 4,
    });
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('validates the exact frontend onboarding Step 3 payload via onboardingSchema', () => {
    const valid = onboardingSchema.safeParse({
      roleTitle: 'Staff Engineer',
      experienceLevel: 'senior',
      primaryGoals: ['Master deep work & daily focus', 'Automate repetitive workflows'],
      copilotTone: 'analytical',
      dailyFocusTargetHours: 6,
    });
    expect(valid.success).toBe(true);

    const invalidTone = onboardingSchema.safeParse({
      roleTitle: 'Staff Engineer',
      experienceLevel: 'senior',
      primaryGoals: ['Master deep work & daily focus'],
      copilotTone: 'casual',
      dailyFocusTargetHours: 6,
    });
    expect(invalidTone.success).toBe(false);
  });

  it('rejects expired access tokens on /api/v1/dashboard/summary with 401', async () => {
    const expiredToken = jwt.sign(
      { sub: '00000000-0000-0000-0000-000000000000', email: 'expired@mindora.ai', role: 'USER', type: 'access' },
      env.JWT_ACCESS_SECRET,
      { expiresIn: -10 }
    );

    const res = await request(app)
      .get('/api/v1/dashboard/summary')
      .set('Authorization', `Bearer ${expiredToken}`);

    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
    expect(res.body.message).toBe('Invalid or expired access token');
  });
});
