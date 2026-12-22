'use server';

import { redirect } from 'next/navigation';
import sharp from 'sharp';
import { getHrActor, getHrPerson } from '@/lib/hrAccess';
import { hrDatabase } from '@/lib/hrDb';
import { canViewProfileContact } from '@/lib/hrProfileDetails';
import { profilePhotoRequestBytes } from './prepareProfilePhoto';

const field = (form: FormData, key: string) => String(form.get(key) ?? '').trim();
const photoFormats = new Set(['jpeg', 'png', 'webp']);

function matchesRasterSignature(bytes: Buffer) {
  return bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ||
    bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ||
    (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP');
}

function profileResult(id: number, panel: string, result: string): never {
  redirect(`/hr?person=${id}&profile=${result}#${panel}`);
}

async function editableProfile(form: FormData) {
  const actor = await getHrActor();
  const id = Number(form.get('person'));
  if (!actor || !Number.isInteger(id) || id < 1 || id > 2_147_483_647) redirect('/hr');
  const person = await getHrPerson(actor, id);
  if (!person || person.archived_at || !canViewProfileContact(actor, person)) redirect('/hr');
  return { actor, id };
}

export async function saveProfileContact(form: FormData) {
  const { actor, id } = await editableProfile(form);
  const email = field(form, 'email');
  const phone = field(form, 'phone');
  const address = field(form, 'address');
  const postcode = field(form, 'postcode');
  const country = field(form, 'country');
  if (email.length > 254 || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) ||
    phone.length > 40 || address.length > 500 || postcode.length > 30 || country.length > 80) {
    return profileResult(id, 'personal-details', 'contact-error');
  }

  const sql = await hrDatabase();
  const result = await sql`
    WITH changed AS (
      INSERT INTO hr_profile_contacts (person_id, email, phone, address, postcode, country)
      SELECT id, ${email}, ${phone}, ${address}, ${postcode}, ${country}
      FROM hr_people WHERE id = ${id} AND archived_at IS NULL AND (${actor.isAdmin} OR user_id = ${actor.id})
      ON CONFLICT (person_id) DO UPDATE SET email = excluded.email, phone = excluded.phone,
        address = excluded.address, postcode = excluded.postcode, country = excluded.country
      RETURNING person_id
    )
    INSERT INTO hr_events (person_id, actor, event)
    SELECT person_id, ${actor.id}, 'Personal details updated' FROM changed RETURNING person_id
  `;
  return profileResult(id, 'personal-details', result.length ? 'contact-saved' : 'contact-error');
}

export async function saveProfilePhoto(form: FormData) {
  const { actor, id } = await editableProfile(form);
  if (form.get('intent') === 'remove') {
    const sql = await hrDatabase();
    const result = await sql`
      WITH changed AS (
        DELETE FROM hr_profile_photos f USING hr_people p
        WHERE f.person_id = p.id AND p.id = ${id} AND p.archived_at IS NULL AND (${actor.isAdmin} OR p.user_id = ${actor.id})
        RETURNING f.person_id
      )
      INSERT INTO hr_events (person_id, actor, event)
      SELECT person_id, ${actor.id}, 'Profile photo removed' FROM changed RETURNING person_id
    `;
    return profileResult(id, 'profile-photo', result.length ? 'photo-removed' : 'photo-error');
  }
  const file = form.get('photo');
  if (!(file instanceof File) || !file.size || file.size > profilePhotoRequestBytes) return profileResult(id, 'profile-photo', 'photo-error');

  const bytes = Buffer.from(await file.arrayBuffer());
  if (!matchesRasterSignature(bytes)) return profileResult(id, 'profile-photo', 'photo-error');

  let contents: string;
  try {
    const image = sharp(bytes, { limitInputPixels: 24_000_000 });
    const metadata = await image.metadata();
    if (!metadata.format || !photoFormats.has(metadata.format) || (metadata.pages ?? 1) !== 1) {
      throw new Error('Unsupported profile photo');
    }
    const normalized = await image.autoOrient().resize({ width: 512, height: 512, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 85 }).toBuffer();
    contents = normalized.toString('base64');
  } catch {
    return profileResult(id, 'profile-photo', 'photo-error');
  }

  const sql = await hrDatabase();
  const result = await sql`
    WITH changed AS (
      INSERT INTO hr_profile_photos (person_id, contents)
      SELECT id, decode(${contents}, 'base64')
      FROM hr_people WHERE id = ${id} AND archived_at IS NULL AND (${actor.isAdmin} OR user_id = ${actor.id})
      ON CONFLICT (person_id) DO UPDATE SET contents = excluded.contents, updated_at = clock_timestamp() RETURNING person_id
    )
    INSERT INTO hr_events (person_id, actor, event)
    SELECT person_id, ${actor.id}, 'Profile photo updated' FROM changed RETURNING person_id
  `;
  return profileResult(id, 'profile-photo', result.length ? 'photo-saved' : 'photo-error');
}
