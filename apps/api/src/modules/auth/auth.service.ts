import { canSignIn, Account, workspaceInclude, workspaces, workspaceFields } from '../../common/auth/workspaces';
import { unavailable, hashPassword } from '../../common/auth/brand-accounts';
import { AuthUser } from '../../common/auth/auth.decorators';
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
      include: workspaceInclude,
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
    if (!canSignIn(user)) {
      throw new ForbiddenException('该账号或品牌已不可用，请联系超级管理员');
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
      user: await this.sanitizeUser(user),
    };
  }

  async refresh(refreshToken: string) {
    if (!refreshToken) throw new UnauthorizedException('缺少刷新令牌');
    const hash = this.hashToken(refreshToken);
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hash },
      include: { user: { include: workspaceInclude } },
    });
    if (!stored || stored.revokedAt || stored.expiresAt < new Date() || !canSignIn(stored.user)) {
      throw new UnauthorizedException('登录已过期，请重新登录');
    }
    const consumed = await this.prisma.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (!consumed.count) throw new UnauthorizedException();
    const tokens = await this.issueTokens(stored.userId);
    return { ...tokens, user: await this.sanitizeUser(stored.user) };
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

  async enterBrand(actor: AuthUser, brandId: string, ip?: string) {
    if (actor.role !== 'PLATFORM_ADMIN' || actor.brandId) throw new ForbiddenException();
    const brand = await this.prisma.brand.findUnique({ where: { id: brandId } });
    if (!brand || unavailable(brand)) throw new ForbiddenException('品牌不存在、已停用或已到期');
    await this.prisma.auditLog.create({ data: {
      brandId, userId: actor.id, action: 'ENTER_BRAND', entity: 'Brand', entityId: brandId, ip,
    } });
    return { token: await this.jwt.signAsync({ sub: actor.id, sid: actor.sessionId, scope: brandId }, {
      secret: this.config.get<string>('JWT_SECRET') || 'dev-jwt-secret-change-in-production', expiresIn: '30m',
    }) };
  }

  async me(actor: AuthUser) {
    const userId = actor.id;
    const user = await this.prisma.user.findUnique({ where: { id: userId }, include: workspaceInclude });
    if (!user) throw new UnauthorizedException('用户不存在');
    if (actor.delegated) {
      const brand = await this.prisma.brand.findUnique({ where: { id: actor.brandId! }, select: workspaceFields });
      if (!brand || unavailable(brand)) throw new UnauthorizedException();
      return { id: user.id, username: user.username, displayName: user.displayName, email: user.email, phone: user.phone,
        brand, brandId: brand.id, role: actor.role, dealer: null, dealerId: null, delegated: true,
        spaces: [{ brand, role: actor.role, dealer: null }] };
    }
    return this.sanitizeUser(user, actor.brandId);
  }

  async changePassword(userId: string, oldPassword: string, newPassword: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException();
    const ok = await bcrypt.compare(oldPassword, user.passwordHash);
    if (!ok) throw new BadRequestException('原密码不正确');
    const passwordHash = await hashPassword(newPassword);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
      this.prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    return { ok: true };
  }

  private async issueTokens(userId: string) {
    const refreshRaw = crypto.randomBytes(40).toString('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000);
    const session = await this.prisma.refreshToken.create({
      data: {
        tokenHash: this.hashToken(refreshRaw),
        userId,
        expiresAt,
      },
    });
    const accessToken = await this.jwt.signAsync(
      { sub: userId, sid: session.id },
      {
        secret: this.config.get<string>('JWT_SECRET') || 'dev-jwt-secret-change-in-production',
        expiresIn: this.config.get<string>('JWT_EXPIRES_IN') || '2h',
      },
    );
    return { accessToken, refreshToken: refreshRaw };
  }

  private async sanitizeUser(user: Account, current?: string | null) {
    const choices = workspaces(user);
    const active = choices.find(w => w.brand.id === current) ?? choices[0];
    if (user.brandId && !active) throw new UnauthorizedException('暂无可用品牌');
    const spaces = user.role === 'PLATFORM_ADMIN' && !user.brandId
      ? (await this.prisma.brand.findMany({ select: workspaceFields, orderBy: [{ isSelfOperated: 'desc' }, { name: 'asc' }] }))
        .filter(b => !unavailable(b)).map(brand => ({ brand, role: 'BRAND_ADMIN', dealer: null }))
      : choices;
    return {
      id: user.id, username: user.username, displayName: user.displayName, email: user.email, phone: user.phone,
      role: active?.role ?? user.role, brandId: active?.brand.id ?? null, brand: active?.brand ?? null,
      dealerId: null, dealer: active?.dealer ?? null, spaces,
    };
  }
}
