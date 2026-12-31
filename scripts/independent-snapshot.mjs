// Run only in the source repository. Never include this migration tool in the new project.
import { trainingSource } from './independent-lessons.mjs';
import { execFileSync } from 'node:child_process';
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve, relative, isAbsolute, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const prompts = new Set([
  'lib/hrLocale.ts',
  'lib/hrSurveyMessages.ts',
  'lib/hrPulse.ts',
  'lib/staffBrand.ts',
  'lib/peopleDevelopment.ts',
  'app/staff/culture/manage/surveyFields.tsx',
  'scripts/staff-brand.test.mjs',
]);

export function eligible(path, mode = '100644') {
  if (mode !== '100644' || /[\\\x00-\x1f:]|(^|\/)\.|\/\/|^\//.test(path)) return false;
  if (
    /oakberry|berryoak|(?:^|\/)(?:seeds?|exports?|backups?|fixtures?|credentials?|private|uploads?)(?:[./_-]|$)/i.test(
      path,
    )
  )
    return false;
  return (
    /^(app|lib|components|types)\/.+\.(tsx?|jsx?|css)$/.test(path) ||
    /^(middleware\.ts|package(-lock)?\.json|tsconfig\.json|(?:next|tailwind|postcss)\.config\.[cm]?[jt]s|public\/roster-sw\.js)$/.test(
      path,
    ) ||
    /^scripts\/(base-schema|db-init|setup-client|verify-client|provision-preview|(?:staff-brand|shift-plan|mail-brand|check-portal|client-access|starter-policy|provision-preview)\.test)\.mjs$/.test(
      path,
    )
  );
}

function change(text, pattern, replacement) {
  const result = text.replace(pattern, replacement);
  if (result === text) throw Error('Source changed. Review the migration rule.');
  return result;
}

export function prepare(path, source) {
  if (!eligible(path) || source.includes('\0')) throw Error('Excluded file');
  if (/(?:docs|drive)\.google\.com[^\s'"`]*(?:\/d\/|\/folders\/|[?&]id=)[\w-]{10,}/i.test(source))
    throw Error('Review embedded document links');
  let s = trainingSource(path, source);
  if (prompts.has(path))
    s = s
      .replaceAll('Berry Good Ideas', 'Team Ideas')
      .replaceAll('OAKBERRY', '{company}')
      .replaceAll('oakberry-hr-language', 'portal-hr-language');
  switch (path) {
    case 'lib/hrTypes.ts':
      s = change(s, /^  \['training', '(?:Food Safety & HACCP Level [12]|Allergen Awareness)'\],\r?\n/gm, '');
      s = change(s, /^  \['requirement', 'Fit for Work declaration'\],\r?\n/m, '');
      break;
    case 'lib/hrWorkforce.ts':
      s = change(s, "const levelOne = label('Food Safety & HACCP Level 1');", '');
      s = change(s, / &&\s*!\(record.kind === 'training' && label\(record.title\) === levelOne\)/, '');
      s = change(
        s,
        /const required = coreChecklist\.filter\([^;]+levelOne\)\);/,
        'const required = coreChecklist;',
      );
      if (s.includes('levelOne')) throw Error('Review workforce exemptions');
      break;
    case 'app/hr/dashboard.tsx':
      s = change(
        s,
        'employment contract, handbook, identity, fitness to work, HACCP Level 2 and allergens',
        'employment contract, handbook and identity',
      );
      break;
    case 'app/company/StarterEditor.tsx':
      s = change(
        s,
        /  'Food service': \{[^{}]+\},/,
        "  General: { training: ['Workplace orientation'], team: 'Team member', lead: 'Team lead' },",
      );
      s = change(s, "('Food service')", "('General')").replace('Team or store lead', 'Team lead');
      break;
    case 'app/company/ShiftEditor.tsx':
      s = change(s, 'Food service', 'General workplace');
      break;
    case 'app/hr/recruitment/applicants/actions.ts':
      s = change(
        s,
        "import { coreChecklist } from '@/lib/hrTypes';",
        "import { readStarterPolicy } from '@/lib/starterPolicyServer';\nimport { starterItems } from '@/lib/starterPolicy';",
      );
      s = change(
        s,
        '    const [, result] = await sql.transaction([',
        '    const starterChecklist = starterItems((await readStarterPolicy()).policy, title);\n    const [, result] = await sql.transaction([',
      );
      s = change(
        s,
        'INSERT INTO hr_records(person_id,kind,title,status)',
        'INSERT INTO hr_records(person_id,kind,title,status,due_date)',
      );
      s = change(
        s,
        "item.value->>1,'open' FROM employee",
        "item.value->>1,'open', ${start}::date + (item.value->>2)::integer FROM employee",
      );
      s = change(s, 'JSON.stringify(coreChecklist)', 'JSON.stringify(starterChecklist)');
      break;
    case 'lib/oaker.ts':
      s = change(
        s,
        /^export const OAKER_QUESTIONS: OakerQuestion\[\] = \[\r?\n(?:  \{ id: [^\n]+\n)+\];/m,
        'export const OAKER_QUESTIONS: OakerQuestion[] = [];',
      );
      s = s.replaceAll('OAKER Express', 'Express');
      break;
    case 'lib/company.ts': {
      const neutral = s.match(/export const clientDefaults: Company = (\{[^{}]+\});/)?.[1];
      if (!neutral) throw Error('Review company defaults');
      s = change(s, /export const defaults = \{[^{}]+\};/, () => 'export const defaults = ' + neutral + ';');
      break;
    }
    case 'lib/workspaceDb.ts':
      s = change(s, /export const legacyHost = [^;]+;/, 'export const legacyHost = false;');
      break;
    case 'lib/db.ts':
      s = change(s, /^async function consolidateFieldLocations\([^]*?^\}\r?\n/m, '');
      s = change(s, /^ +if \(legacyHost\) await consolidateFieldLocations\(sql\);$/gm, '');
      s = change(
        s,
        /^  const locationAliases = [^\n]+\n  if \(legacyHost && locationAliases[^\n]+\n    throw new Error\('Warehouse[^\n]+\n  \}/m,
        '',
      );
      s = change(s, /^const DEFAULT_OAKER_EMAIL_RECIPIENTS = '[^']+';$/m, '');
      s = change(s, /^  const defaultOakerRecipient = legacyHost [^\n]+$/m, '');
      s = change(s, /^    \.\.\.\(defaultOakerRecipient [^\n]+$/m, '');
      s = change(s, 'legacyHost, workspaceSql as getSql', 'workspaceSql as getSql');
      if (
        /legacyHost|consolidateFieldLocations|defaultOakerRecipient|DEFAULT_OAKER_EMAIL_RECIPIENTS|locationAliases/.test(
          s,
        )
      )
        throw Error('Review location and inbox rules');
      break;
    case 'app/hr/attendance/page.tsx':
      s = change(s, 'e.g. Berryoak Ltd', 'Registered employer name');
      break;
    case 'app/careers/page.tsx':
      s = change(
        s,
        "company.website === 'https://oakberry.ie' ? company.website + '/careers' : company.website",
        'company.website',
      );
      break;
    case 'lib/oakerEmail.ts':
      s = change(
        s,
        /  const logoPath = join\([^;]+;\s*const uploaded=[^\n]+;\s*if \(!uploaded[^;]+;\s*try \{\s*const data=[^\n]+/,
        "  if (!company.logo.startsWith('data:image/png;base64,')) return null;\n  try {\n    const data = Buffer.from(company.logo.split(',')[1], 'base64');",
      );
      s = s
        .replace('import {defaults,type Company}', 'import {type Company}')
        .replace(/^import .* from 'node:(fs|path)';\r?\n/gm, '');
      break;
    case 'scripts/db-init.mjs':
      s = change(s, /^  await sql`INSERT INTO stores .*Warehouse.*$/m, '');
      break;
    case 'package.json':
    case 'package-lock.json': {
      const pkg = JSON.parse(s);
      pkg.name = 'independent-portal';
      if (path === 'package.json') {
        pkg.description = 'Company workspace';
        pkg.keywords = [];
        pkg.scripts = Object.fromEntries(
          Object.entries(pkg.scripts).filter(([k]) =>
            ['dev', 'build', 'start', 'lint', 'db:init'].includes(k),
          ),
        );
      } else pkg.packages[''].name = pkg.name;
      s = JSON.stringify(pkg, null, 2) + '\n';
    }
  }
  if (
    /\b(?:matcha|bowls?|haccp|allergens?)\b|oakberry|oakbars?\b|berryoak|berry good ideas|claude\.ai\/artifact|BEGIN [\w ]*PRIVATE KEY|postgres(?:ql)?:\/\/[^\s]+@|version https:\/\/git-lfs/i.test(
      s,
    )
  )
    throw Error('Review remaining references');
  return s;
}

export function snapshot(revision, destination, selected) {
  if (!/^[a-f0-9]{40}$/.test(revision)) throw Error('Supply a full reviewed commit SHA');
  const git = (...args) => execFileSync('git', args, { maxBuffer: 16 * 1024 * 1024 });
  const entries = git('ls-tree', '-rz', revision)
    .toString()
    .split('\0')
    .filter(Boolean)
    .map((row) => {
      const i = row.indexOf('\t');
      const [mode, , oid] = row.slice(0, i).split(' ');
      return { path: row.slice(i + 1), mode, oid };
    });
  const ready = new Map();
  const report = { revision, candidates: [], excluded: [], review: [] };
  for (const { path, mode, oid } of entries) {
    if (!eligible(path, mode)) {
      report.excluded.push(path);
      continue;
    }
    const bytes = git('cat-file', 'blob', oid);
    try {
      const data = prepare(path, new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      ready.set(path, data);
      report.candidates.push(path);
    } catch {
      report.review.push(path);
    }
  }
  if (!destination) return report;
  const root = git('rev-parse', '--show-toplevel').toString().trim();
  const rel = relative(
    root,
    resolve(realpathSync(dirname(resolve(destination))), basename(resolve(destination))),
  );
  if (
    !rel.startsWith('..' + sep) ||
    isAbsolute(rel) ||
    !selected?.length ||
    selected.some((p) => !ready.has(p)) ||
    new Set(selected).size !== selected.length
  )
    throw Error('Choose a new directory outside the checkout and only explicitly reviewed candidate paths.');
  mkdirSync(destination, { mode: 0o700 });
  for (const path of selected) {
    const file = join(destination, path);
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    writeFileSync(file, ready.get(path), { flag: 'wx', mode: 0o600 });
  }
  return { revision, written: selected.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [revision, destination, ...selected] = process.argv.slice(2);
  console.log(JSON.stringify(snapshot(revision, destination, selected), null, 2));
}
