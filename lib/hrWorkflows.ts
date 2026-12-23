import { coreChecklist, daysUntil, isDue, type RecordKind, type RecordStatus } from './hrTypes';

export type ComplianceRecord = { id: number; kind: RecordKind; title: string; status: RecordStatus; due_date: string | null };
export type ComplianceException = {
  key: string; title: string; status: 'Missing' | 'Incomplete' | 'Due date missing' | 'Overdue' | 'Due soon' | 'Awaiting verification';
  recordId?: number; expires?: string;
};

const labelKey = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function complianceExceptions(records: ComplianceRecord[], today: string): ComplianceException[] {
  const missing = coreChecklist.flatMap(([kind, title]) => records.some((record) =>
    record.kind === kind && labelKey(record.title) === labelKey(title)
  ) ? [] : [{ key: `checklist-${kind}-${labelKey(title).replaceAll(' ', '-')}`, title, status: 'Missing' as const }]);
  const open = records.flatMap((record): ComplianceException[] => {
    if (!['requirement', 'training', 'permit'].includes(record.kind) || !isDue(record.kind, record.status)) return [];
    const days = record.due_date ? daysUntil(record.due_date, today) : null;
    const status = days !== null && days < 0 ? 'Overdue'
      : record.status === 'submitted' ? 'Awaiting verification'
      : days !== null && days <= 30 ? 'Due soon'
      : record.status !== 'complete' ? 'Incomplete'
      : record.kind === 'permit' && days === null ? 'Due date missing' : null;
    return status ? [{ key: `record-${record.id}`, title: record.title, status,
      recordId: record.id, expires: record.due_date ?? undefined }] : [];
  });
  return [...missing, ...open];
}

export const leaverSteps = {
  handover: 'Confirm the last shift and handover',
  payroll: 'Notify payroll and hand over final hours, holiday and expenses',
  access: 'Confirm access has been removed from other work systems',
  records: 'File the leaving records and check retention requirements',
} as const;
