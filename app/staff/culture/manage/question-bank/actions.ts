'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { cultureBatchSizes, suggestedCultureTopics, cleanCultureBatch, cleanCultureQuestion } from '@/lib/cultureQuestionBank';
import { cultureBankDatabase, insertCultureBank } from '@/lib/cultureQuestionBankDb';
import { cultureGatewayCredential, generateCultureQuestionDrafts } from '@/lib/cultureQuestionGeneration';
import { hrLanguages, resolveHrLocale } from '@/lib/hrLocale';
import { dublinDate } from '@/lib/hrTypes';
import { formId, getDevelopmentActor, textField } from '@/lib/peopleDevelopmentDb';

const bankPath = '/staff/culture/manage/question-bank';

export async function draftCultureBankQuestions(form: FormData) {
  const ctx = await getDevelopmentActor();
  if (!ctx?.editor) return { error: 'Director or Super Admin access is required.' };
  const presets = form.getAll('topic').filter((topic): topic is string =>
    typeof topic === 'string' && suggestedCultureTopics.some((preset) => preset === topic));
  const custom = textField(form, 'custom').split(/[\n,]+/).map((topic) => topic.trim().replace(/\s+/g,' ')).filter(Boolean);
  const topics = [...new Set([...presets,...custom])];
  const count = Number(textField(form, 'count'));
  const format = textField(form, 'format');
  const locale = resolveHrLocale(form.get('locale'));
  if (!topics.length || topics.length > 6 || custom.some((topic) => topic.length > 60 || /[|@<>\u0000]|https?:|(?:\d[ ()+.-]*){7}/iu.test(topic)) ||
    !cultureBatchSizes.some((size) => size === count) || (format !== 'rating' && format !== 'comment' && format !== 'mixed') ||
    !Object.hasOwn(hrLanguages, String(form.get('locale')))) {
    return { error: 'Choose one to six topics, using short topic names and no personal details.' };
  }
  const credential = cultureGatewayCredential();
  if (!credential) return { error: 'AI generation is unavailable on this deployment. You can still add questions manually or use the starter bank.' };

  const sql = await cultureBankDatabase();
  const day = dublinDate();
  const quota = await sql`
    INSERT INTO hr_culture_generation_quota (actor_id,day,requests) VALUES (${ctx.user.id},${day},1)
    ON CONFLICT (actor_id) DO UPDATE SET day=excluded.day,
      requests=CASE WHEN hr_culture_generation_quota.day=excluded.day THEN hr_culture_generation_quota.requests+1 ELSE 1 END
    WHERE hr_culture_generation_quota.day<>excluded.day OR hr_culture_generation_quota.requests<20
    RETURNING requests
  `;
  if (!quota.length) return { error: 'You’ve reached today’s AI drafting limit. You can still add questions manually.' };

  try {
    return { items: await generateCultureQuestionDrafts({ topics, count, format, locale }, credential) };
  } catch {
    return { error: 'AI could not generate a question batch. Try again, or add questions manually.' };
  }
}

export async function saveGeneratedCultureQuestions(raw: unknown) {
  const ctx = await getDevelopmentActor();
  if (!ctx?.editor) return { error: 'Director or Super Admin access is required.' };
  const items = cleanCultureBatch(raw, 15);
  if (!items) return { error: 'Check the selected questions for missing or invalid text.' };
  const saved = await insertCultureBank(items);
  revalidatePath(bankPath);
  return { saved: saved.length, duplicates: items.length - saved.length };
}

export async function editCultureBank(form: FormData) {
  const ctx = await getDevelopmentActor();
  if (!ctx?.editor) redirect('/staff/culture');
  const intent = textField(form,'intent');
  const id = formId(textField(form,'id'));
  const version = formId(textField(form,'version'));
  const sql = await cultureBankDatabase();
  let saved: Record<string,unknown>[] = [];
  if (intent === 'archive' || intent === 'restore') {
    if (!id || !version) redirect(bankPath + '?result=error');
    saved = await sql`UPDATE hr_culture_question_bank SET archived=${intent==='archive'},version=version+1
      WHERE id=${id} AND version=${version} AND archived=${intent==='restore'} RETURNING id`;
  } else if (intent === 'add' || intent === 'edit') {
    const item = cleanCultureQuestion({ topic:textField(form,'topic'), question:textField(form,'question'), kind:textField(form,'kind') });
    if (!item || (intent==='edit' && (!id || !version))) redirect(bankPath + '?result=error');
    try {
      saved = intent === 'edit' ? await sql`UPDATE hr_culture_question_bank SET topic=${item.topic},question=${item.question},
        kind=${item.kind},version=version+1 WHERE id=${id} AND version=${version} AND NOT archived RETURNING id` :
        await insertCultureBank([item]);
    } catch (error) {
      if ((error as {code?:string}).code !== '23505') throw error;
      redirect(bankPath + '?result=duplicate');
    }
    if (intent==='add' && !saved.length) redirect(bankPath + '?result=duplicate');
  }
  redirect(bankPath + (saved.length ? '?result=saved' : '?result=error'));
}
