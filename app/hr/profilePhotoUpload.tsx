'use client';

import { useState } from 'react';
import { useFormStatus } from 'react-dom';
import { saveProfilePhoto } from './profileDetailsActions';
import { maxProfilePhotoBytes, prepareProfilePhoto } from './prepareProfilePhoto';

function UploadButton({ hasPhoto }: { hasPhoto: boolean }) {
  const { pending } = useFormStatus();
  return <button className="hr-button disabled:opacity-60" disabled={pending}>
    {pending ? 'Saving photo…' : hasPhoto ? 'Replace photo' : 'Upload photo'}
  </button>;
}

export function ProfilePhotoUpload({ id, hasPhoto }: { id: number; hasPhoto: boolean }) {
  const [error, setError] = useState('');

  async function upload(form: FormData) {
    setError('');
    const file = form.get('photo');
    if (!(file instanceof File) || !file.size || file.size > maxProfilePhotoBytes) {
      setError('Choose a JPG, PNG or WebP photo up to 10 MB.');
      return;
    }
    try {
      form.set('photo', await prepareProfilePhoto(file));
    } catch {
      setError('This photo could not be prepared. Choose another JPG, PNG or WebP up to 10 MB.');
      return;
    }
    await saveProfilePhoto(form);
  }

  return (
    <form action={upload} className="hr-form !grid-cols-1">
      <input type="hidden" name="person" value={id} />
      <label>Choose a photo
        <input name="photo" type="file" accept="image/jpeg,image/png,image/webp" required />
        <span className="text-xs font-normal text-slate-600">JPG, PNG or WebP, up to 10 MB.</span>
      </label>
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      <div><UploadButton hasPhoto={hasPhoto} /></div>
    </form>
  );
}
