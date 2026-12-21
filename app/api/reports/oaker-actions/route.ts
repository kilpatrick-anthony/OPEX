import { NextResponse } from 'next/server';
import { dispatchActions } from '@/lib/actionMail';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET || request.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorised' }, { status: 401 });
  }
  const result = await dispatchActions();
  return NextResponse.json(result, { status: result.failed ? 502 : 200 });
}
