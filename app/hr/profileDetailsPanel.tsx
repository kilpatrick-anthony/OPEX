import type { ProfileContact } from '@/lib/hrProfileDetails';
import { saveProfileContact, saveProfilePhoto } from './profileDetailsActions';

const messages: Record<string, string> = {
  'contact-saved': 'Personal details saved.',
  'contact-error': 'The details could not be saved. Check the email address and field lengths.',
  'photo-saved': 'Profile photo saved.',
  'photo-removed': 'Profile photo removed.',
  'photo-error': 'The photo could not be saved. Choose a JPG, PNG or WebP under 2 MB.',
};

function ProfileMessage({ status }: { status?: string }) {
  if (!status || !messages[status]) return null;
  const error = status.endsWith('-error');
  return <p role={error ? 'alert' : 'status'} className={error ? 'mt-3 rounded-lg bg-red-50 p-3 text-red-800' : 'mt-3 rounded-lg bg-green-50 p-3 text-green-800'}>{messages[status]}</p>;
}

export function ProfileDetailsPanel({ id, contact, hasPhoto, archived, status }: {
  id: number;
  contact?: ProfileContact;
  hasPhoto: boolean;
  archived: boolean;
  status?: string;
}) {
  return (
    <div className="grid gap-5 lg:grid-cols-[2fr_1fr]">
      <section id="personal-details" className="hr-panel">
        <h2 className="text-xl font-semibold">Personal details</h2>
        <p className="mt-1 text-sm text-slate-600">Visible to the employee and Super Admins. The contact email does not change the employee’s login.</p>
        <ProfileMessage status={status?.startsWith('contact-') ? status : undefined} />
        {archived ? (
          <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
            {([
              ['Personal email', contact?.email], ['Phone number', contact?.phone],
              ['Home address', contact?.address], ['Eircode or postcode', contact?.postcode], ['Country', contact?.country],
            ] as const).map(([label, value]) => <div key={label}>
              <dt className="font-medium">{label}</dt>
              <dd className="whitespace-pre-wrap break-words text-slate-600">{value || '—'}</dd>
            </div>)}
          </dl>
        ) : (
          <form action={saveProfileContact} className="hr-form">
            <input type="hidden" name="person" value={id} />
            <label>Personal email<input type="email" name="email" maxLength={254} defaultValue={contact?.email} /></label>
            <label>Phone number<input type="tel" name="phone" maxLength={40} defaultValue={contact?.phone} /></label>
            <label className="sm:col-span-2">Home address<textarea name="address" rows={3} maxLength={500} defaultValue={contact?.address} /></label>
            <label>Eircode or postcode<input name="postcode" maxLength={30} defaultValue={contact?.postcode} /></label>
            <label>Country<input name="country" maxLength={80} defaultValue={contact?.country} /></label>
            <div className="sm:col-span-2"><button className="hr-button">Save personal details</button></div>
          </form>
        )}
      </section>
      <section id="profile-photo" className="hr-panel">
        <h2 className="text-xl font-semibold">Profile photo</h2>
        <p className="mt-1 text-sm text-slate-600">Visible to people who already have access to this HR profile.</p>
        <ProfileMessage status={status?.startsWith('photo-') ? status : undefined} />
        {archived ? <p className="mt-3 text-sm text-slate-600">{hasPhoto ? 'Photo shown above.' : 'No photo uploaded.'}</p> : (
          <>
            <form action={saveProfilePhoto} className="hr-form !grid-cols-1">
              <input type="hidden" name="person" value={id} />
              <label>Choose a photo
                <input name="photo" type="file" accept="image/jpeg,image/png,image/webp" required />
                <span className="text-xs font-normal text-slate-600">JPG, PNG or WebP, up to 2 MB.</span>
              </label>
              <div><button className="hr-button">{hasPhoto ? 'Replace photo' : 'Upload photo'}</button></div>
            </form>
            {hasPhoto && <form action={saveProfilePhoto} className="mt-3">
              <input type="hidden" name="person" value={id} />
              <button name="intent" value="remove" className="hr-link text-sm">Remove photo</button>
            </form>}
          </>
        )}
      </section>
    </div>
  );
}
