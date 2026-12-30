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
  ['Find a tool', 'Aimsigh uirlis', 'Buscar ferramenta', 'Rechercher un outil', 'Buscar herramienta', 'Werkzeug suchen'],
  ['No matching tools', 'Níor aimsíodh aon uirlis', 'Nenhuma ferramenta encontrada', 'Aucun outil trouvé', 'No se encontraron herramientas', 'Keine Werkzeuge gefunden'],
  ['Recruitment', 'Earcaíocht', 'Recrutamento', 'Recrutement', 'Selección de personal', 'Personalgewinnung'],
  ['Staff and turnover by store', 'Foireann agus láimhdeachas foirne de réir siopa', 'Equipe e rotatividade por loja', 'Effectifs et rotation par magasin', 'Plantilla y rotación por tienda', 'Personal und Fluktuation je Filiale'],
  ['Attendance, training and leave by store', 'Tinreamh, oiliúint agus saoire de réir siopa', 'Frequência, treinamento e férias por loja', 'Présence, formation et congés par magasin', 'Asistencia, formación y permisos por tienda', 'Anwesenheit, Schulungen und Urlaub je Filiale'],
  ['My workspace', 'Mo spás oibre', 'Meu espaço de trabalho', 'Mon espace', 'Mi espacio', 'Mein Arbeitsbereich'],
  ['People & records', 'Foireann agus taifid', 'Pessoas e registros', 'Personnel et dossiers', 'Personal y registros', 'Team und Unterlagen'],
  ['Surveys & feedback', 'Suirbhéanna agus aiseolas', 'Pesquisas e feedback', 'Sondages et avis', 'Encuestas y comentarios', 'Umfragen und Feedback'],
  ['Administration', 'Riarachán', 'Administração', 'Administration', 'Administración', 'Verwaltung'],
  ['Language', 'Teanga', 'Idioma', 'Langue', 'Idioma', 'Sprache'],
  ['HR Dashboard', 'Deais Acmhainní Daonna', 'Painel de RH', 'Tableau de bord RH', 'Panel de RR. HH.', 'HR-Übersicht'],
  ['Help', 'Cabhair', 'Ajuda', 'Aide', 'Ayuda', 'Hilfe'],
  ['My Week', 'Mo Sheachtain', 'Minha Semana', 'Ma semaine', 'Mi semana', 'Meine Woche'],
  ['My Profile', 'Mo Phróifíl', 'Meu Perfil', 'Mon profil', 'Mi perfil', 'Mein Profil'],
  ['My Team', 'M’Fhoireann', 'Minha Equipe', 'Mon équipe', 'Mi equipo', 'Mein Team'],
  ['People Overview', 'Forbhreathnú ar an bhFoireann', 'Visão geral da equipe', 'Vue d’ensemble du personnel', 'Vista general del personal', 'Personalübersicht'],
  ['Skills & Onboarding', 'Scileanna agus Ionduchtú', 'Habilidades e integração', 'Compétences et intégration', 'Habilidades e incorporación', 'Kompetenzen und Einarbeitung'],
  ['Store reports', 'Tuairiscí siopa', 'Relatórios de loja', 'Rapports par magasin', 'Informes de tienda', 'Filialberichte'],
  ['Store tasks', 'Tascanna siopa', 'Tarefas da loja', 'Tâches du magasin', 'Tareas de tienda', 'Filialaufgaben'],
  ['Training Academy', 'Acadamh Oiliúna', 'Academia de treinamento', 'Académie de formation', 'Academia de formación', 'Schulungsakademie'],
  ['Knowledge Hub', 'Mol Eolais', 'Central de conhecimento', 'Base de connaissances', 'Centro de conocimiento', 'Wissensportal'],
  ['Shift Handbook', 'Lámhleabhar Seala', 'Manual de turno', 'Guide de service', 'Manual de turno', 'Schichthandbuch'],
  ['Monday Compliance', 'Seiceáil Chomhlíonta an Luain', 'Conformidade de segunda-feira', 'Suivi conformité du lundi', 'Cumplimiento del lunes', 'Compliance am Montag'],
  ['Leaver Checklists', 'Seicliostaí Fágála', 'Listas de desligamento', 'Listes de départ', 'Listas de salida', 'Austrittschecklisten'],
  ['Weekly pulse question available', 'Ceist sheachtainiúil ar fáil', 'Pergunta semanal disponível', 'Question hebdomadaire disponible', 'Pregunta semanal disponible', 'Wöchentliche Frage verfügbar'],
  ['Weekly team pulse', 'Buille seachtainiúil na foirne', 'Pulso semanal da equipe', 'Pouls hebdomadaire de l’équipe', 'Pulso semanal del equipo', 'Wöchentliche Teamstimmung'],
  ['Optional · Anonymous scores', 'Roghnach · Scóir anaithnide', 'Opcional · Respostas anônimas', 'Facultatif · Notes anonymes', 'Opcional · Puntuaciones anónimas', 'Freiwillig · Anonyme Bewertungen'],
  ['How have you felt about working at OAKBERRY this week?', 'Conas a mhothaigh tú faoi bheith ag obair in OAKBERRY an tseachtain seo?', 'Como você se sentiu trabalhando na OAKBERRY esta semana?', 'Comment vous êtes-vous senti au travail chez OAKBERRY cette semaine ?', '¿Cómo te has sentido trabajando en OAKBERRY esta semana?', 'Wie hast du dich diese Woche bei der Arbeit bei OAKBERRY gefühlt?'],
  ['Very poor', 'An-dona', 'Muito mal', 'Très mal', 'Muy mal', 'Sehr schlecht'],
  ['Poor', 'Dona', 'Mal', 'Mal', 'Mal', 'Schlecht'],
  ['Okay', 'Ceart go leor', 'Razoavelmente', 'Correctement', 'Regular', 'Okay'],
  ['Good', 'Go maith', 'Bem', 'Bien', 'Bien', 'Gut'],
  ['Great', 'Ar fheabhas', 'Muito bem', 'Très bien', 'Muy bien', 'Sehr gut'],
  ['Thank you. Your response has been counted.', 'Go raibh maith agat. Tá do fhreagra curtha san áireamh.', 'Obrigado. Sua resposta foi contabilizada.', 'Merci. Votre réponse a été comptabilisée.', 'Gracias. Tu respuesta se ha contabilizado.', 'Danke. Deine Antwort wurde gezählt.'],
  ['One answer per week. Managers see grouped results after the week closes, with at least five responses.', 'Freagra amháin sa tseachtain. Feiceann bainisteoirí torthaí grúpáilte ag deireadh na seachtaine má tá cúig fhreagra ar a laghad ann.', 'Uma resposta por semana. Os gestores veem resultados agrupados após o fim da semana, com pelo menos cinco respostas.', 'Une réponse par semaine. Les responsables voient les résultats groupés après la fin de la semaine, avec au moins cinq réponses.', 'Una respuesta por semana. Los responsables ven resultados agrupados al finalizar la semana, con al menos cinco respuestas.', 'Eine Antwort pro Woche. Führungskräfte sehen Gruppenergebnisse nach Wochenabschluss bei mindestens fünf Antworten.'],
  ['Team Pulse', 'Buille Foirne', 'Pulso da equipe', 'Pouls de l’équipe', 'Pulso del equipo', 'Teamstimmung'],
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
