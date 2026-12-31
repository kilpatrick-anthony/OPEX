import 'server-only';
import { getCompany } from './companyServer';
import { mailOrigin } from './mailBrand';

export async function mailCompany() {
  const { company, revision } = await getCompany();
  if (revision < 0) throw Error('Company settings unavailable.');
  return company;
}
export function portalAddress() {
  return mailOrigin(process.env.NEXTAUTH_URL, process.env.NEXT_PUBLIC_APP_URL);
}
