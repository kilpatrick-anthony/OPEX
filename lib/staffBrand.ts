// Only built-in prompts have a brand slot. Preserve questions written by staff.
const templates = new Set([
  'How have you felt about working at OAKBERRY this week?',
  'I know how I can develop or progress at OAKBERRY.',
  'I would recommend OAKBERRY as a place to work.',
  'Tell us how it feels to work at OAKBERRY and what would make the biggest difference to your team.',
]);

export function staffPrompt(source: string, company: string, translate = (text: string) => text) {
  for (const template of templates) {
    if (source === template || source === template.replace('OAKBERRY', () => company)) {
      return translate(template).replace('OAKBERRY', () => company);
    }
  }
  return translate(source);
}
