import { notifyNewActions } from '@/lib/actionMail';
import { CURRENT_OAKER_STORES } from '@/lib/oakerStores';
import { photoId, photoLimitError } from '@/lib/oakerPhotos';
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/authOptions';
import { createOakerInspection, getOakerEmailRecipients, getOakerInspections, getOakerQuestionBank, getOakerQuestionStats, getStores } from '@/lib/db';
import { sendOakerCheckCompletedEmail } from '@/lib/oakerEmail';
import { getOakerQuestions, OAKER_ANSWERS, OAKER_EXPRESS_DESCRIPTION, scoreOakerResponses, type OakerAnswer, type OakerMode } from '@/lib/oaker';

export const dynamic = 'force-dynamic';

function normalizeRole(role: string | undefined) {
  return ['employee', 'manager', 'director', 'super_admin'].includes(role || '') ? role! : 'employee';
}

export async function GET(request: Request) {
  const session = (await getServerSession(authOptions)) as any;
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorised' }, { status: 401 });
  }

  const role = normalizeRole(session.user.role);
  const url = new URL(request.url);
  const archivedOnly = url.searchParams.get('stores') === 'archived';
  const requestedStoreId = url.searchParams.get('storeId');
  const parsedStoreId = requestedStoreId && /^\d+$/.test(requestedStoreId) ? Number(requestedStoreId) : undefined;
  const storeId = parsedStoreId;
  const mode = url.searchParams.get('mode') === 'express' ? 'express' : 'experience';
  const limitParam = Number(url.searchParams.get('limit'));
  const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 500) : 50;

  const [stores, inspections, stats, bankQuestions] = await Promise.all([
    getStores(),
    getOakerInspections({ role: 'employee', storeId, archivedOnly }, limit),
    getOakerQuestionStats(storeId),
    getOakerQuestionBank(),
  ]);

  const visibleStores = stores
    .filter((store) => CURRENT_OAKER_STORES.has(store.name.trim().toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));
  const questions = getOakerQuestions(mode, stats, bankQuestions);
  const latestByStore = new Map<number, (typeof inspections)[number]>();
  for (const inspection of inspections) {
    if (!latestByStore.has(inspection.storeId)) latestByStore.set(inspection.storeId, inspection);
  }

  return NextResponse.json({
    stores: visibleStores,
    inspections,
    latestByStore: Array.from(latestByStore.values()),
    template: {
      mode,
      questions,
      fullQuestionCount: bankQuestions.length,
      expressDescription: OAKER_EXPRESS_DESCRIPTION,
    },
  });
}

export async function POST(request: Request) {
  const session = (await getServerSession(authOptions)) as any;
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorised' }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const mode: OakerMode = body.mode === 'express' ? 'express' : 'experience';
  const requestedStoreId = Number(body.storeId);
  const storeId = requestedStoreId;
  const checkerName = typeof body.checkerName === 'string' ? body.checkerName.trim() : '';
  const notes = typeof body.notes === 'string' ? body.notes.trim() : '';
  const incomingResponses = Array.isArray(body.responses) ? body.responses : [];

  if (!storeId) {
    return NextResponse.json({ error: 'Store is required.' }, { status: 400 });
  }
  if (incomingResponses.length === 0) {
    return NextResponse.json({ error: 'At least one response is required.' }, { status: 400 });
  }
  if (!checkerName) {
    return NextResponse.json({ error: 'Checker name is required.' }, { status: 400 });
  }

  const bankQuestions = await getOakerQuestionBank();
  const questionById = new Map(bankQuestions.map((question) => [question.id, question]));
  const questionIds = new Set<number>();
  const photoIds = new Set<string>();
  for (const item of incomingResponses) {
    const id = Number(item?.questionId);
    const photos = item?.photos ?? [];
    if (!questionById.has(id) || questionIds.has(id) || !Array.isArray(photos)) {
      return NextResponse.json({ error: 'Invalid or repeated question.' }, { status: 400 });
    }
    questionIds.add(id);
    const error = photoLimitError(photos.length, photoIds.size + photos.length);
    if (error) return NextResponse.json({ error }, { status: 400 });
    for (const photo of photos) {
      const key = photoId(photo);
      if (!key || photoIds.has(key)) {
        return NextResponse.json({ error: 'Invalid or repeated photo. Please remove it and upload again.' }, { status: 400 });
      }
      photoIds.add(key);
    }
  }
  const responses = incomingResponses.map((item: any) => {
    const questionId = Number(item.questionId);
    const question = questionById.get(questionId);
    const answer = item.answer as OakerAnswer;
    if (!question || !OAKER_ANSWERS.includes(answer)) return null;
    const photos: string[] = item.photos ?? [];
    return {
      questionId,
      section: question.section,
      standard: question.standard,
      weighting: question.weighting,
      answer,
      comments: typeof item.comments === 'string' ? item.comments.trim() : '',
      photos,
    };
  });

  if (responses.some((item: (typeof responses)[number]) => item === null)) {
    return NextResponse.json({ error: 'One or more responses are invalid.' }, { status: 400 });
  }

  const cleanResponses = responses as NonNullable<(typeof responses)[number]>[];
  const score = scoreOakerResponses(cleanResponses, bankQuestions);
  const inspection = await createOakerInspection({
    storeId,
    userId: Number(session.user.id),
    checkerName,
    mode,
    notes: notes || null,
    ...score,
    responses: cleanResponses,
  });

  if (!inspection) {
    if (!(await getStores()).some(store => store.id === storeId)) {
      return NextResponse.json({ error: 'This store is archived or unavailable. You cannot submit a new check for it.' }, { status: 409 });
    }
    return NextResponse.json({ error: 'A photo is missing or already submitted. Check your evidence and reattach missing photos.' }, { status: 409 });
  }

  if (cleanResponses.some((response: { answer: OakerAnswer }) => response.answer === 'no' || response.answer === 'capex')) {
    await notifyNewActions(storeId);
  }

  let emailStatus: { sent: boolean; provider?: string; recipientCount: number; reason?: string } = {
    sent: false,
    recipientCount: 0,
    reason: 'not_attempted',
  };

  try {
    const recipients = await getOakerEmailRecipients(storeId);
    emailStatus = { sent: false, recipientCount: recipients.length, reason: 'attempting' };
    emailStatus = await sendOakerCheckCompletedEmail(inspection, recipients);
    console.info('OAKER completion email status:', emailStatus);
  } catch (err) {
    console.error('Failed to send OAKER check completion email:', err);
    const message = err instanceof Error ? err.message : '';
    emailStatus = {
      sent: false,
      recipientCount: emailStatus.recipientCount,
      reason: message.includes('SMTP_HOST') ? 'email_config_missing' : message.includes('Resend') ? 'email_provider_error' : 'send_failed',
    };
  }

  return NextResponse.json({ inspection, emailStatus }, { status: 201 });
}
