export const standardSkills = [
  { key: 'induction', title: 'Store induction', local: true },
  { key: 'bowls', title: 'Bowl building', local: false },
  { key: 'matcha', title: 'Matcha preparation', local: false },
  { key: 'service', title: 'Customer service', local: false },
  { key: 'close', title: 'Opening and closing', local: true },
  { key: 'handover', title: 'Lead handover and escalation', local: true },
] as const;

export const firstShifts = [
  { shift: 1, skill: 'induction', title: 'Walk the store and practise the safety and escalation procedure' },
  { shift: 2, skill: 'bowls', title: 'Build bowls with a trainer and check the order against the ticket' },
  { shift: 3, skill: 'matcha', title: 'Prepare matcha to the recipe and clean the station' },
  { shift: 4, skill: 'service', title: 'Serve a customer and practise escalating an allergen question' },
  { shift: 5, skill: 'close', title: 'Complete an opening or closing checklist with a lead' },
] as const;

export const cultureQuestions = [
  ['Communication', 'I get the information I need to do my job.'],
  ['Communication', 'Changes affecting my work are communicated clearly.'],
  ['Leadership', 'My direct manager gives me useful feedback.'],
  ['Leadership', 'I feel supported when I need help.'],
  ['Teamwork', 'People on my team support one another during busy shifts.'],
  ['Teamwork', 'Handover between shifts or stores works well.'],
  ['Respect and inclusion', 'I am treated with respect at work.'],
  ['Respect and inclusion', 'I can raise a concern without fear of unfair treatment.'],
  ['Workload and wellbeing', 'My workload is manageable during a typical shift.'],
  ['Workload and wellbeing', 'I have the tools and time to do my work safely.'],
  ['Development', 'I received enough training to feel confident on shift.'],
  ['Development', 'I know how I can develop or progress at OAKBERRY.'],
  ['Recognition', 'Good work is recognised fairly.'],
  ['Engagement', 'I would recommend OAKBERRY as a place to work.'],
] as const;

export const culturePrompts = [
  'What works well that we should keep doing?',
  'What one change would improve your experience at work?',
  'Is there anything else you want leadership to know?',
];
export const minimumCultureResponses = 5;
export const agreementLabels = ['Strongly disagree','Disagree','Neutral','Agree','Strongly agree'];

export const skillLabels = { learning: 'Learning', signed_off: 'Signed off', trainer: 'Can train others' } as const;

export const followUpStatuses = { open: 'Open', in_progress: 'In progress', complete: 'Complete' } as const;
