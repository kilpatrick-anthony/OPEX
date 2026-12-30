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
  if (!input || typeof input !== 'object') return null;
  const clean = { ...defaults };
  for (const key of Object.keys(defaults) as (keyof Company)[]) {
    if (typeof input[key] !== 'string') return null;
    const value = input[key].trim();
    if (/[\x00-\x1f]/.test(value) || (!value && key !== 'logo')) return null;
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


export function portalOrigin(value: string) {
  if (!value.trim()) return '';
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' ||
        url.search || url.hash || url.origin.length > 255) return null;
    return url.origin;
  } catch { return null; }
}

export const clientDefaults: Company = {
  name: 'Company', colour: '#275454', logo: '', opex: 'Expenses', hr: 'People', oaker: 'Standards',
};

export function setupLocations(input: string) {
  const names = input.split('\n').map(s => s.trim()).filter(Boolean);
  if (!names.length || names.length > 100 || names.some(name => name.length > 80 || /[\x00-\x1f]/.test(name))) return null;
  return new Set(names.map(s => s.toLowerCase())).size === names.length ? names : null;
}

export function clientIdentity(id: string, address: string) {
  const origin = portalOrigin(address);
  if (!origin || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id)) return null;
  return { id, origin };
}

export const moduleKeys = ['hr', 'opex', 'oaker'] as const;
export type ModuleKey = typeof moduleKeys[number];

export function parseModules(input: unknown): ModuleKey[] | null {
  if (!Array.isArray(input) || !input.length || input.some(key => !moduleKeys.includes(key))) return null;
  return moduleKeys.filter(key => input.includes(key));
}
