export const staffImportColumns = ['Name', 'Job title', 'Home location', 'Secondary locations', 'Start date'] as const;
export const maxStaffImportRows = 200;
export const maxStaffImportBytes = 256 * 1024;

export type ImportStore = { id: number; name: string };
export type StaffImportRow = {
  line: number;
  name: string;
  title: string;
  home: ImportStore | null;
  secondary: ImportStore[];
  start: string | null;
  issues: string[];
};

export type StaffImportPreview = { rows: StaffImportRow[]; error?: string };

const tidy = (value: string) => value.trim().replace(/\s+/gu, ' ');
const nameKey = (name: string) => tidy(name).toLowerCase();
const locationKey = (name: string) => nameKey(name).normalize('NFD').replace(/\p{M}/gu, '');

function parseCsv(source: string) {
  if (source.includes('\0')) throw new Error('Save the file as CSV UTF-8 and try again.');
  const csv = source.replace(/^\uFEFF/, '');
  const header = csv.split(/\r?\n/, 1)[0];
  const delimiter = header.includes(';') ? ';' : ',';
  const records: { line: number; values: string[] }[] = [];
  let values: string[] = [];
  let value = '';
  let line = 1;
  let recordLine = 1;
  let quoted = false;
  let closed = false;

  for (let i = 0; i <= csv.length; i++) {
    const character = csv[i];
    if (quoted) {
      if (character === undefined) throw new Error(`Row ${recordLine} has an unclosed quote.`);
      if (character === '"') {
        if (csv[i + 1] === '"') {
          value += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else {
        value += character;
        if (character === '\n' || (character === '\r' && csv[i + 1] !== '\n')) line++;
      }
      continue;
    }

    if (character === delimiter) {
      values.push(value);
      value = '';
      closed = false;
    } else if (character === undefined || character === '\r' || character === '\n') {
      values.push(value);
      if (values.some((cell) => cell.trim())) records.push({ line: recordLine, values });
      if (character === '\r' && csv[i + 1] === '\n') i++;
      values = [];
      value = '';
      closed = false;
      recordLine = ++line;
    } else if (character === '"' && !value && !closed) {
      quoted = true;
    } else {
      if (closed || character === '"') throw new Error(`Row ${recordLine} contains unexpected quotes. Save it again as CSV.`);
      value += character;
    }
  }
  return records;
}

function readStartDate(value: string) {
  if (!value) return null;
  const local = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
  const iso = local ? `${local[3]}-${local[2].padStart(2, '0')}-${local[1].padStart(2, '0')}` : value;
  if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(iso)) return undefined;
  const date = new Date(iso);
  return Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== iso ? undefined : iso;
}

export function previewStaffCsv(csv: string, stores: ImportStore[], existingNames: string[]): StaffImportPreview {
  let records: ReturnType<typeof parseCsv>;
  try {
    records = parseCsv(csv);
  } catch (error) {
    return { rows: [], error: (error as Error).message };
  }

  const [header, ...data] = records;
  const columns = header?.values.map(nameKey) ?? [];
  if (new Set(columns).size !== staffImportColumns.length || columns.length !== staffImportColumns.length ||
      staffImportColumns.some((column) => !columns.includes(nameKey(column)))) {
    return { rows: [], error: 'Use the column headings in the template. The columns can be in any order.' };
  }
  if (!data.length) return { rows: [], error: 'Add at least one employee row.' };
  if (data.length > maxStaffImportRows) return { rows: [], error: `Import up to ${maxStaffImportRows} employees per file.` };

  const indexes = staffImportColumns.map((column) => columns.indexOf(nameKey(column)));
  const activeLocations = new Map(stores.map((store) => [locationKey(store.name), store]));
  const knownNames = new Set(existingNames.map(nameKey));
  const occurrences = new Map<string, number>();
  for (const { values } of data) {
    const key = nameKey(values[indexes[0]] ?? '');
    if (key) occurrences.set(key, (occurrences.get(key) ?? 0) + 1);
  }

  return { rows: data.map(({ line, values }) => {
    const [name, title, homeName, secondaryNames, startText] = indexes.map((index) => tidy(values[index] ?? ''));
    const issues: string[] = [];
    if (values.length !== columns.length) issues.push('The number of fields does not match the template.');
    const key = nameKey(name);
    if (!name || name.length > 120) issues.push('Enter a name of up to 120 characters.');
    if (title.length > 100) issues.push('Use a job title of up to 100 characters.');
    if (knownNames.has(key)) issues.push('This name already exists, including archived profiles. Check the directory.');
    if ((occurrences.get(key) ?? 0) > 1) issues.push('This name appears more than once in the file.');

    const home = homeName && locationKey(homeName) !== 'field based' ? activeLocations.get(locationKey(homeName)) : null;
    if (home === undefined) issues.push('Choose an active home location from the list.');
    const secondary = new Map<number, ImportStore>();
    for (const location of secondaryNames.split('|').map(locationKey).filter(Boolean)) {
      const store = activeLocations.get(location);
      if (!store) issues.push('Choose active secondary locations and separate them with |.');
      else if (store.id === home?.id) issues.push('The home location cannot also be a secondary location.');
      else secondary.set(store.id, store);
    }

    const start = readStartDate(startText);
    if (start === undefined) issues.push('Enter a valid start date as YYYY-MM-DD or DD/MM/YYYY.');
    return { line, name: name.slice(0, 120), title: title.slice(0, 100), home: home ?? null,
      secondary: [...secondary.values()], start: start ?? null, issues: [...new Set(issues)] };
  }) };
}
