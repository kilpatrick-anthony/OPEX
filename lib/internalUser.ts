import 'server-only';

import { cache } from 'react';

import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/authOptions';
import { getUserByEmail } from '@/lib/db';

export const getInternalUser = cache(async () => {
  const secret = process.env.NEXTAUTH_SECRET || process.env.JWT_SECRET;
  if (!secret || secret.length < 32 || secret === 'temporary-auth-secret-change-me-in-vercel') return null;

  const session = await getServerSession(authOptions);
  if (!session?.user?.email) return null;
  const user = await getUserByEmail(session.user.email.toLowerCase());
  if (!user?.isActive || user.id !== Number(session.user.id)) return null;
  const { id, role, name, portalAccess } = user;
  return { id, role, name, portalAccess };
});
