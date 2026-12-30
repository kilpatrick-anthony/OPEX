'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getDevelopmentActor } from '@/lib/peopleDevelopmentDb';
import { saveResource } from '@/lib/hrKnowledge';

export async function updateResource(data: FormData) {
  const ctx = await getDevelopmentActor();
  if (!ctx?.editor) redirect('/staff/handbook');
  const archive = data.get('action') === 'archive';
  if (archive && !data.has('confirmed')) redirect('/staff/handbook?result=error');
  const saved = await saveResource(ctx, data, archive);
  revalidatePath('/staff/handbook');
  redirect('/staff/handbook?result=' + (saved ? 'saved' : 'error'));
}
