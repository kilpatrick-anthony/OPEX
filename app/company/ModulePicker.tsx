import type { Company, ModuleKey } from '@/lib/company';

const descriptions = {
  hr: 'People, rostering, payroll, staff tools and recruitment',
  opex: 'Expenses, budgets and approvals',
  oaker: 'Store standards, checks and action plans',
};
export function ModulePicker({
  company,
  available,
  enabled,
}: {
  company: Company;
  available: ModuleKey[];
  enabled: ModuleKey[];
}) {
  return (
    <fieldset className="sm:col-span-2 grid gap-2">
      <legend className="mb-2 font-semibold">Enabled workspaces</legend>
      {available.map((key) => (
        <label
          key={key}
          className="hr-check flex gap-3 items-center border rounded-lg bg-white p-3 cursor-pointer"
        >
          <input
            className="h-5 w-5 shrink-0"
            type="checkbox"
            name="module"
            value={key}
            defaultChecked={enabled.includes(key)}
          />
          <span>
            <strong className="block">{company[key]}</strong>
            <span className="text-sm text-slate-600">{descriptions[key]}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
