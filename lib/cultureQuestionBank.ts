export type QuestionKind = 'rating' | 'comment';
export type CultureBankInput = { topic: string; question: string; kind: QuestionKind };
export type CultureBankQuestion = CultureBankInput & { id: number; archived: boolean; version: number };

export const suggestedCultureTopics = [
  'Communication', 'Leadership', 'Teamwork', 'Respect and inclusion', 'Workload and wellbeing',
  'Training and career development', 'Recognition', 'Shift handovers', 'Scheduling and flexibility', 'New starter experience',
] as const;

export const cultureBatchSizes = [5, 10, 15] as const;
export const cultureSurveyLimits = { rating: 30, comment: 8 } as const;

export function cleanCultureQuestion(value: unknown): CultureBankInput | null {
  if (!value || typeof value !== 'object') return null;
  const { topic, question, kind } = value as Record<string, unknown>;
  if (typeof topic !== 'string' || typeof question !== 'string' || (kind !== 'rating' && kind !== 'comment')) return null;
  const cleaned: CultureBankInput = { topic: topic.trim().replace(/\s+/gu, ' '), question: question.trim().replace(/\s+/gu, ' '), kind };
  if (!cleaned.topic || cleaned.topic.length > 80 || !cleaned.question || cleaned.question.length > 240 ||
    /[|\u0000-\u001f\u007f]/u.test(cleaned.topic + cleaned.question)) return null;
  return cleaned;
}

export function cultureQuestionKey(item: CultureBankInput) {
  const text = item.question.trim().toLowerCase();
  return item.kind === 'comment' ? text : `${item.topic.trim().toLowerCase()}|${text}`;
}

export function cleanCultureBatch(raw: unknown, maximum: number, topics?: string[]) {
  if (!Array.isArray(raw) || !raw.length || raw.length > maximum) return null;
  const items = new Map<string, CultureBankInput>();
  for (const value of raw) {
    const item = cleanCultureQuestion(value);
    if (!item || (topics && !topics.some((topic) => topic === item.topic))) return null;
    items.set(`${item.kind}:${cultureQuestionKey(item)}`, item);
  }
  return [...items.values()];
}

export function addBankQuestions(questions: string, prompts: string, selection: CultureBankInput[]) {
  const lines = { rating: questions.split('\n').map((line) => line.trim()).filter(Boolean),
    comment: prompts.split('\n').map((line) => line.trim()).filter(Boolean) };
  const ratingKeys = lines.rating.map((line) => line.split('|').map((part) => part.trim().toLowerCase()).join('|'));
  const keys = { rating: new Set(ratingKeys), comment: new Set(lines.comment.map((line) => line.toLowerCase())) };
  let added = 0;
  let skipped = 0;
  let full = 0;
  for (const item of selection) {
    const key = cultureQuestionKey(item);
    const kind = item.kind;
    if (keys[kind].has(key)) {
      skipped++;
    } else if (lines[kind].length >= cultureSurveyLimits[kind]) {
      full++;
    } else {
      keys[kind].add(key);
      lines[kind].push(kind === 'rating' ? `${item.topic} | ${item.question}` : item.question);
      added++;
    }
  }

  return { questions: added ? lines.rating.join('\n') : questions, prompts: added ? lines.comment.join('\n') : prompts, added, skipped, full };
}
