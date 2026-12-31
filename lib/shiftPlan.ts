export type ShiftLesson = {
  title: string;
  task: string;
  local: boolean;
  text: string;
  question: string;
  options: string[];
  answer: number;
};
export type SavedLesson = ShiftLesson & { key: string };
const clean = (v: unknown, n: number) =>
  typeof v === 'string' && v.trim() && v.trim().length <= n && !/[\x00-\x09\x0b\x0c\x0e-\x1f]/.test(v)
    ? v.trim()
    : '';
const normal = (s: string) => s.toLowerCase().replace(/\s+/g, ' ');
export function parseShiftPlan(input: unknown): ShiftLesson[] | null {
  if (!Array.isArray(input) || input.length !== 6) return null;
  const result: ShiftLesson[] = [];
  for (const raw of input) {
    if (
      !raw ||
      typeof raw.local !== 'boolean' ||
      !Array.isArray(raw.options) ||
      raw.options.length !== 3 ||
      ![0, 1, 2].includes(raw.answer)
    )
      return null;
    const title = clean(raw.title, 80),
      task = clean(raw.task, 160),
      text = clean(raw.text, 1500),
      question = clean(raw.question, 240);
    const options: string[] = raw.options.map((o: unknown) => clean(o, 200));
    if (
      !title ||
      !task ||
      !text ||
      !question ||
      options.includes('') ||
      new Set(options.map(normal)).size !== 3 ||
      result.some((r) => normal(r.title) === normal(title))
    )
      return null;
    result.push({ title, task, local: raw.local, text, question, options, answer: raw.answer });
  }
  return result;
}
export function versionLessons(plan: ShiftLesson[], previous: SavedLesson[], nextKey: () => string) {
  return plan.map((lesson) => {
    const prior = previous.find(
      (item) =>
        item.title === lesson.title &&
        item.local === lesson.local &&
        item.task === lesson.task &&
        item.text === lesson.text &&
        item.question === lesson.question &&
        item.answer === lesson.answer &&
        item.options.every((v, i) => v === lesson.options[i]),
    );
    return { ...lesson, key: prior?.key ?? nextKey() };
  });
}
export function tasksFor(plan: SavedLesson[], pack: 'team' | 'lead') {
  return [...plan.slice(0, 4), plan[pack === 'team' ? 4 : 5]].map((lesson, index) => ({
    shift: index + 1,
    title: lesson.task,
    skill: lesson.key,
    local: lesson.local,
  }));
}
