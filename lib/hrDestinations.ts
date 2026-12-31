import type { HrActor } from '@/lib/hrAccess';

const sections = {
  recruitment: { label: 'Recruitment', area: 'people' },
  dashboard: { label: 'HR Dashboard', area: 'start' },
  announcements: { label: 'Staff announcements', area: 'start' },
  inbox: { label: 'Inbox', area: 'start' },
  payslips: { label: 'My payslips', area: 'start' },
  payroll: { label: 'Weekly payroll', area: 'management' },
  roster: { label: 'Roster & time clock', area: 'start' },
  week: { label: 'My Week', area: 'start' },
  people: { label: 'People Overview', area: 'people' },
  profile: { label: 'My Profile', area: 'start' },
  reports: { label: 'Store reports', area: 'management' },
  tasks: { label: 'Store tasks', area: 'start' },
  academy: { label: 'Training Academy', area: 'start' },
  skills: { label: 'Skills & Onboarding', area: 'people' },
  documents: { label: 'Documents & Signatures', area: 'people' },
  handbook: { label: 'Knowledge Hub', area: 'start' },
  compliance: { label: 'Monday Compliance', area: 'people' },
  attendance: { label: 'Attendance & Sick Leave', area: 'people' },
  leavers: { label: 'Leaver Checklists', area: 'people' },
  surveys: { label: 'Workplace Surveys', area: 'voice' },
  pulse: { label: 'Team Pulse', area: 'voice' },
  feedback: { label: 'Anonymous Feedback', area: 'voice' },
  ideas: { label: 'Team Ideas', area: 'voice' },
  updates: { label: 'You Said, We Did', area: 'voice' },
  surveyManagement: { label: 'Manage Surveys & Reports', area: 'management' },
  questionBank: { label: 'Culture Survey Question Bank', area: 'management' },
  feedbackInbox: { label: 'Feedback Inbox', area: 'management' },
  ideasInbox: { label: 'Ideas Inbox', area: 'management' },
  access: { label: 'People & Access', area: 'management' },
  help: { label: 'Help', area: 'start' },
  platforms: { label: 'All Platforms', area: 'start' },
} as const;

export const hrAreas = {
  start: 'My workspace',
  people: 'People & records',
  voice: 'Surveys & feedback',
  management: 'Administration',
} as const;

export type HrDestinationKey = keyof typeof sections;
export type HrDestination = {
  key: HrDestinationKey;
  href: string;
  label: string;
  area: (typeof sections)[HrDestinationKey]['area'];
  primary?: boolean;
  exact?: boolean;
};

function destination(key: HrDestinationKey, href: string, primary = false, exact = false): HrDestination {
  return { key, href, ...sections[key], primary, exact };
}

export function hrDestinations(role: string, actor: Pick<HrActor,'isDirector'|'isAdmin'|'personId'|'stores'> | null, ideas = 'Team Ideas') {
  const overview = Boolean(actor && (actor.isDirector || actor.stores.length));
  const canReview = role === 'director' || role === 'super_admin';
  const items = [destination('week','/staff/my-week',true)];

  if (actor) {
    items.unshift(destination('dashboard','/hr',true,true));
    items.push(destination('inbox','/hr/inbox'));
    if (actor.personId || overview) items.push(destination('announcements','/hr/announcements'));
    if (actor.personId) items.push(destination('payslips','/hr/payslips'));
    if (actor.isDirector) items.push(destination('payroll','/hr/payroll'));
    if (overview || actor.personId) items.push(destination('roster', '/hr/roster'));
    if (overview) {
      items.push({
        ...destination('people','/hr?view=people',true),
        label: actor.isDirector ? sections.people.label : 'My Team',
      });
      if (actor.personId) items.push(destination('profile',`/hr?person=${actor.personId}`));
    } else {
      items.push(destination('profile','/hr?view=profile',true));
    }
    if (actor.personId || overview) items.push(destination('tasks','/hr/tasks'));
    if (actor.personId || overview) items.push(destination('academy','/hr/academy'));
    items.push(destination('skills','/hr/skills'), destination('documents','/hr/documents'));
    if (actor.personId || overview) items.push(destination('pulse','/hr/pulse'));
  }

  items.push(destination('handbook','/staff/handbook'), destination('help','/staff/help',true));

  if (overview) {
    items.push(destination('reports','/hr/reports'));
    items.push(destination('compliance','/hr/compliance'), destination('leavers','/hr/leavers'));
  }

  if (actor?.isDirector) items.push(destination('recruitment','/hr/recruitment'), destination('attendance','/hr/attendance'));

  items.push(
    destination('surveys','/staff/culture'),
    destination('feedback','/staff/feedback'),
    { ...destination('ideas','/staff/ideas'), label: ideas },
  );

  if (role !== 'manager') items.push(destination('updates','/staff/culture/updates'));

  if (canReview) {
    items.push(
      destination('surveyManagement','/staff/culture/manage'),
      destination('questionBank','/staff/culture/manage/question-bank'),
      destination('feedbackInbox','/staff/feedback/inbox'),
      destination('ideasInbox','/staff/ideas/inbox'),
    );
  }
  if (actor?.isAdmin) items.push(destination('access','/admin/people'));
  items.push(destination('platforms','/portal'));
  return Object.keys(hrAreas).flatMap(area => items.filter(item => item.area === area));
}

export function hrLandingView(query: {
  view?: string; person?: string; location?: string; archived?: string;
  error?: string; saved?: string; profile?: string;
}) {
  if (query.view === 'people' || query.view === 'profile' ||
      query.person || query.location || query.archived || query.error || query.saved || query.profile) return 'people';
  return 'dashboard';
}

