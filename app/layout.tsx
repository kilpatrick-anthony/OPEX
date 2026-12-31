import './globals.css';
import { Providers } from './providers';
import { ModulesProvider, CompanyProvider } from '@/components/Workspace';
import { getCompany, getModules } from '@/lib/companyServer';
import type { CSSProperties } from 'react';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const {company} = await getCompany();
  return { title: company.name + ' Internal Portal' };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const {company} = await getCompany();
  const enabled = await getModules().then(m=>m.enabled).catch(()=>[]);
  return <html lang="en">
    <body style={{'--company':company.colour} as CSSProperties}>
      <ModulesProvider value={enabled}><CompanyProvider value={company}><Providers>{children}</Providers></CompanyProvider></ModulesProvider>
    </body>
  </html>;
}
