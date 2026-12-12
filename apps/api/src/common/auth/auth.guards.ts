import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { UserRole } from '@prisma/client';
import { AuthUser, ROLES_KEY } from './auth.decorators';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredRoles || requiredRoles.length === 0) return true;
    const req = context.switchToHttp().getRequest();
    const user = req.user as AuthUser | undefined;
    if (!user) throw new ForbiddenException('未认证');
    if (requiredRoles.includes(user.role)) return true;
    throw new ForbiddenException('当前角色无权执行该操作');
  }
}

@Injectable()
export class BrandScopeGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const user = req.user as AuthUser | undefined;
    if (!user) throw new ForbiddenException('未认证');
    if (!user.brandId) {
      throw new ForbiddenException('当前账号未绑定品牌空间，请使用品牌账号或前往平台后台');
    }
    return true;
  }
}

export const BRAND_WRITE_ROLES: UserRole[] = [UserRole.BRAND_ADMIN, UserRole.BRAND_QA];
export const BRAND_ALL_ROLES: UserRole[] = [
  UserRole.BRAND_ADMIN,
  UserRole.BRAND_QA,
  UserRole.BRAND_WAREHOUSE,
  UserRole.BRAND_SUPPORT,
  UserRole.BRAND_VIEWER,
  UserRole.DEALER_USER,
];
export const PLATFORM_ROLES: UserRole[] = [UserRole.PLATFORM_ADMIN, UserRole.PLATFORM_OPS];
export const STAFF_ROLES = BRAND_ALL_ROLES.filter(role => role !== UserRole.DEALER_USER);
export const CASE_ROLES: UserRole[] = [UserRole.BRAND_ADMIN, UserRole.BRAND_QA, UserRole.BRAND_SUPPORT];
