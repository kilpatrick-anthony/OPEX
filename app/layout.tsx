import './globals.css';
import { Providers } from './providers';
import { CompanyProvider } from '@/components/Workspace';
import { getCompany } from '@/lib/companyServer';
import type { CSSProperties } from 'react';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const {company} = await getCompany();
  return { title: company.name + ' Internal Portal' };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const {company} = await getCompany();
  return <html lang="en">
    <body style={{'--company':company.colour} as CSSProperties}>
      <CompanyProvider value={company}><Providers>{children}</Providers></CompanyProvider>
    </body>
  </html>;
}
