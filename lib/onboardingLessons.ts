import 'server-only';

import { firstShifts } from '@/lib/peopleDevelopment';

export const onboardingPacks = { team: 'Team Member', lead: 'Team Lead / Store Lead' } as const;

export function onboardingTasks(pack: keyof typeof onboardingPacks) {
  return pack === 'lead'
    ? [...firstShifts.slice(0, 4), { shift: 5, skill: 'handover', title: 'Run a handover and review the escalation procedure' }]
    : firstShifts;
}

// The answer index is used only in server code.
export const onboardingLessons = {
  induction: {
    text: 'Walk your store with a trainer. Locate the exits, first-aid supplies and the incident reporting instructions in the store handbook.',
    question: 'Where should you confirm the evacuation route for this store?',
    options: ['A different store’s checklist', 'Your store’s induction and posted evacuation plan', 'A customer’s suggestion'],
    answer: 1,
  },
  bowls: {
    text: 'Read the ticket before starting. Use the approved recipe and tools, then check the finished bowl against the ticket before handing it over.',
    question: 'What should you check before handing over a bowl?',
    options: ['The ticket, including all requested changes', 'The name of the last order', 'Only the size of the bowl'],
    answer: 0,
  },
  matcha: {
    text: 'Ask your trainer to show you the current recipe and equipment. Practise following the recipe and leave the station clean for the next order.',
    question: 'What should you follow when preparing a matcha drink?',
    options: ['Your memory of a different supplier', 'The previous customer’s order', 'The current store recipe'],
    answer: 2,
  },
  service: {
    text: 'Listen carefully to the customer, clarify the order and use the approved allergen information. Escalate questions you cannot verify.',
    question: 'How should you handle an allergen question when you are unsure?',
    options: ['Check the approved allergen information and ask the lead if unsure', 'Guess from the ingredient name', 'Promise the item is allergen-free'],
    answer: 0,
  },
  close: {
    text: 'Practise the current opening or closing checklist with a lead. Record completed checks and raise any unresolved issue during handover.',
    question: 'What should you do with a check you cannot complete?',
    options: ['Mark it complete to finish the checklist', 'Record the issue and raise it with the lead', 'Leave it for another shift without telling anyone'],
    answer: 1,
  },
  handover: {
    text: 'Use handover to communicate unresolved issues, who owns them and the next step. Practise escalating an issue through the store’s agreed route.',
    question: 'What should a handover include for an unresolved issue?',
    options: ['Only when it was first mentioned', 'Only a general description', 'The issue, owner and next step or escalation'],
    answer: 2,
  },
} as const;

export function getOnboardingLesson(key: string) {
  return Object.hasOwn(onboardingLessons, key) ? onboardingLessons[key as keyof typeof onboardingLessons] : undefined;
}
