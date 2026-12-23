import { Navbar, type HrNavItem } from '@/components/Navbar';
import { getHrActor } from '@/lib/hrAccess';
import { getInternalUser } from '@/lib/internalUser';
import { getHrLocale } from '@/lib/hrLocaleServer';

export async function HrNavigation({ profileSelected = false }: { profileSelected?: boolean } = {}) {
  const user = await getInternalUser();
  if (!user) return null;

  const actor = await getHrActor();
  const canReview = user.role === 'director' || user.role === 'super_admin';
  const hasOverview = Boolean(actor && (actor.isDirector || actor.stores.length));
  const items: HrNavItem[] = [
    { href: '/staff/my-week', label: 'My Week', primary: true },
  ];

  if (actor) {
    items.push({
      href: '/hr',
      label: actor.isDirector ? 'People Overview' : hasOverview ? 'My Team' : 'My Profile',
      primary: true,
      exact: true,
      active: profileSelected && hasOverview ? false : undefined,
    });
    items.push({ href: '/hr/skills', label: 'Skills & Onboarding', primary: true });
  }

  items.push({ href: '/staff/handbook', label: 'Shift Handbook', primary: true });

  if (hasOverview && actor?.personId) {
    items.push({ href: `/hr?person=${actor.personId}`, label: 'My Profile', active: profileSelected });
  }

  if (hasOverview) {
    items.push({ href: '/hr/compliance', label: 'Monday Compliance' });
    items.push({ href: '/hr/leavers', label: 'Leaver Checklists' });
  }

  items.push(
    { href: '/staff/culture', label: 'Workplace Surveys' },
    { href: '/staff/feedback', label: 'Anonymous Feedback' },
    { href: '/staff/ideas', label: 'Berry Good Ideas' },
  );

  if (user.role !== 'manager') items.push({ href: '/staff/culture/updates', label: 'You Said, We Did' });

  if (canReview) {
    items.push(
      { href: '/staff/culture/manage', label: 'Manage Surveys & Reports' },
      { href: '/staff/culture/manage/question-bank', label: 'Culture Survey Question Bank' },
      { href: '/staff/feedback/inbox', label: 'Feedback Inbox' },
      { href: '/staff/ideas/inbox', label: 'Ideas Inbox' },
    );
  }
  if (actor?.isAdmin) items.push({ href: '/admin/people', label: 'People & Access' });
  items.push({ href: '/portal', label: 'All Platforms' });

  return <Navbar hrItems={items} staff={!actor} hrLocale={getHrLocale()} />;
}
