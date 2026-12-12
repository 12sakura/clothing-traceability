import { Request } from 'express';
import { canSignIn, workspaceInclude } from '../../common/auth/workspaces';
import { unavailable } from '../../common/auth/brand-accounts';
import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuthUser } from '../../common/auth/auth.decorators';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      passReqToCallback: true,
      ignoreExpiration: false,
      secretOrKey: config.get<string>('JWT_SECRET') || 'dev-jwt-secret-change-in-production',
    });
  }

  async validate(req: Request, payload: { sub: string; sid: string; scope?: string }): Promise<AuthUser> {
    if (!payload.sid) throw new UnauthorizedException('请刷新登录状态');
    const session = await this.prisma.refreshToken.findFirst({
      where: { id: payload.sid, userId: payload.sub, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true },
    });
    if (!session) throw new UnauthorizedException('登录已失效');
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: workspaceInclude,
    });
    if (!user || !canSignIn(user)) {
      throw new UnauthorizedException('账号不存在或已停用');
    }
    const requested = req.get('X-Brand-Id');
    if (payload.scope) {
      if (requested && requested !== payload.scope) throw new ForbiddenException('代管品牌不匹配');
      if (user.role !== 'PLATFORM_ADMIN' || user.brandId) throw new UnauthorizedException();
      const brand = await this.prisma.brand.findUnique({ where: { id: payload.scope } });
      if (!brand || unavailable(brand)) throw new UnauthorizedException('品牌已暂停或已到期');
      return { id: user.id, username: user.username, displayName: user.displayName, sessionId: session.id,
        delegated: true, brandId: brand.id, dealerId: null, role: 'BRAND_ADMIN' };
    }
    // A platform admin can operate their own inventory with their normal session.
    // External tenants still require a signed, time-limited delegation.
    if (requested && !user.brandId && user.role === 'PLATFORM_ADMIN' && /\/(admin|ops)\//.test(req.path)) {
      const brand = await this.prisma.brand.findUnique({ where: { id: requested } });
      if (!brand?.isSelfOperated || unavailable(brand)) throw new ForbiddenException('请使用有效的品牌代管授权');
      return { id: user.id, username: user.username, displayName: user.displayName, sessionId: session.id,
        brandId: brand.id, dealerId: null, role: 'BRAND_ADMIN' };
    }
    if (user.brandId && requested && requested !== user.brandId)
      throw new ForbiddenException('无权访问其他品牌');
    return {
      sessionId: session.id,
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      role: user.role,
      brandId: user.brandId,
      dealerId: null,
    };
  }
}
