import bcrypt from 'bcryptjs';
import { env } from '../../config/env';
import { prisma } from '../../db/prisma';
import { AppError } from '../../errors/AppError';
import { hashToken, signAccessToken, signRefreshToken, verifyRefreshToken } from '../../utils/jwt';

const SAFE_USER_SELECT = {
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
  dailyAiLimit: true,
  monthlyTokenLimit: true,
  createdAt: true,
  updatedAt: true,
} as const;

export const authService = {
  async register(input: {
    email: string;
    password: string;
    fullName: string;
    headline?: string;
    targetRole?: string;
  }) {
    const existing = await prisma.user.findUnique({ where: { email: input.email } });
    if (existing) {
      throw AppError.conflict('An account with this email already exists', 'EMAIL_EXISTS');
    }

    const passwordHash = await bcrypt.hash(input.password, env.BCRYPT_SALT_ROUNDS);

    const user = await prisma.user.create({
      data: {
        email: input.email,
        passwordHash,
        fullName: input.fullName,
        headline: input.headline,
        targetRole: input.targetRole,
        dailyAiLimit: env.DEFAULT_DAILY_AI_REQUEST_LIMIT,
        monthlyTokenLimit: env.DEFAULT_MONTHLY_AI_TOKEN_LIMIT,
      },
      select: SAFE_USER_SELECT,
    });

    const accessToken = signAccessToken(user);
    const refresh = signRefreshToken(user.id);

    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(refresh.token),
        expiresAt: refresh.expiresAt,
      },
    });

    const safeUser = {
      ...user,
      plan: 'free' as const,
    };
    const tokens = {
      accessToken,
      refreshToken: refresh.token,
      expiresIn: env.JWT_ACCESS_EXPIRES_IN,
    };

    return {
      success: true,
      accessToken,
      tokenType: 'Bearer' as const,
      refreshToken: refresh.token,
      expiresIn: env.JWT_ACCESS_EXPIRES_IN,
      user: safeUser,
      data: {
        user: safeUser,
        tokens,
      },
    };
  },

  async login(input: { email: string; password: string }) {
    const userRecord = await prisma.user.findUnique({ where: { email: input.email } });
    if (!userRecord || !userRecord.isActive) {
      throw AppError.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const validPassword = await bcrypt.compare(input.password, userRecord.passwordHash);
    if (!validPassword) {
      throw AppError.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const accessToken = signAccessToken(userRecord);
    const refresh = signRefreshToken(userRecord.id);

    await prisma.refreshToken.create({
      data: {
        userId: userRecord.id,
        tokenHash: hashToken(refresh.token),
        expiresAt: refresh.expiresAt,
      },
    });

    const safeUser = {
      id: userRecord.id,
      email: userRecord.email,
      fullName: userRecord.fullName,
      role: userRecord.role,
      plan: 'free' as const,
      avatarUrl: userRecord.avatarUrl,
      headline: userRecord.headline,
      bio: userRecord.bio,
      careerStage: userRecord.careerStage,
      targetRole: userRecord.targetRole,
      roleTitle: userRecord.roleTitle,
      experienceLevel: userRecord.experienceLevel,
      primaryGoals: userRecord.primaryGoals,
      copilotTone: userRecord.copilotTone,
      dailyFocusTargetHours: userRecord.dailyFocusTargetHours,
      onboardingCompleted: userRecord.onboardingCompleted,
      skills: userRecord.skills,
      timezone: userRecord.timezone,
      dailyAiLimit: userRecord.dailyAiLimit,
      monthlyTokenLimit: userRecord.monthlyTokenLimit,
      createdAt: userRecord.createdAt,
      updatedAt: userRecord.updatedAt,
    };
    const tokens = {
      accessToken,
      refreshToken: refresh.token,
      expiresIn: env.JWT_ACCESS_EXPIRES_IN,
    };

    return {
      success: true,
      accessToken,
      tokenType: 'Bearer' as const,
      refreshToken: refresh.token,
      expiresIn: env.JWT_ACCESS_EXPIRES_IN,
      user: safeUser,
      data: {
        user: safeUser,
        tokens,
      },
    };
  },

  async refresh(rawRefreshToken: string) {
    let payload;
    try {
      payload = verifyRefreshToken(rawRefreshToken);
    } catch {
      throw AppError.unauthorized('Invalid or expired refresh token', 'INVALID_REFRESH_TOKEN');
    }

    const tokenHash = hashToken(rawRefreshToken);
    const storedToken = await prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!storedToken || storedToken.revokedAt || storedToken.expiresAt < new Date()) {
      throw AppError.unauthorized('Refresh token is revoked or expired', 'INVALID_REFRESH_TOKEN');
    }

    if (!storedToken.user.isActive || storedToken.userId !== payload.sub) {
      throw AppError.unauthorized('User account is inactive', 'UNAUTHORIZED');
    }

    // Rotate refresh token
    const newAccessToken = signAccessToken(storedToken.user);
    const newRefresh = signRefreshToken(storedToken.user.id);

    await prisma.$transaction([
      prisma.refreshToken.update({
        where: { id: storedToken.id },
        data: { revokedAt: new Date() },
      }),
      prisma.refreshToken.create({
        data: {
          userId: storedToken.user.id,
          tokenHash: hashToken(newRefresh.token),
          expiresAt: newRefresh.expiresAt,
        },
      }),
    ]);

    return {
      success: true,
      accessToken: newAccessToken,
      refreshToken: newRefresh.token,
      expiresIn: env.JWT_ACCESS_EXPIRES_IN,
      data: {
        accessToken: newAccessToken,
        refreshToken: newRefresh.token,
        expiresIn: env.JWT_ACCESS_EXPIRES_IN,
      },
    };
  },

  async logout(userId: string, rawRefreshToken?: string) {
    if (rawRefreshToken) {
      const tokenHash = hashToken(rawRefreshToken);
      await prisma.refreshToken.updateMany({
        where: { userId, tokenHash, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    } else {
      await prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
  },

  async getMe(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: SAFE_USER_SELECT,
    });
    if (!user) {
      throw AppError.notFound('User not found');
    }
    return { ...user, plan: 'free' as const };
  },

  async completeOnboarding(
    userId: string,
    input: {
      roleTitle: string;
      experienceLevel: 'student' | 'early_career' | 'mid_level' | 'senior' | 'executive';
      primaryGoals: string[];
      copilotTone: 'concise' | 'analytical' | 'encouraging' | 'executive';
      dailyFocusTargetHours: number;
    }
  ) {
    const existing = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, isActive: true } });
    if (!existing || !existing.isActive) {
      throw AppError.notFound('User not found');
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        roleTitle: input.roleTitle,
        targetRole: input.roleTitle,
        experienceLevel: input.experienceLevel,
        careerStage: input.experienceLevel,
        primaryGoals: input.primaryGoals,
        copilotTone: input.copilotTone,
        dailyFocusTargetHours: input.dailyFocusTargetHours,
        onboardingCompleted: true,
      },
      select: SAFE_USER_SELECT,
    });
    return { ...updated, plan: 'free' as const };
  },
};
