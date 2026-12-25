import { Request } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { env } from '../config/env';
import { verifyAccessToken } from '../utils/jwt';

function getClientKey(req: Request): string {
  if (req.user?.id) {
    return `user:${req.user.id}`;
  }

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      try {
        const payload = verifyAccessToken(token);
        if (payload.sub) {
          return `user:${payload.sub}`;
        }
      } catch {
        // Fall through to IP key if token is invalid/expired
      }
    }
  }

  return `ip:${ipKeyGenerator(req.ip ?? '127.0.0.1')}`;
}

export const generalRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_MAX_REQUESTS,
  keyGenerator: getClientKey,
  skip: (req) => {
    const path = req.path;
    // Avoid double-counting routes that already apply authRateLimiter or aiRateLimiter
    return (
      path.startsWith('/auth/login') ||
      path.startsWith('/auth/register') ||
      path.startsWith('/auth/refresh') ||
      path.startsWith('/copilot') ||
      path.startsWith('/career') ||
      path.startsWith('/studio')
    );
  },
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    code: 'TOO_MANY_REQUESTS',
    message: 'Too many requests, please try again later.',
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many requests, please try again later.',
    },
  },
});

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  keyGenerator: (req) => `auth:${ipKeyGenerator(req.ip ?? '127.0.0.1')}`,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    code: 'TOO_MANY_AUTH_REQUESTS',
    message: 'Too many authentication attempts, please try again later.',
    error: {
      code: 'TOO_MANY_AUTH_REQUESTS',
      message: 'Too many authentication attempts, please try again later.',
    },
  },
});

export const aiRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.AI_RATE_LIMIT_MAX_REQUESTS,
  keyGenerator: getClientKey,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    code: 'AI_RATE_LIMIT_EXCEEDED',
    message: 'AI request rate limit exceeded, please slow down.',
    error: {
      code: 'AI_RATE_LIMIT_EXCEEDED',
      message: 'AI request rate limit exceeded, please slow down.',
    },
  },
});
