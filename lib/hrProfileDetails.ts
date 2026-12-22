import 'server-only';

import type { HrActor } from '@/lib/hrAccess';
import { hrDatabase, type HrPerson } from '@/lib/hrDb';

export type ProfileContact = {
  email: string;
  phone: string;
  address: string;
  postcode: string;
  country: string;
};

export function canViewProfileContact(actor: HrActor, person: HrPerson) {
  return actor.isAdmin || person.user_id === actor.id;
}

export async function getProfileContact(actor: HrActor, person: HrPerson) {
  if (!canViewProfileContact(actor, person)) return undefined;
  const sql = await hrDatabase();
  const [contact] = await sql`
    SELECT c.email, c.phone, c.address, c.postcode, c.country
    FROM hr_profile_contacts c JOIN hr_people p ON p.id = c.person_id
    WHERE p.id = ${person.id} AND (${actor.isAdmin} OR (p.user_id = ${actor.id} AND p.archived_at IS NULL))
  ` as ProfileContact[];
  return contact;
}

export async function getProfilePhotoVersion(personId: number) {
  const sql = await hrDatabase();
  const [row] = await sql`SELECT updated_at::text AS version FROM hr_profile_photos WHERE person_id = ${personId}`;
  return row?.version as string | undefined;
}
