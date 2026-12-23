import { z } from 'zod';

export const updateProfileSchema = z.object({
  fullName: z.string().min(2).max(120).trim().optional(),
  avatarUrl: z.string().url().max(500).nullable().optional(),
  headline: z.string().max(160).trim().nullable().optional(),
  bio: z.string().max(2000).trim().nullable().optional(),
  careerStage: z.string().max(80).trim().nullable().optional(),
  targetRole: z.string().max(120).trim().nullable().optional(),
  skills: z.array(z.string().min(1).max(60).trim()).max(50).optional(),
  timezone: z.string().min(1).max(64).trim().optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z
    .string()
    .min(8, 'New password must be at least 8 characters')
    .max(128)
    .regex(/[A-Z]/, 'Password must include at least one uppercase letter')
    .regex(/[a-z]/, 'Password must include at least one lowercase letter')
    .regex(/[0-9]/, 'Password must include at least one number'),
});

export const adminUpdateUserSchema = z.object({
  role: z.enum(['USER', 'ADMIN']).optional(),
  isActive: z.boolean().optional(),
  dailyAiLimit: z.number().int().min(1).max(10000).optional(),
  monthlyTokenLimit: z.number().int().min(1000).max(100000000).optional(),
});

export const userIdParamsSchema = z.object({
  id: z.string().uuid('Invalid user ID'),
});
