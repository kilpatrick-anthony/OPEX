export const defaults = {
  name: 'OAKBERRY',
  colour: '#502369',
  logo: '/oakberry-logo.png',
  opex: 'OPEX',
  hr: 'HR',
  oaker: 'OAKER Experience',
  ideas: 'Berry Good Ideas',
  website: 'https://oakberry.ie',
  trainingUrl: 'https://claude.ai/artifact/5hHmq5uURoLnG87DG8KxZo',
  applicantPrivacyUrl: 'https://oakberry.ie/your-data',
};

export type Company = typeof defaults;

export function parseCompany(input: Partial<Company>): Company | null {
  if (!input || typeof input !== 'object') return null;
  const clean = { ...defaults };
  // Older exports have no staff ideas label or public link.
  const legacyOak = input.name === defaults.name && input.logo === defaults.logo;
  input = {
    trainingUrl: legacyOak ? defaults.trainingUrl : '',
    applicantPrivacyUrl: legacyOak ? defaults.applicantPrivacyUrl : '',
    ideas: legacyOak ? defaults.ideas : 'Team Ideas', website: legacyOak ? defaults.website : '', ...input };
  for (const key of Object.keys(defaults) as (keyof Company)[]) {
    if (typeof input[key] !== 'string') return null;
    const value = input[key].trim();
    const link = key === 'website' || key === 'trainingUrl' || key === 'applicantPrivacyUrl';
    if (/[\x00-\x1f]/.test(value) || (!value && key !== 'logo' && !link)) return null;
    if (link) {
      if (value) {
        try {
          const url = new URL(value);
          if (url.protocol !== 'https:' || !value.startsWith('https://') || url.username || url.password || value.length > 1024) return null;
        } catch { return null; }
      }
    } else if (key === 'colour') {
      if (!/^#[a-f0-9]{6}$/i.test(value)) return null;
    } else if (key === 'logo') {
      if (value.startsWith('data:image/png;base64,')) {
        if(value.length>160000 || !/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(value))return null;
      } else if (value && value !== defaults.logo) {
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
  name: 'Company', colour: '#275454', logo: '', opex: 'Expenses', hr: 'People', oaker: 'Standards', ideas: 'Team Ideas', website: '', trainingUrl: '', applicantPrivacyUrl: '',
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

export type PortalReport = {
  format: 'portal-check-v1';
  id: string;
  origin: string;
  created: number;
  available: ModuleKey[];
  enabled: ModuleKey[];
};

export function comparePortal(
  input: unknown,
  profile: { id: string; origin: string; assigned: ModuleKey[] | null },
  now = Date.now(),
) {
  const report = input as Partial<PortalReport> | null;
  const available = parseModules(report?.available);
  const enabled = parseModules(report?.enabled);
  if (report?.format !== 'portal-check-v1' || typeof report.created !== 'number' ||
      !Number.isSafeInteger(report.created) || typeof report.id !== 'string' ||
      typeof report.origin !== 'string' || !clientIdentity(report.id, report.origin) ||
      !available || !enabled || enabled.some(key => !available.includes(key))) {
    return { error: 'Choose a valid portal check file from Company settings.' };
  }
  if (report.id !== profile.id || report.origin !== profile.origin) {
    return { error: 'The client ID or portal address differs. Check the deployment and selected client.' };
  }
  if (now - report.created > 86400000 || report.created > now + 300000) {
    return { error: 'Check the device clock and download a fresh report. Reports expire after 24 hours.' };
  }
  const assigned = profile.assigned;
  return {
    created: report.created,
    missing: assigned?.filter(key => !available.includes(key)) ?? [],
    extra: assigned ? available.filter(key => !assigned.includes(key)) : [],
    paused: available.filter(key => !enabled.includes(key)),
    enabled,
  };
}
