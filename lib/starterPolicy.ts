export type StarterRole = { title: string; pack: 'team' | 'lead'; training: string[] };
export type StarterPolicy = {
  requirements: string[];
  training: string[];
  roles: StarterRole[];
  reviewDays: number | null;
};
export type StarterItem = ['requirement' | 'training' | 'probation', string, number | null];

const normal = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
function valid(value: unknown, max: number): value is string {
  return (
    typeof value === 'string' && value.trim().length > 0 && value.length <= max && !/[\x00-\x1f]/.test(value)
  );
}
function list(input: unknown, max: number) {
  if (!Array.isArray(input) || input.length > max || input.some((item) => !valid(item, 120))) return null;
  const names: string[] = input.map((item) => item.trim());
  return new Set(names.map(normal)).size === names.length ? names : null;
}
export function parseStarterPolicy(raw: unknown): StarterPolicy | null {
  const data = raw as Partial<StarterPolicy> | null;
  if (!data || !Array.isArray(data.roles) || data.roles.length > 50) return null;
  const requirements = list(data.requirements, 30),
    training = list(data.training, 30);
  const days = data.reviewDays;
  if (
    !requirements ||
    !training ||
    (!requirements.length && !training.length) ||
    (days !== null && (typeof days !== 'number' || !Number.isInteger(days) || days < 1 || days > 730))
  )
    return null;
  const roles: StarterRole[] = [];
  for (const role of data.roles) {
    if (!role || !valid(role.title, 100) || !['team', 'lead'].includes(role.pack)) return null;
    const extra = list(role.training, 15);
    if (!extra || roles.some((r) => normal(r.title) === normal(role.title))) return null;
    roles.push({ title: role.title.trim(), pack: role.pack, training: extra });
  }
  return { requirements, training, roles, reviewDays: days };
}
export function roleFor(policy: StarterPolicy, title: string) {
  return policy.roles.find((role) => normal(role.title) === normal(title));
}
export function packFor(policy: StarterPolicy, title: string) {
  return roleFor(policy, title)?.pack ?? (/lead/i.test(title) ? 'lead' : 'team');
}
export function starterItems(policy: StarterPolicy, title: string): StarterItem[] {
  const items: StarterItem[] = policy.requirements.map((label) => ['requirement', label, null]);
  const seen = new Set<string>();
  for (const label of [...policy.training, ...(roleFor(policy, title)?.training ?? [])]) {
    if (!seen.has(normal(label))) items.push(['training', label, null]);
    seen.add(normal(label));
  }
  if (policy.reviewDays !== null) items.push(['probation', 'Probation review', policy.reviewDays]);
  return items;
}
