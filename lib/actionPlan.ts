export const statuses = {
  open: 'Open', progress: 'In progress', investment: 'Awaiting investment approval',
  review: 'Awaiting review', resolved: 'Resolved',
};
export const kinds = { no: 'No', capex: 'Capex', adhoc: 'Ad hoc' };
export const priorities = ['Low', 'Normal', 'High', 'Urgent'] as const;
export type Status = keyof typeof statuses;
export type Activity = {
  at: string; by: string; text: string; photos: string[]; label: string;
  inspection?: number; mode?: string; section?: string; standard?: string;
};
export type Action = {
  id: number; store: number; title: string; kind: keyof typeof kinds; status: Status;
  owner: string; priority: typeof priorities[number]; target: string | null;
  created: string; resolved: string | null; failures: number; revision: number;
  history: Activity[];
};
export type Plan = { stores: { id: number; name: string }[]; actions: Action[]; reviewer: boolean; canDelete: boolean };

export function transitions(action: Pick<Action, 'kind' | 'status'>, reviewer: boolean): Status[] {
  if (action.status === 'resolved') return [];
  if (action.status === 'review') return reviewer ? ['resolved', 'progress'] : [];
  return (['progress', ...(action.kind === 'capex' ? ['investment' as const] : []), 'review'] as Status[])
    .filter(status => status !== action.status);
}

export function age(action: Pick<Action, 'created' | 'resolved'>) {
  return Math.floor((Date.parse(action.resolved ?? '') || Date.now()) / 86400000 - Date.parse(action.created) / 86400000);
}
