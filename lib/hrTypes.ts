export const recordKinds = {
  requirement: 'Compliance',
  training: 'Training',
  permit: 'Work permission',
  probation: 'Probation review',
  review: 'Performance review',
  coaching: 'Coaching note',
  goal: 'Action plan',
  document: 'Employee file',
} as const;

export const recordStatuses = {
  open: 'To do',
  in_progress: 'In progress',
  submitted: 'Awaiting verification',
  complete: 'Complete',
  exempt: 'Exempt',
  draft: 'Draft',
  published: 'Published',
} as const;

export type RecordKind = keyof typeof recordKinds;
export type RecordStatus = keyof typeof recordStatuses;

export const statusByKind: Record<RecordKind, RecordStatus[]> = {
  requirement: ['open', 'in_progress', 'submitted', 'complete', 'exempt'],
  training: ['open', 'in_progress', 'submitted', 'complete', 'exempt'],
  permit: ['open', 'submitted', 'complete', 'exempt'],
  probation: ['open', 'draft', 'published'],
  review: ['open', 'draft', 'published'],
  coaching: ['draft', 'published'],
  goal: ['open', 'in_progress', 'complete'],
  document: ['draft', 'published'],
};

export const coreChecklist: Array<[RecordKind, string]> = [
  ['requirement', 'Signed employment contract'],
  ['requirement', 'Employee handbook acknowledgement'],
  ['requirement', 'Fit for Work declaration'],
  ['requirement', 'Identity check'],
  ['training', 'Food Safety & HACCP Level 1'],
  ['training', 'Food Safety & HACCP Level 2'],
  ['training', 'Allergen Awareness'],
];

export function dublinDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-IE', {
    timeZone: 'Europe/Dublin', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  return ['year', 'month', 'day'].map((type) => parts.find((part) => part.type === type)?.value).join('-');
}

export function daysUntil(date: string, today = dublinDate()) {
  return Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
}

export function isDue(kind: RecordKind, status: RecordStatus) {
  if (status === 'exempt' || status === 'published') return false;
  return status !== 'complete' || kind === 'training' || kind === 'permit';
}
