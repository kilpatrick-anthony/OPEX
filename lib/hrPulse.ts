import { attendancePeriods } from './hrAttendance';

export const pulseMinimum = 5;
export const defaultPulseQuestion = 'How have you felt about working at OAKBERRY this week?';
export const pulseChoices = [
  { score: 1, face: '😞', label: 'Very poor' },
  { score: 2, face: '🙁', label: 'Poor' },
  { score: 3, face: '😐', label: 'Okay' },
  { score: 4, face: '🙂', label: 'Good' },
  { score: 5, face: '😄', label: 'Great' },
] as const;

export function pulseWeek(today: string) {
  return attendancePeriods(today).weekStart;
}

export function pulseDateOffset(date: string, days: number) {
  const day = new Date(date + 'T00:00:00Z');
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

export function parsePulseQuestions(input: string) {
  const questions = input.split('\n').map(question => question.trim()).filter(Boolean);
  return questions.length >= 1 && questions.length <= 12 && questions.every(q => q.length <= 240)
    ? [...new Set(questions)] : null;
}

export type PulseBucket = { store_id: number; name: string; invited: number; responses: number; points: number };
export type PulseMetric = { invited: number; responses: number; score: number; participation: number };
export type PulseLocation = { id: number; name: string; metric: PulseMetric | null };

function metric(invited: number, responses: number, points: number): PulseMetric | null {
  if (responses < pulseMinimum || invited < responses) return null;
  return { invited, responses, score: points / responses, participation: Math.round(100 * responses / invited) };
}

export function reportPulseBuckets(buckets: PulseBucket[], director: boolean) {
  const locations: PulseLocation[] = buckets.map(b => ({
    id: b.store_id, name: b.name, metric: metric(b.invited, b.responses, b.points),
  }));
  const total = buckets.reduce((sum, b) => ({
    invited: sum.invited + b.invited, responses: sum.responses + b.responses, points: sum.points + b.points,
    hiddenResponses: sum.hiddenResponses + (b.responses < pulseMinimum ? b.responses : 0),
    hiddenInvited: sum.hiddenInvited + (b.responses < pulseMinimum ? b.invited : 0),
  }), { invited: 0, responses: 0, points: 0, hiddenResponses: 0, hiddenInvited: 0 });
  // Prevent subtraction of visible store totals from the company result from exposing a small cohort.
  const safeTotal = (total.hiddenResponses === 0 || total.hiddenResponses >= pulseMinimum)
    && (total.hiddenInvited === 0 || total.hiddenInvited >= pulseMinimum);
  return { locations, company: director && safeTotal ? metric(total.invited, total.responses, total.points) : null };
}

export function pulseAlert(current: PulseMetric | null, previous: PulseMetric | null, sameQuestion: boolean) {
  if (!current) return null;
  if (sameQuestion && previous && previous.score - current.score >= 0.5) return 'Score fell by at least 0.5 points';
  if (current.score <= 2.5) return 'Low morale score';
  return null;
}
