import { getCompany } from '@/lib/companyServer';
import { Navbar } from '@/components/Navbar';
import { getHrActor } from '@/lib/hrAccess';
import { hrDestinations } from '@/lib/hrDestinations';
import { getInternalUser } from '@/lib/internalUser';
import { getHrLocale } from '@/lib/hrLocaleServer';
import { getMyPulse } from '@/lib/hrPulseDb';

export async function HrNavigation({ peopleSelected = false, profileSelected = false }: {
  peopleSelected?: boolean; profileSelected?: boolean;
} = {}) {
  const { company } = await getCompany();
  const user = await getInternalUser();
  if (!user) return null;
  const actor = await getHrActor();
  const items = hrDestinations(user.role, actor, company.ideas);
  const pulse = await getMyPulse(actor).catch(() => null);
  const itemsWithSelection = items.map((item) => {
    if (item.key === 'dashboard' && peopleSelected) return { ...item, active: false };
    if (item.key === 'people') return { ...item, active: peopleSelected && !profileSelected };
    if (item.key === 'profile') return { ...item, active: profileSelected };
    return item;
  });
  return <Navbar hrItems={itemsWithSelection} staff={!actor} hrLocale={getHrLocale()} pulsePending={Boolean(pulse && !pulse.responded)} />;
}

