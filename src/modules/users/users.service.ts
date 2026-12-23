import bcrypt from 'bcryptjs';
import { env } from '../../config/env';
import { prisma } from '../../db/prisma';
import { AppError } from '../../errors/AppError';
import { buildPaginationMeta, getPaginationParams } from '../../utils/pagination';

const USER_PROFILE_SELECT = {
  id: true,
  email: true,
  fullName: true,
  role: true,
  avatarUrl: true,
  headline: true,
  bio: true,
  careerStage: true,
  targetRole: true,
  roleTitle: true,
  experienceLevel: true,
  primaryGoals: true,
  copilotTone: true,
  dailyFocusTargetHours: true,
  onboardingCompleted: true,
  skills: true,
  timezone: true,
  isActive: true,
  dailyAiLimit: true,
  monthlyTokenLimit: true,
  createdAt: true,
  updatedAt: true,
} as const;

export const usersService = {
  async getProfile(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: USER_PROFILE_SELECT,
    });
    if (!user) {
      throw AppError.notFound('User not found');
    }
    return user;
  },

  async updateProfile(
    userId: string,
    data: {
      fullName?: string;
      avatarUrl?: string | null;
      headline?: string | null;
      bio?: string | null;
      careerStage?: string | null;
      targetRole?: string | null;
      skills?: string[];
      timezone?: string;
    }
  ) {
    return prisma.user.update({
      where: { id: userId },
      data,
      select: USER_PROFILE_SELECT,
    });
  },

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw AppError.notFound('User not found');
    }

    const valid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!valid) {
      throw AppError.badRequest('Current password is incorrect', undefined, 'INVALID_PASSWORD');
    }

    const passwordHash = await bcrypt.hash(newPassword, env.BCRYPT_SALT_ROUNDS);
    await prisma.$transaction([
      prisma.user.update({
        where: { id: userId },
        data: { passwordHash },
      }),
      prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    return { message: 'Password updated successfully' };
  },

  async listUsers(page = 1, limit = 20) {
    const pagination = getPaginationParams(page, limit);
    const [items, total] = await Promise.all([
      prisma.user.findMany({
        skip: pagination.skip,
        take: pagination.take,
        orderBy: { createdAt: 'desc' },
        select: USER_PROFILE_SELECT,
      }),
      prisma.user.count(),
    ]);

    return {
      items,
      meta: buildPaginationMeta(total, pagination.page, pagination.limit),
    };
  },

  async adminUpdateUser(
    targetUserId: string,
    data: {
      role?: 'USER' | 'ADMIN';
      isActive?: boolean;
      dailyAiLimit?: number;
      monthlyTokenLimit?: number;
    }
  ) {
    const existing = await prisma.user.findUnique({ where: { id: targetUserId } });
    if (!existing) {
      throw AppError.notFound('User not found');
    }

    return prisma.user.update({
      where: { id: targetUserId },
      data,
      select: USER_PROFILE_SELECT,
    });
  },
};
