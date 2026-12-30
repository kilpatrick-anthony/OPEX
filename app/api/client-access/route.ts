import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { workspaceSql, dedicated, scope } from '@/lib/workspaceDb';
import { subscriptionAllows } from '@/lib/clientAccess';
import { clientIdentity } from '@/lib/company';

export async function POST(request: Request) {
  const headers = { 'Cache-Control': 'private, no-store' };
  const reject = () => new NextResponse(null, { status: 403, headers });
  const match = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.get('authorization') || '');
  if (dedicated || !match) return reject();
  try {
    const body = await request.json();
    if (typeof body?.id !== 'string' || typeof body.origin !== 'string') return reject();
    const identity = clientIdentity(body.id, body.origin);
    if (!identity) return reject();
    const digest = createHash('sha256').update(match[1]).digest('hex');
    const sql = await workspaceSql();
    const [row] = await sql`SELECT stage,archived,to_char(trial_end,'YYYY-MM-DD') AS ends
      FROM portal_client_profiles WHERE scope=${scope} AND id=${identity.id} AND origin=${identity.origin}
      AND access_digest=${digest}`;
    if (!row) return reject();
    return NextResponse.json(
      { ...identity, allowed: !row.archived && subscriptionAllows(row.stage, row.ends || '') },
      { headers },
    );
  } catch {
    return new NextResponse(null, { status: 503, headers });
  }
}
