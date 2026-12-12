import {
  Injectable,
  UnauthorizedException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../../common/audit/audit.service';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  private hashToken(raw: string): string {
    return crypto.createHash('sha256').update(raw).digest('hex');
  }

  async login(username: string, password: string, ip?: string) {
    const user = await this.prisma.user.findUnique({
      where: { username: username.trim() },
      include: { brand: true, dealer: true },
    });
    if (!user) {
      throw new UnauthorizedException('账号或密码错误');
    }
    if (!user.isActive) {
      throw new ForbiddenException('账号已被停用');
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      const mins = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
      throw new ForbiddenException(`连续登录失败过多，请 ${mins} 分钟后再试`);
    }
    if (user.brand && user.brand.status !== 'ACTIVE') {
      throw new ForbiddenException('该品牌空间已暂停，请联系平台管理员');
    }

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      const nextFails = user.failedLogins + 1;
      const lockedUntil = nextFails >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null;
      await this.prisma.user.update({
        where: { id: user.id },
        data: { failedLogins: nextFails, lockedUntil },
      });
      throw new UnauthorizedException('账号或密码错误');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() },
    });

    const tokens = await this.issueTokens(user.id);
    await this.audit.log({
      brandId: user.brandId,
      userId: user.id,
      action: 'AUTH_LOGIN',
      entity: 'User',
      entityId: user.id,
      ip,
    });

    return {
      ...tokens,
      user: this.sanitizeUser(user),
    };
  }

  async refresh(refreshToken: string) {
    if (!refreshToken) throw new UnauthorizedException('缺少刷新令牌');
    const hash = this.hashToken(refreshToken);
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hash },
      include: { user: { include: { brand: true, dealer: true } } },
    });
    if (!stored || stored.revokedAt || stored.expiresAt < new Date() || !stored.user.isActive) {
      throw new UnauthorizedException('登录已过期，请重新登录');
    }
    await this.prisma.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date() },
    });
    const tokens = await this.issueTokens(stored.userId);
    return { ...tokens, user: this.sanitizeUser(stored.user) };
  }

  async logout(refreshToken?: string) {
    if (refreshToken) {
      const hash = this.hashToken(refreshToken);
      await this.prisma.refreshToken.updateMany({
        where: { tokenHash: hash, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    return { ok: true };
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { brand: true, dealer: true },
    });
    if (!user) throw new UnauthorizedException('用户不存在');
    return this.sanitizeUser(user);
  }

  async changePassword(userId: string, oldPassword: string, newPassword: string) {
    if (!newPassword || newPassword.length < 6) {
      throw new BadRequestException('新密码长度至少为 6 位');
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException();
    const ok = await bcrypt.compare(oldPassword, user.passwordHash);
    if (!ok) throw new BadRequestException('原密码不正确');
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await bcrypt.hash(newPassword, 10) },
    });
    return { ok: true };
  }

  private async issueTokens(userId: string) {
    const accessToken = await this.jwt.signAsync(
      { sub: userId },
      {
        secret: this.config.get<string>('JWT_SECRET') || 'dev-jwt-secret-change-in-production',
        expiresIn: this.config.get<string>('JWT_EXPIRES_IN') || '2h',
      },
    );
    const refreshRaw = crypto.randomBytes(40).toString('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000);
    await this.prisma.refreshToken.create({
      data: {
        tokenHash: this.hashToken(refreshRaw),
        userId,
        expiresAt,
      },
    });
    return { accessToken, refreshToken: refreshRaw };
  }

  private sanitizeUser(user: any) {
    return {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      email: user.email,
      phone: user.phone,
      role: user.role,
      brandId: user.brandId,
      dealerId: user.dealerId,
      brand: user.brand
        ? {
            id: user.brand.id,
            slug: user.brand.slug,
            name: user.brand.name,
            englishName: user.brand.englishName,
            codePrefix: user.brand.codePrefix,
            theme: user.brand.theme,
            logoUrl: user.brand.logoUrl,
          }
        : null,
      dealer: user.dealer ? { id: user.dealer.id, name: user.dealer.name } : null,
    };
  }
}
