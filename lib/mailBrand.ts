import type { Company } from './company';

export function htmlText(value: unknown) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function mailOrigin(auth?: string, publicUrl?: string) {
  const values = [auth, publicUrl].filter((value): value is string => Boolean(value));
  const origins = values.map((value) => {
    const url = new URL(value);
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash
    )
      throw Error('Invalid portal address for email.');
    return url.origin;
  });
  if (!origins.length || new Set(origins).size !== 1)
    throw Error('Missing or inconsistent portal address for email.');
  return origins[0];
}

export function sender(label: string, override = process.env.SMTP_FROM, address = process.env.SMTP_USER) {
  if (override) return override;
  if (!address) throw Error('Missing SMTP sender.');
  return { name: label, address };
}
export function reportSlug(label: string) {
  return (
    label
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'report'
  );
}
export function reportColour(hex: string) {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const luminance = rgb
    .map((v) => v / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const bright = luminance[0] * 0.2126 + luminance[1] * 0.7152 + luminance[2] * 0.0722 > 0.18;
  const channels = bright ? rgb.map((v) => Math.floor(v * 0.45)) : rgb;
  return { channels, css: '#' + channels.map((v) => v.toString(16).padStart(2, '0')).join('') };
}
export function checkLabel(company: Company, mode: string) {
  return company.oaker + (mode === 'express' ? ' Express' : ' Full check');
}
