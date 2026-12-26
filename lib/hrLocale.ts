export const hrLanguages = {
  en: 'English',
  ga: 'Gaeilge',
  pt: 'Português',
  fr: 'Français',
  es: 'Español',
  de: 'Deutsch',
} as const;

export type HrLocale = keyof typeof hrLanguages;
export const hrLocaleCookie = 'oakberry-hr-language';

export function resolveHrLocale(value: unknown): HrLocale {
  return typeof value === 'string' && Object.hasOwn(hrLanguages, value) ? value as HrLocale : 'en';
}

export type TranslationRow = readonly [english: string, irish: string, portuguese: string, french: string, spanish: string, german: string];
const index = { en: 0, ga: 1, pt: 2, fr: 3, es: 4, de: 5 } as const;

export function makeHrTranslator(rows: readonly TranslationRow[]) {
  const catalogue = new Map(rows.map((row) => [row[0], row]));
  return (locale: HrLocale, english: string, values?: Record<string, string | number>) => {
    const value = catalogue.get(english)?.[index[locale]] ?? english;
    return values ? value.replace(/\{(\w+)\}/g, (token, key: string) => Object.hasOwn(values, key) ? String(values[key]) : token) : value;
  };
}

export const hrNavigationMessages = [
  ['Language', 'Teanga', 'Idioma', 'Langue', 'Idioma', 'Sprache'],
  ['HR Dashboard', 'Deais Acmhainní Daonna', 'Painel de RH', 'Tableau de bord RH', 'Panel de RR. HH.', 'HR-Übersicht'],
  ['Help', 'Cabhair', 'Ajuda', 'Aide', 'Ayuda', 'Hilfe'],
  ['My Week', 'Mo Sheachtain', 'Minha Semana', 'Ma semaine', 'Mi semana', 'Meine Woche'],
  ['My Profile', 'Mo Phróifíl', 'Meu Perfil', 'Mon profil', 'Mi perfil', 'Mein Profil'],
  ['My Team', 'M’Fhoireann', 'Minha Equipe', 'Mon équipe', 'Mi equipo', 'Mein Team'],
  ['People Overview', 'Forbhreathnú ar an bhFoireann', 'Visão geral da equipe', 'Vue d’ensemble du personnel', 'Vista general del personal', 'Personalübersicht'],
  ['Skills & Onboarding', 'Scileanna agus Ionduchtú', 'Habilidades e integração', 'Compétences et intégration', 'Habilidades e incorporación', 'Kompetenzen und Einarbeitung'],
  ['Shift Handbook', 'Lámhleabhar Seala', 'Manual de turno', 'Guide de service', 'Manual de turno', 'Schichthandbuch'],
  ['Monday Compliance', 'Seiceáil Chomhlíonta an Luain', 'Conformidade de segunda-feira', 'Suivi conformité du lundi', 'Cumplimiento del lunes', 'Compliance am Montag'],
  ['Leaver Checklists', 'Seicliostaí Fágála', 'Listas de desligamento', 'Listes de départ', 'Listas de salida', 'Austrittschecklisten'],
  ['Workplace Surveys', 'Suirbhéanna san Ionad Oibre', 'Pesquisas sobre o trabalho', 'Enquêtes sur le travail', 'Encuestas de clima laboral', 'Mitarbeiterbefragungen'],
  ['Anonymous Feedback', 'Aiseolas Anaithnid', 'Feedback anônimo', 'Retours anonymes', 'Comentarios anónimos', 'Anonymes Feedback'],
  ['Anonymous Staff Feedback', 'Aiseolas Anaithnid ón bhFoireann', 'Feedback anônimo da equipe', 'Retours anonymes du personnel', 'Comentarios anónimos del personal', 'Anonymes Mitarbeiterfeedback'],
  ['Berry Good Ideas', 'Berry Good Ideas', 'Berry Good Ideas', 'Berry Good Ideas', 'Berry Good Ideas', 'Berry Good Ideas'],
  ['You Said, We Did', 'Dúirt Sibh, Rinneamar', 'Vocês falaram, nós agimos', 'Vous l’avez dit, nous l’avons fait', 'Nos lo dijisteis, actuamos', 'Ihr habt es gesagt, wir haben gehandelt'],
  ['Manage Surveys & Reports', 'Bainistigh Suirbhéanna agus Tuarascálacha', 'Gerenciar pesquisas e relatórios', 'Gérer les enquêtes et rapports', 'Gestionar encuestas e informes', 'Umfragen und Berichte verwalten'],
  ['Culture Survey Question Bank', 'Banc Ceisteanna Shuirbhé an Chultúir', 'Banco de perguntas da pesquisa de clima', 'Banque de questions des enquêtes', 'Banco de preguntas de clima laboral', 'Fragenpool für Mitarbeiterbefragungen'],
  ['Feedback Inbox', 'Bosca Isteach Aiseolais', 'Caixa de feedback', 'Boîte de retours', 'Bandeja de comentarios', 'Feedback-Postfach'],
  ['Ideas Inbox', 'Bosca Isteach Smaointe', 'Caixa de ideias', 'Boîte à idées', 'Bandeja de ideas', 'Ideen-Postfach'],
  ['People & Access', 'Foireann agus Rochtain', 'Pessoas e acesso', 'Personnel et accès', 'Personal y acceso', 'Personal und Zugriff'],
  ['All Platforms', 'Gach Ardán', 'Todas as plataformas', 'Toutes les plateformes', 'Todas las plataformas', 'Alle Plattformen'],
  ['More', 'Tuilleadh', 'Mais', 'Plus', 'Más', 'Mehr'],
  ['Sign out', 'Sínigh amach', 'Sair', 'Se déconnecter', 'Cerrar sesión', 'Abmelden'],
  ['Open menu', 'Oscail an roghchlár', 'Abrir menu', 'Ouvrir le menu', 'Abrir menú', 'Menü öffnen'],
  ['Close menu', 'Dún an roghchlár', 'Fechar menu', 'Fermer le menu', 'Cerrar menú', 'Menü schließen'],
  ['HR navigation', 'Nascleanúint Acmhainní Daonna', 'Navegação de RH', 'Navigation RH', 'Navegación de RR. HH.', 'HR-Navigation'],
  ['Staff navigation', 'Nascleanúint na foirne', 'Navegação da equipe', 'Navigation du personnel', 'Navegación del personal', 'Mitarbeiternavigation'],
  ['HR', 'AD', 'RH', 'RH', 'RR. HH.', 'HR'],
  ['Staff', 'Foireann', 'Equipe', 'Équipe', 'Personal', 'Team'],
  ['Current', 'Reatha', 'Atual', 'Actuelle', 'Actual', 'Aktuell'],
  ['Open', 'Oscail', 'Abrir', 'Ouvrir', 'Abrir', 'Öffnen'],
  ['Store', 'Siopa', 'Loja', 'Magasin', 'Tienda', 'Filiale'],
  ['People, Training & Compliance', 'Foireann, Oiliúint agus Comhlíonadh', 'Pessoas, treinamento e conformidade', 'Personnel, formation et conformité', 'Personal, formación y cumplimiento', 'Personal, Schulung und Compliance'],
  ['Shift guides, surveys and feedback', 'Treoracha seala, suirbhéanna agus aiseolas', 'Guias de turno, pesquisas e feedback', 'Guides de service, enquêtes et retours', 'Guías de turno, encuestas y comentarios', 'Schichtleitfäden, Umfragen und Feedback'],
  ['Operational Expenditure', 'Caiteachas Oibríochtúil', 'Despesas operacionais', 'Dépenses opérationnelles', 'Gastos operativos', 'Betriebsausgaben'],
  ['Store Standards', 'Caighdeáin Siopa', 'Padrões da loja', 'Standards en magasin', 'Estándares de tienda', 'Filialstandards'],
] as const satisfies readonly TranslationRow[];

export const translateHrNavigation = makeHrTranslator(hrNavigationMessages);
