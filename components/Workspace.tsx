'use client';

import Link from 'next/link';
import { createContext, useContext, useState } from 'react';
import { usePathname } from 'next/navigation';
import { defaults, type Company, type ModuleKey } from '@/lib/company';
import { useCurrentUser } from '@/lib/userContext';
import { userCanAccessPortal } from '@/lib/portalAccess';

const ModulesContext = createContext<ModuleKey[]>([]);
export function ModulesProvider({value, children}: {value: ModuleKey[]; children: React.ReactNode}) {
  return <ModulesContext.Provider value={value}>{children}</ModulesContext.Provider>;
}
export const useModules = () => useContext(ModulesContext);

const CompanyContext = createContext<Company>(defaults);
export function CompanyProvider({value, children}: {value: Company; children: React.ReactNode}) {
  return <CompanyContext.Provider value={value}>{children}</CompanyContext.Provider>;
}
export const useCompany = () => useContext(CompanyContext);

export function Wordmark() {
  const {name, logo} = useCompany();
  const [failed, setFailed] = useState('');
  return logo && failed !== logo
    ? <img src={logo} alt={name} referrerPolicy="no-referrer" onError={() => setFailed(logo)}
        className="inline-block h-9 max-w-full object-contain"/>
    : <span className="block truncate text-lg font-bold">{name}</span>;
}

export function useWorkspaces() {
  const company = useCompany();
  const enabled=useModules();
  const {user} = useCurrentUser();
  const areas = [
    {key:'opex', href:user?.role === 'store_staff' ? '/requests' : '/dashboard', description:'Operational Expenditure'},
    {key:'hr', href:'/hr', description:'People, Training & Compliance'},
    {key:'oaker', href:'/oaker', description:'Store Standards'},
  ] as const;
  return areas.filter(({key}) => enabled.includes(key) && user && (user.role === 'super_admin' ||
    (userCanAccessPortal(user.portalAccess,key) && !(user.sharedStore && key === 'hr'))))
    .map(area => ({...area, label:company[area.key]}));
}

const paths = {
  opex:'M5 3h14v18l-3-2-4 2-4-2-3 2z M9 8h6 M9 12h4',
  hr:'M15 8a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M5 20a7 7 0 0 1 14 0 M4 8v.1 M20 8v.1',
  oaker:'M9 5H5v16h14V5h-4 M9 3h6v4H9z M8 14l3 3 5-6',
  Home:'M3 11l9-8 9 8 M5 10v11h5v-7h4v7h5V10',
  'My Week':'M3 5h18v16H3z M7 3v4 M17 3v4 M3 10h18',
  Feedback:'M3 4h18v13H9l-6 4z M7 9h10 M7 13h6',
  Ideas:'M9 21h6 M9 17c0-4-4-4-4-8a7 7 0 0 1 14 0c0 4-4 4-4 8z',
};

export function Icon({name}: {name:keyof typeof paths}) {
  return <svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>;
}

export const shortcuts = [
  ['My Week','/staff/my-week'], ['Feedback','/staff/feedback'], ['Ideas','/staff/ideas'],
] as const;

export function MobileDock() {
  const path = usePathname();
  const links = [['Home','/portal'], ...(useModules().includes('hr') ? shortcuts : [])] as const;
  return <nav style={{gridTemplateColumns:'repeat('+links.length+',1fr)'}} aria-label="Quick access" className="workspace-dock">
    {links.map(([label,href]) => <Link key={href} href={href} aria-current={path === href ? 'page' : undefined}>
      <Icon name={label}/>{label}
    </Link>)}
  </nav>;
}
