import { z } from 'zod';

export const registerSchema = z.object({
  email: z.string().email('Valid email is required').max(255).transform((v) => v.toLowerCase().trim()),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password is too long')
    .regex(/[A-Z]/, 'Password must include at least one uppercase letter')
    .regex(/[a-z]/, 'Password must include at least one lowercase letter')
    .regex(/[0-9]/, 'Password must include at least one number'),
  fullName: z.string().min(2, 'Full name is required').max(120).trim(),
  headline: z.string().max(160).trim().optional(),
  targetRole: z.string().max(120).trim().optional(),
});

export const loginSchema = z.object({
  email: z.string().email('Valid email is required').transform((v) => v.toLowerCase().trim()),
  password: z.string().min(1, 'Password is required'),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required'),
});

export const logoutSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required').optional(),
});

export const onboardingSchema = z.object({
  roleTitle: z.string().min(1, 'Role title is required').max(120).trim(),
  experienceLevel: z.enum(['student', 'early_career', 'mid_level', 'senior', 'executive']),
  primaryGoals: z
    .array(z.string().min(1).max(200).trim())
    .min(1, 'At least one primary goal is required')
    .max(20),
  copilotTone: z.enum(['concise', 'analytical', 'encouraging', 'executive']),
  dailyFocusTargetHours: z.coerce.number().int().min(1).max(16),
});
