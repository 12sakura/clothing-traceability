import { Prisma } from '@prisma/client';
import { unavailable } from './brand-accounts';

export const workspaceFields = {
  id: true, name: true, slug: true, codePrefix: true, theme: true, englishName: true, logoUrl: true,
  status: true, expiresAt: true, isSelfOperated: true,
} as const;

// Legacy brands may have several admins. Resolve the same owner for login, listing and reset.
export const brandOwner = {
  where: { role: 'BRAND_ADMIN', isActive: true },
  orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  take: 1,
  select: { id: true, username: true },
} satisfies Prisma.UserFindManyArgs;

export const workspaceInclude = {
  brand: { select: { ...workspaceFields, users: brandOwner } },
} satisfies Prisma.UserInclude;

export type Account = Prisma.UserGetPayload<{ include: typeof workspaceInclude }>;

export function canSignIn(user: Account) {
  if (!user.isActive) return false;
  if (!user.brandId) return user.role === 'PLATFORM_ADMIN';
  return user.role === 'BRAND_ADMIN' && !!user.brand && !user.brand.isSelfOperated &&
    user.brand.users[0]?.id === user.id && !unavailable(user.brand);
}

export function workspaces(user: Account) {
  if (!user.brand || !canSignIn(user)) return [];
  const { users, ...brand } = user.brand;
  return [{ brand, role: user.role, dealer: null }];
}
