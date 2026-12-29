export const defaults = {
  name: 'OAKBERRY',
  colour: '#502369',
  logo: '/oakberry-logo.png',
  opex: 'OPEX',
  hr: 'HR',
  oaker: 'OAKER Experience',
};

export type Company = typeof defaults;

export function parseCompany(input: Partial<Company>): Company | null {
  const clean = { ...defaults };
  for (const key of Object.keys(defaults) as (keyof Company)[]) {
    const value = input[key]?.trim();
    if (value === undefined || (!value && key !== 'logo')) return null;
    if (key === 'colour') {
      if (!/^#[a-f0-9]{6}$/i.test(value)) return null;
    } else if (key === 'logo') {
      if (value && value !== defaults.logo) {
        try {
          const url = new URL(value);
          if (url.protocol !== 'https:' || url.username || url.password || value.length > 1024) return null;
        } catch { return null; }
      }
    } else if (value.length > 40) return null;
    clean[key] = value;
  }
  return clean;
}
