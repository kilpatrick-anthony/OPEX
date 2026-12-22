import { photoId } from '@/lib/oakerPhotos';
import { neon } from '@neondatabase/serverless';
import { OAKER_ANSWERS, OAKER_QUESTIONS, calculateOakerRating, type OakerAnswer, type OakerMode, type OakerQuestion, type OakerQuestionStats, type OakerRating } from '@/lib/oaker';
import { DEFAULT_PORTAL_ACCESS, normalizePortalAccess, serializePortalAccess, type PortalKey } from '@/lib/portalAccess';

function makeSql() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is required to use database operations.');
  }
  return neon(connectionString);
}

let _sql: ReturnType<typeof makeSql> | null = null;

function getSql(): ReturnType<typeof makeSql> {
  if (!_sql) {
    _sql = makeSql();
  }
  return _sql;
}

let schemaReady: Promise<void> | null = null;
let requiredMigrationsReady: Promise<void> | null = null;

export type Store = {
  id: number;
  name: string;
  budget: number;
  managerUserId?: number | null;
  managerName?: string | null;
  managerEmail?: string | null;
  managerTitle?: string | null;
  managerPortalAccess?: PortalKey[];
  managerCanManageOakerQuestions?: boolean;
  isActive?: boolean;
};

export type User = {
  id: number;
  name: string;
  email: string;
  password: string;
  role: 'employee' | 'field_team' | 'manager' | 'director' | 'super_admin';
  title: string | null;
  storeId: number | null;
  portalAccess: PortalKey[];
  canManageOakerQuestions: boolean;
  isOfficialOakerChecker: boolean;
  isActive: boolean;
};

export type RequestRecord = {
  id: number;
  storeId: number;
  storeName: string;
  userId: number;
  requesterName: string;
  requesterRole?: string;
  requesterTitle?: string | null;
  category: string;
  amount: number;
  description: string;
  receipt?: string;
  status: 'pending' | 'approved' | 'rejected' | 'queried';
  queryComment?: string;
  actionComment?: string;
  actionedByName?: string | null;
  submitterName?: string | null;
  submitterJobRole?: string | null;
  dateOnReceipt?: string | null;
  reimbursable: boolean;
  updatedAt: string;
  createdAt: string;
};

export type NotificationRecord = {
  id: number;
  userId: number;
  requestId: number;
  type: 'approved' | 'rejected' | 'queried';
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
};

export type OakerInspectionRecord = {
  id: number;
  storeId: number;
  storeName: string;
  userId: number;
  inspectorName: string;
  mode: OakerMode;
  score: number;
  maxScore: number;
  percentage: number;
  rating: OakerRating;
  notes: string | null;
  editReason?: string | null;
  editedAt?: string | null;
  reportPath?: string | null;
  reportText?: string | null;
  createdAt: string;
  submittedAt: string;
  isOfficial: boolean;
};

export type OakerResponseRecord = {
  id: number;
  inspectionId: number;
  questionId: number;
  section: string;
  standard: string;
  weighting: number;
  answer: OakerAnswer;
  comments: string | null;
  photos: string[];
};

export type OakerQuestionRecord = OakerQuestion & {
  active: boolean;
  expressPinned: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

const REQUEST_SELECT = `
  r.id,
  r.storeid as "storeId",
  r.userid as "userId",
  r.category,
  r.amount,
  r.description,
  r.receipt,
  r.status,
  r.querycomment as "queryComment",
  r.actioncomment as "actionComment",
  r.submittername as "submitterName",
  r.submitterjobrole as "submitterJobRole",
  r.dateonreceipt as "dateOnReceipt",
  COALESCE(r.reimbursable, true) as "reimbursable",
  r.updatedat as "updatedAt",
  r.createdat as "createdAt"
`;

// Excludes the receipt column to keep list queries small (receipts are base64 images)
const REQUEST_SELECT_LIST = `
  r.id,
  r.storeid as "storeId",
  r.userid as "userId",
  r.category,
  r.amount,
  r.description,
  r.status,
  r.querycomment as "queryComment",
  r.actioncomment as "actionComment",
  r.submittername as "submitterName",
  r.submitterjobrole as "submitterJobRole",
  r.dateonreceipt as "dateOnReceipt",
  COALESCE(r.reimbursable, true) as "reimbursable",
  r.updatedat as "updatedAt",
  r.createdat as "createdAt"
`;

export async function ensureSchema() {
  const sql = getSql();
  await Promise.all([
    sql`CREATE TABLE IF NOT EXISTS users (id SERIAL PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, password TEXT NOT NULL, role TEXT NOT NULL, title TEXT, storeId INTEGER, budget REAL NOT NULL DEFAULT 0, portalAccess TEXT NOT NULL DEFAULT 'opex,oaker', createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP)`,
    sql`CREATE TABLE IF NOT EXISTS stores (id SERIAL PRIMARY KEY, name TEXT NOT NULL UNIQUE, budget REAL NOT NULL DEFAULT 0, createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP)`,
    sql`CREATE TABLE IF NOT EXISTS requests (id SERIAL PRIMARY KEY, storeId INTEGER NOT NULL, userId INTEGER NOT NULL, category TEXT NOT NULL, amount REAL NOT NULL, description TEXT, receipt TEXT, submitterName TEXT, submitterJobRole TEXT, dateOnReceipt DATE, status TEXT NOT NULL DEFAULT 'pending', queryComment TEXT, actionComment TEXT, updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP, createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP)`,
    sql`CREATE TABLE IF NOT EXISTS approvals (id SERIAL PRIMARY KEY, requestId INTEGER NOT NULL, userId INTEGER NOT NULL, action TEXT NOT NULL, comment TEXT, createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP)`,
    sql`CREATE TABLE IF NOT EXISTS notifications (id SERIAL PRIMARY KEY, userId INTEGER NOT NULL, requestId INTEGER NOT NULL, type TEXT NOT NULL, title TEXT NOT NULL, message TEXT NOT NULL, isRead BOOLEAN NOT NULL DEFAULT false, createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP)`,
    sql`CREATE TABLE IF NOT EXISTS password_reset_tokens (id SERIAL PRIMARY KEY, userId INTEGER NOT NULL, token TEXT NOT NULL UNIQUE, expiresAt TIMESTAMP NOT NULL, createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP)`,
    sql`CREATE TABLE IF NOT EXISTS oaker_inspections (id SERIAL PRIMARY KEY, storeId INTEGER NOT NULL, userId INTEGER NOT NULL, checkerName TEXT, mode TEXT NOT NULL, score REAL NOT NULL, maxScore REAL NOT NULL, percentage REAL NOT NULL, rating TEXT NOT NULL, notes TEXT, importKey TEXT, reportPath TEXT, reportText TEXT, createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP, submittedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP)`,
    sql`CREATE TABLE IF NOT EXISTS oaker_responses (id SERIAL PRIMARY KEY, inspectionId INTEGER NOT NULL, questionId INTEGER NOT NULL, section TEXT NOT NULL, standard TEXT NOT NULL, weighting REAL NOT NULL, answer TEXT NOT NULL, comments TEXT, photos TEXT, createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP)`,
    sql`CREATE TABLE IF NOT EXISTS oaker_questions (id INTEGER PRIMARY KEY, section TEXT NOT NULL, standard TEXT NOT NULL, weighting REAL NOT NULL, active BOOLEAN NOT NULL DEFAULT true, expressPinned BOOLEAN NOT NULL DEFAULT false, sortOrder INTEGER NOT NULL DEFAULT 0, createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP)`,
  ]);
  await Promise.all([
    sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS title TEXT`,
    sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS budget REAL NOT NULL DEFAULT 0`,
    sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS portalAccess TEXT NOT NULL DEFAULT 'opex,oaker'`,
    sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS canManageOakerQuestions BOOLEAN NOT NULL DEFAULT false`,
    sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS isOfficialOakerChecker BOOLEAN NOT NULL DEFAULT false`,
    sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS isActive BOOLEAN NOT NULL DEFAULT true`,
    sql`ALTER TABLE requests ADD COLUMN IF NOT EXISTS submitterName TEXT`,
    sql`ALTER TABLE requests ADD COLUMN IF NOT EXISTS submitterJobRole TEXT`,
    sql`ALTER TABLE requests ADD COLUMN IF NOT EXISTS dateOnReceipt DATE`,
    sql`ALTER TABLE requests ADD COLUMN IF NOT EXISTS reimbursable BOOLEAN DEFAULT true`,
    sql`ALTER TABLE oaker_inspections ADD COLUMN IF NOT EXISTS checkerName TEXT`,
    sql`ALTER TABLE oaker_inspections ADD COLUMN IF NOT EXISTS importKey TEXT`,
    sql`ALTER TABLE oaker_inspections ADD COLUMN IF NOT EXISTS reportPath TEXT`,
    sql`ALTER TABLE oaker_inspections ADD COLUMN IF NOT EXISTS reportText TEXT`,
    sql`ALTER TABLE oaker_inspections ADD COLUMN IF NOT EXISTS editReason TEXT`,
    sql`ALTER TABLE oaker_inspections ADD COLUMN IF NOT EXISTS editedAt TIMESTAMP`,
    sql`ALTER TABLE oaker_inspections ADD COLUMN IF NOT EXISTS isOfficial BOOLEAN NOT NULL DEFAULT false`,
    sql`ALTER TABLE stores ADD COLUMN IF NOT EXISTS isActive BOOLEAN NOT NULL DEFAULT true`,
    sql`ALTER TABLE oaker_questions ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true`,
    sql`ALTER TABLE oaker_questions ADD COLUMN IF NOT EXISTS expressPinned BOOLEAN NOT NULL DEFAULT false`,
    sql`ALTER TABLE oaker_questions ADD COLUMN IF NOT EXISTS sortOrder INTEGER NOT NULL DEFAULT 0`,
    sql`ALTER TABLE oaker_questions ADD COLUMN IF NOT EXISTS createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP`,
    sql`ALTER TABLE oaker_questions ADD COLUMN IF NOT EXISTS updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP`,
    sql`CREATE UNIQUE INDEX IF NOT EXISTS oaker_inspections_importkey_idx ON oaker_inspections (importKey)`,
    sql`INSERT INTO stores (name, budget) VALUES ('Warehouse', 10000) ON CONFLICT (name) DO NOTHING`,
  ]);
  await consolidateFieldLocations(sql);
  await seedOakerQuestions(sql);
}

async function consolidateFieldLocations(sql: ReturnType<typeof getSql>) {
  await sql`INSERT INTO stores (name, budget) VALUES ('Warehouse', 10000) ON CONFLICT (name) DO NOTHING`;
  await sql`
    UPDATE requests r
    SET storeId = (SELECT w.id FROM stores w WHERE LOWER(BTRIM(w.name)) = 'warehouse' LIMIT 1)
    WHERE r.storeId IN (
      SELECT id FROM stores
      WHERE LOWER(BTRIM(name)) IN ('field', 'field based', 'field based team', 'field team')
    )
  `;
  await sql`
    UPDATE oaker_inspections i
    SET storeId = (SELECT w.id FROM stores w WHERE LOWER(BTRIM(w.name)) = 'warehouse' LIMIT 1)
    WHERE i.storeId IN (
      SELECT id FROM stores
      WHERE LOWER(BTRIM(name)) IN ('field', 'field based', 'field based team', 'field team')
    )
  `;
  await sql`
    UPDATE users u
    SET storeId = (SELECT w.id FROM stores w WHERE LOWER(BTRIM(w.name)) = 'warehouse' LIMIT 1)
    WHERE u.storeId IN (
      SELECT id FROM stores
      WHERE LOWER(BTRIM(name)) IN ('field', 'field based', 'field based team', 'field team')
    )
  `;
  await sql`
    UPDATE stores
    SET isActive = false
    WHERE LOWER(BTRIM(name)) IN ('field', 'field based', 'field based team', 'field team')
  `;
}

async function ensureSchemaOnce() {
  if (process.env.SCHEMA_INITIALIZED === 'true') {
    await ensureRequiredMigrationsOnce();
    return;
  }
  if (!schemaReady) {
    schemaReady = ensureSchema().catch((err) => {
      schemaReady = null; // allow retry on next request
      throw err;
    });
  }
  await schemaReady;
}

async function ensureRequiredMigrationsOnce() {
  if (!requiredMigrationsReady) {
    requiredMigrationsReady = (async () => {
      const sql = getSql();
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS portalAccess TEXT NOT NULL DEFAULT 'opex,oaker'`;
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS canManageOakerQuestions BOOLEAN NOT NULL DEFAULT false`;
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS isOfficialOakerChecker BOOLEAN NOT NULL DEFAULT false`;
      await sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS isActive BOOLEAN NOT NULL DEFAULT true`;
      await sql`ALTER TABLE oaker_inspections ADD COLUMN IF NOT EXISTS checkerName TEXT`;
      await sql`ALTER TABLE oaker_inspections ADD COLUMN IF NOT EXISTS importKey TEXT`;
      await sql`ALTER TABLE oaker_inspections ADD COLUMN IF NOT EXISTS reportPath TEXT`;
      await sql`ALTER TABLE oaker_inspections ADD COLUMN IF NOT EXISTS reportText TEXT`;
      await sql`ALTER TABLE oaker_inspections ADD COLUMN IF NOT EXISTS editReason TEXT`;
      await sql`ALTER TABLE oaker_inspections ADD COLUMN IF NOT EXISTS editedAt TIMESTAMP`;
      await sql`ALTER TABLE oaker_inspections ADD COLUMN IF NOT EXISTS isOfficial BOOLEAN NOT NULL DEFAULT false`;
      await sql`ALTER TABLE requests ADD COLUMN IF NOT EXISTS dateOnReceipt DATE`;
      await sql`ALTER TABLE stores ADD COLUMN IF NOT EXISTS isActive BOOLEAN NOT NULL DEFAULT true`;
      await sql`CREATE TABLE IF NOT EXISTS oaker_questions (id INTEGER PRIMARY KEY, section TEXT NOT NULL, standard TEXT NOT NULL, weighting REAL NOT NULL, active BOOLEAN NOT NULL DEFAULT true, expressPinned BOOLEAN NOT NULL DEFAULT false, sortOrder INTEGER NOT NULL DEFAULT 0, createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP)`;
      await sql`ALTER TABLE oaker_questions ADD COLUMN IF NOT EXISTS active BOOLEAN NOT NULL DEFAULT true`;
      await sql`ALTER TABLE oaker_questions ADD COLUMN IF NOT EXISTS expressPinned BOOLEAN NOT NULL DEFAULT false`;
      await sql`ALTER TABLE oaker_questions ADD COLUMN IF NOT EXISTS sortOrder INTEGER NOT NULL DEFAULT 0`;
      await sql`ALTER TABLE oaker_questions ADD COLUMN IF NOT EXISTS createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP`;
      await sql`ALTER TABLE oaker_questions ADD COLUMN IF NOT EXISTS updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP`;
      await consolidateFieldLocations(sql);
      await seedOakerQuestions(sql);
    })().catch((err) => {
      requiredMigrationsReady = null;
      throw err;
    });
  }
  await requiredMigrationsReady;
}

async function seedOakerQuestions(sql: ReturnType<typeof getSql>) {
  for (const question of OAKER_QUESTIONS) {
    await sql`
      INSERT INTO oaker_questions (id, section, standard, weighting, active, expressPinned, sortOrder)
      VALUES (${question.id}, ${question.section}, ${question.standard}, ${question.weighting}, true, false, ${question.id})
      ON CONFLICT (id) DO NOTHING
    `;
  }
}

export async function getUserByEmail(email: string) {
  await ensureSchemaOnce();
  const sql = getSql();

  const result = await sql`
    SELECT id, name, email, password, role, title, storeid as "storeId", portalaccess as "portalAccess", canmanageoakerquestions as "canManageOakerQuestions", isofficialoakerchecker as "isOfficialOakerChecker", isactive as "isActive"
    FROM users
    WHERE email = ${email.toLowerCase()}
  `;
  const user = result[0] as (Omit<User, 'portalAccess'> & { portalAccess?: string | PortalKey[] }) | undefined;
  return user ? { ...user, portalAccess: normalizeUserPortalAccess(user.portalAccess) } : undefined;
}

export async function getUserById(id: number) {
  await ensureSchemaOnce();
  const sql = getSql();
  const result = await sql`
    SELECT id, name, email, password, role, title, storeid as "storeId", portalaccess as "portalAccess", canmanageoakerquestions as "canManageOakerQuestions", isofficialoakerchecker as "isOfficialOakerChecker", isactive as "isActive"
    FROM users
    WHERE id = ${id}
  `;
  const user = result[0] as (Omit<User, 'portalAccess'> & { portalAccess?: string | PortalKey[] }) | undefined;
  return user ? { ...user, portalAccess: normalizeUserPortalAccess(user.portalAccess) } : undefined;
}

export async function updateUserPassword(userId: number, passwordHash: string) {
  await ensureSchemaOnce();
  const sql = getSql();
  await sql`UPDATE users SET password = ${passwordHash} WHERE id = ${userId}`;
}

export async function updateUserProfile(userId: number, data: { name: string; email: string; title?: string | null }) {
  await ensureSchemaOnce();
  const sql = getSql();
  const result = await sql`
    UPDATE users
    SET name = ${data.name}, email = ${data.email.toLowerCase()}, title = ${data.title ?? null}
    WHERE id = ${userId}
    RETURNING id, name, email, password, role, title, storeid as "storeId", portalaccess as "portalAccess", canmanageoakerquestions as "canManageOakerQuestions", isofficialoakerchecker as "isOfficialOakerChecker", isactive as "isActive"
  `;
  const user = result[0] as (Omit<User, 'portalAccess'> & { portalAccess?: string | PortalKey[] }) | undefined;
  return user ? { ...user, portalAccess: normalizeUserPortalAccess(user.portalAccess) } : undefined;
}

function normalizeUserPortalAccess(value: unknown): PortalKey[] {
  return normalizePortalAccess(value ?? DEFAULT_PORTAL_ACCESS);
}

export async function createUser(data: { name: string; email: string; password: string; role: 'employee' | 'field_team' | 'manager' | 'director' | 'super_admin'; title?: string | null; storeId: number | null; portalAccess?: PortalKey[] }) {
  await ensureSchemaOnce();
  const sql = getSql();
  const portalAccess = serializePortalAccess(data.portalAccess ?? DEFAULT_PORTAL_ACCESS);
  const result = await sql`
    INSERT INTO users (name, email, password, role, title, storeId, portalAccess)
    VALUES (${data.name}, ${data.email.toLowerCase()}, ${data.password}, ${data.role}, ${data.title ?? null}, ${data.storeId}, ${portalAccess})
    RETURNING id, name, email, password, role, title, storeid as "storeId", portalaccess as "portalAccess", canmanageoakerquestions as "canManageOakerQuestions", isofficialoakerchecker as "isOfficialOakerChecker", isactive as "isActive"
  `;
  const user = result[0] as Omit<User, 'portalAccess'> & { portalAccess?: string | PortalKey[] };
  return { ...user, portalAccess: normalizeUserPortalAccess(user.portalAccess) };
}

export async function getStores() {
  await ensureSchemaOnce();
  const sql = getSql();

  const result = await sql`
    SELECT
      s.id,
      s.name,
      s.budget,
      u.id as "managerUserId",
      u.name as "managerName",
      u.email as "managerEmail",
      u.title as "managerTitle",
      u.portalaccess as "managerPortalAccess",
      u.canmanageoakerquestions as "managerCanManageOakerQuestions"
    FROM stores s
    LEFT JOIN LATERAL (
      SELECT id, name, email, title, portalaccess, canmanageoakerquestions
      FROM users
      WHERE role = 'manager' AND storeid = s.id AND isactive = true
      ORDER BY id
      LIMIT 1
    ) u ON true
    WHERE s.isactive = true
    ORDER BY s.id
  `;
  return result.map((store: any) => ({
    ...store,
    managerPortalAccess: store.managerUserId
      ? normalizeUserPortalAccess(store.managerPortalAccess)
      : undefined,
    managerCanManageOakerQuestions: store.managerUserId
      ? Boolean(store.managerCanManageOakerQuestions)
      : undefined,
  })) as Store[];
}

export async function getStoreByName(name: string) {
  await ensureSchemaOnce();
  const sql = getSql();
  const result = await sql`SELECT * FROM stores WHERE LOWER(name) = ${name.toLowerCase()} AND isActive = true LIMIT 1`;
  return result[0] as Store | undefined;
}

export async function updateUserStoreAssignment(userId: number, storeId: number | null) {
  await ensureSchemaOnce();
  const sql = getSql();
  await sql`UPDATE users SET storeId = ${storeId} WHERE id = ${userId}`;
}

export async function createNotification(data: {
  userId: number;
  requestId: number;
  type: 'approved' | 'rejected' | 'queried';
  title: string;
  message: string;
}) {
  await ensureSchemaOnce();
  const sql = getSql();
  await sql`
    INSERT INTO notifications (userId, requestId, type, title, message, isRead)
    VALUES (${data.userId}, ${data.requestId}, ${data.type}, ${data.title}, ${data.message}, false)
  `;
}

export async function getNotificationsByUser(userId: number, limit = 25): Promise<NotificationRecord[]> {
  await ensureSchemaOnce();
  const sql = getSql();
  const result = await sql.query(
    `SELECT
      n.id,
      n.userid as "userId",
      n.requestid as "requestId",
      n.type,
      n.title,
      n.message,
      n.isread as "isRead",
      n.createdat as "createdAt"
     FROM notifications n
     WHERE n.userid = $1
     ORDER BY n.createdat DESC
     LIMIT $2`,
    [userId, limit],
  );
  return result as NotificationRecord[];
}

export async function getUnreadNotificationCount(userId: number): Promise<number> {
  await ensureSchemaOnce();
  const sql = getSql();
  const result = await sql.query(
    `SELECT COUNT(*)::int as count
     FROM notifications
     WHERE userid = $1 AND isread = false`,
    [userId],
  );
  return Number(result[0]?.count ?? 0);
}

export async function markAllNotificationsRead(userId: number) {
  await ensureSchemaOnce();
  const sql = getSql();
  await sql`UPDATE notifications SET isRead = true WHERE userId = ${userId} AND isRead = false`;
}

export async function markNotificationRead(userId: number, notificationId: number) {
  await ensureSchemaOnce();
  const sql = getSql();
  await sql`UPDATE notifications SET isRead = true WHERE id = ${notificationId} AND userId = ${userId}`;
}

export async function insertRequest(data: {
  storeId: number;
  userId: number;
  category: string;
  amount: number;
  description: string;
  receipt?: string;
  submitterName?: string;
  submitterJobRole?: string;
  dateOnReceipt?: string;
  reimbursable: boolean;
  autoApprove?: boolean;
}) {
  await ensureSchemaOnce();
  const sql = getSql();
  const actionComment = data.autoApprove
    ? 'Automatically approved: no payroll reimbursement required.'
    : null;
  const status = data.autoApprove ? 'approved' : 'pending';
  const result = await sql`INSERT INTO requests (storeId, userId, category, amount, description, receipt, submitterName, submitterJobRole, dateOnReceipt, reimbursable, status, actionComment) VALUES (${data.storeId}, ${data.userId}, ${data.category}, ${data.amount}, ${data.description}, ${data.receipt || null}, ${data.submitterName || null}, ${data.submitterJobRole || null}, ${data.dateOnReceipt || null}, ${data.reimbursable}, ${status}, ${actionComment}) RETURNING *`;
  return getRequestById(result[0].id);
}

export async function getRequestById(id: number) {
  await ensureSchemaOnce();
  const sql = getSql();
  const result = await sql.query(
    `SELECT ${REQUEST_SELECT}, s.name as "storeName", u.name as "requesterName", u.role as "requesterRole"
     FROM requests r
    JOIN stores s ON r.storeid = s.id
    JOIN users u ON r.userid = u.id
     WHERE r.id = $1`,
    [id],
  );
  return result[0] as RequestRecord | undefined;
}

export async function queryRequests(filters: { storeId?: number; status?: string; userId?: number; role: string; userStoreId?: number | null; requesterRole?: string; targetUserId?: number; category?: string }): Promise<RequestRecord[]> {
  await ensureSchemaOnce();
  const sql = getSql();
  const isManager = filters.role === 'manager';
  const userStoreId = filters.userStoreId ?? null;
  const storeId = filters.storeId ?? null;
  const status = filters.status ?? null;
  const requesterRole = filters.requesterRole ?? null;
  const targetUserId = filters.targetUserId ?? null;
  const category = filters.category ?? null;

  const result = await sql.query(
    `SELECT ${REQUEST_SELECT_LIST}, s.name as "storeName", u.name as "requesterName", u.role as "requesterRole", u.title as "requesterTitle",
            au.name as "actionedByName"
     FROM requests r
     JOIN stores s ON r.storeid = s.id
     JOIN users u ON r.userid = u.id
     LEFT JOIN LATERAL (
       SELECT ap.userid FROM approvals ap WHERE ap.requestid = r.id AND ap.action IN ('approved','rejected') ORDER BY ap.createdat DESC LIMIT 1
     ) latest_ap ON true
     LEFT JOIN users au ON au.id = latest_ap.userid
     WHERE ($1 = false OR r.storeid = $2)
       AND ($3::int IS NULL OR r.storeid = $3)
       AND ($4::text IS NULL OR r.status = $4)
       AND ($5::text IS NULL OR u.role = $5)
       AND ($6::int IS NULL OR r.userid = $6)
       AND ($7::text IS NULL OR LOWER(r.category) = LOWER($7))
     ORDER BY r.createdat DESC`,
    [isManager, userStoreId, storeId, status, requesterRole, targetUserId, category],
  );
  return result as RequestRecord[];
}

export async function queryApprovedRequestsBetween(from: Date, to: Date): Promise<RequestRecord[]> {
  await ensureSchemaOnce();
  const sql = getSql();
  const result = await sql.query(
    `SELECT r.id, r.storeId, s.name AS "storeName", r.userId, u.name AS "requesterName",
      u.role AS "requesterRole", u.title AS "requesterTitle", r.category, r.amount, r.description,
      r.receipt, r.status, r.queryComment, r.actionComment, au.name AS "actionedByName",
      COALESCE(r.submitterName, u.name) AS "submitterName",
      COALESCE(r.submitterJobRole, u.title) AS "submitterJobRole",
      r.dateOnReceipt, COALESCE(r.reimbursable, true) AS reimbursable,
      r.updatedAt, r.createdAt
    FROM requests r
    JOIN stores s ON r.storeId = s.id
    JOIN users u ON r.userId = u.id
    LEFT JOIN LATERAL (
      SELECT ap.userId FROM approvals ap
      WHERE ap.requestId = r.id AND ap.action IN ('approved', 'rejected')
      ORDER BY ap.createdAt DESC LIMIT 1
    ) latest_ap ON true
    LEFT JOIN users au ON au.id = latest_ap.userId
    WHERE r.status = 'approved'
      AND r.createdAt >= $1
      AND r.createdAt < $2
    ORDER BY s.name, u.name, r.createdAt`,
    [from.toISOString(), to.toISOString()],
  );
  return result as RequestRecord[];
}

export async function getStoreBudgets() {
  await ensureSchemaOnce();
  const sql = getSql();
  const result = await sql`SELECT id, name, budget FROM stores ORDER BY id`;
  return result as Store[];
}

export async function updateStoreBudget(storeId: number, budget: number) {
  await ensureSchemaOnce();
  const sql = getSql();
  await sql`UPDATE stores SET budget = ${budget} WHERE id = ${storeId}`;
}

export async function getFieldTeamUsers() {
  await ensureSchemaOnce();
  const sql = getSql();
  const result = await sql`
    SELECT id, name, email, role, title, budget, portalaccess as "portalAccess", canmanageoakerquestions as "canManageOakerQuestions", isofficialoakerchecker as "isOfficialOakerChecker"
    FROM users
    WHERE role IN ('director', 'employee', 'field_team') AND isactive = true
      AND (role <> 'employee' OR regexp_split_to_array(lower(trim(COALESCE(portalaccess, 'opex,oaker'))), '[[:space:]]*,[[:space:]]*')
        && ARRAY['opex','oaker'])
    ORDER BY
      CASE WHEN role = 'director' THEN 0 ELSE 1 END,
      name
  `;
  return result.map((user: any) => ({
    ...user,
    portalAccess: normalizeUserPortalAccess(user.portalAccess),
    canManageOakerQuestions: Boolean(user.canManageOakerQuestions),
    isOfficialOakerChecker: Boolean(user.isOfficialOakerChecker),
  })) as { id: number; name: string; email: string; role: 'director' | 'employee' | 'field_team'; title: string | null; budget: number; portalAccess: PortalKey[]; canManageOakerQuestions: boolean; isOfficialOakerChecker: boolean }[];
}

export async function getDirectorEmails(): Promise<{ name: string; email: string }[]> {
  await ensureSchemaOnce();
  const sql = getSql();
  const result = await sql`SELECT name, email FROM users WHERE role IN ('director', 'super_admin') ORDER BY name`;
  return result as { name: string; email: string }[];
}

export async function getStoreManagerEmails(storeId: number): Promise<{ name: string; email: string }[]> {
  await ensureSchemaOnce();
  const sql = getSql();
  const result = await sql`
    SELECT name, email
    FROM users
    WHERE role = 'manager'
      AND storeid = ${storeId}
    ORDER BY name
  `;
  return result as { name: string; email: string }[];
}

const DEFAULT_OAKER_EMAIL_RECIPIENTS = 'OAKER Inbox <info@oakberry.ie>';

function parseEmailRecipient(rawRecipient: string): { name: string; email: string } | null {
  const trimmed = rawRecipient.trim();
  if (!trimmed) return null;

  const namedMatch = trimmed.match(/^(.*?)\s*<([^<>@\s]+@[^<>@\s]+\.[^<>@\s]+)>$/);
  const email = (namedMatch?.[2] ?? trimmed).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;

  const rawName = namedMatch?.[1]?.trim().replace(/^["']|["']$/g, '');
  return {
    name: rawName || email,
    email,
  };
}

function getConfiguredOakerRecipients(): { name: string; email: string }[] {
  return (process.env.OAKER_EMAIL_RECIPIENTS ?? '')
    .split(',')
    .map(parseEmailRecipient)
    .filter((recipient): recipient is { name: string; email: string } => recipient !== null);
}

export async function getOakerEmailRecipients(storeId?: number): Promise<{ name: string; email: string }[]> {
  const defaultOakerRecipient = parseEmailRecipient(DEFAULT_OAKER_EMAIL_RECIPIENTS);
  const recipients = [
    ...(await getDirectorEmails()),
    ...(storeId ? await getStoreManagerEmails(storeId) : []),
    ...(defaultOakerRecipient ? [defaultOakerRecipient] : []),
    ...getConfiguredOakerRecipients(),
  ];
  const uniqueRecipients = new Map<string, { name: string; email: string }>();

  for (const recipient of recipients) {
    uniqueRecipients.set(recipient.email.toLowerCase(), {
      ...recipient,
      email: recipient.email.toLowerCase(),
    });
  }

  return Array.from(uniqueRecipients.values());
}

export async function getSuperAdminEmails(): Promise<{ name: string; email: string }[]> {
  await ensureSchemaOnce();
  const sql = getSql();
  const result = await sql`SELECT name, email FROM users WHERE role = 'super_admin' ORDER BY name`;
  return result as { name: string; email: string }[];
}

export async function deleteRequest(requestId: number) {
  await ensureSchemaOnce();
  const sql = getSql();
  await sql`DELETE FROM approvals WHERE requestId = ${requestId}`;
  await sql`DELETE FROM notifications WHERE requestId = ${requestId}`;
  await sql`DELETE FROM requests WHERE id = ${requestId}`;
}

export async function updateRequestReceipt(requestId: number, receipt: string | null) {
  await ensureSchemaOnce();
  const sql = getSql();
  await sql`UPDATE requests SET receipt = ${receipt}, updatedAt = CURRENT_TIMESTAMP WHERE id = ${requestId}`;
}

export async function updateRequestAmount(requestId: number, amount: number) {
  await ensureSchemaOnce();
  const sql = getSql();
  await sql`UPDATE requests SET amount = ${amount}, updatedAt = CURRENT_TIMESTAMP WHERE id = ${requestId}`;
}

export async function updateRequestReimbursable(requestId: number, reimbursable: boolean) {
  await ensureSchemaOnce();
  const sql = getSql();
  await sql`UPDATE requests SET reimbursable = ${reimbursable}, updatedAt = CURRENT_TIMESTAMP WHERE id = ${requestId}`;
}

export type AuditEntry = {
  id: number;
  action: string;
  comment: string | null;
  createdAt: string;
  actorId: number;
  actorName: string;
  actorRole: string;
  requestId: number;
  requestCategory: string;
  requestAmount: number;
  storeName: string;
  requesterName: string;
};

export async function getAuditTrail(filters?: { actorId?: number; dateFrom?: string; dateTo?: string; action?: string }): Promise<AuditEntry[]> {
  await ensureSchemaOnce();
  const sql = getSql();
  const parts: string[] = [];
  const values: (string | number)[] = [];

  if (filters?.actorId) {
    values.push(filters.actorId);
    parts.push(`a.userid = $${values.length}`);
  }
  if (filters?.action) {
    values.push(filters.action);
    parts.push(`a.action = $${values.length}`);
  }
  if (filters?.dateFrom) {
    values.push(filters.dateFrom);
    parts.push(`a.createdat >= $${values.length}::timestamptz`);
  }
  if (filters?.dateTo) {
    values.push(filters.dateTo);
    parts.push(`a.createdat <= $${values.length}::timestamptz`);
  }

  const where = parts.length ? `WHERE ${parts.join(' AND ')}` : '';
  const result = await sql.query(
    `SELECT
       a.id,
       a.action,
       a.comment,
       a.createdat AS "createdAt",
       u.id AS "actorId",
       u.name AS "actorName",
       u.role AS "actorRole",
       r.id AS "requestId",
       r.category AS "requestCategory",
       r.amount AS "requestAmount",
       s.name AS "storeName",
       ru.name AS "requesterName"
     FROM approvals a
     JOIN users u ON u.id = a.userid
     JOIN requests r ON r.id = a.requestid
     JOIN stores s ON s.id = r.storeid
     JOIN users ru ON ru.id = r.userid
     ${where}
     ORDER BY a.createdat DESC
     LIMIT 500`,
    values,
  );
  return result as AuditEntry[];
}

export async function updateUserBudget(userId: number, budget: number) {
  await ensureSchemaOnce();
  const sql = getSql();
  await sql`UPDATE users SET budget = ${budget} WHERE id = ${userId}`;
}

export async function updateUserPortalAccess(userId: number, portalAccess: PortalKey[]) {
  await ensureSchemaOnce();
  const sql = getSql();
  await sql`UPDATE users SET portalAccess = ${serializePortalAccess(portalAccess)} WHERE id = ${userId}`;
}

export async function updateUserOakerQuestionAccess(userId: number, canManage: boolean) {
  await ensureSchemaOnce();
  const sql = getSql();
  await sql`UPDATE users SET canManageOakerQuestions = ${canManage} WHERE id = ${userId}`;
}

export async function updateUserOfficialOakerChecker(userId: number, isOfficial: boolean) {
  await ensureSchemaOnce();
  const sql = getSql();
  await sql`UPDATE users SET isOfficialOakerChecker = ${isOfficial} WHERE id = ${userId}`;
}

export async function canUserManageOakerQuestions(userId: number, role?: string | null) {
  if (role === 'super_admin') return true;
  await ensureSchemaOnce();
  const sql = getSql();
  const result = await sql`
    SELECT canmanageoakerquestions as "canManageOakerQuestions"
    FROM users
    WHERE id = ${userId}
    LIMIT 1
  `;
  return Boolean(result[0]?.canManageOakerQuestions);
}

export async function createStore(name: string, budget: number): Promise<Store> {
  await ensureSchemaOnce();
  const sql = getSql();
  const normalizedName = name.trim();
  const locationAliases = ['field', 'field based', 'field based team', 'field team'];
  if (locationAliases.includes(normalizedName.toLowerCase())) {
    throw new Error('Warehouse is the location used for field-based work.');
  }
  const result = await sql`INSERT INTO stores (name, budget) VALUES (${normalizedName}, ${budget}) RETURNING *`;
  return result[0] as Store;
}

export async function deleteStore(storeId: number): Promise<void> {
  await ensureSchemaOnce();
  const sql = getSql();
  await sql`UPDATE stores SET isActive = false WHERE id = ${storeId}`;
  await sql`UPDATE users SET isActive = false WHERE role = 'manager' AND storeId = ${storeId}`;
}

export async function deleteUser(userId: number): Promise<void> {
  await ensureSchemaOnce();
  const sql = getSql();
  await sql`DELETE FROM password_reset_tokens WHERE userId = ${userId}`;
  await sql`UPDATE users SET isActive = false WHERE id = ${userId}`;
}

export async function createPasswordResetToken(userId: number, token: string, expiresAt: Date) {
  await ensureSchemaOnce();
  const sql = getSql();
  // Remove any existing tokens for this user first
  await sql`DELETE FROM password_reset_tokens WHERE userId = ${userId}`;
  await sql`INSERT INTO password_reset_tokens (userId, token, expiresAt) VALUES (${userId}, ${token}, ${expiresAt.toISOString()})`;
}

export async function getPasswordResetToken(token: string) {
  await ensureSchemaOnce();
  const sql = getSql();
  const result = await sql`SELECT id, userid as "userId", token, expiresat as "expiresAt" FROM password_reset_tokens WHERE token = ${token} LIMIT 1`;
  return result[0] as { id: number; userId: number; token: string; expiresAt: Date } | undefined;
}

export async function deletePasswordResetToken(token: string) {
  await ensureSchemaOnce();
  const sql = getSql();
  await sql`DELETE FROM password_reset_tokens WHERE token = ${token}`;
}

export async function getStoreRemainingBudget(storeId: number) {
  await ensureSchemaOnce();
  const sql = getSql();
  const spent = await sql`SELECT COALESCE(SUM(amount), 0) as total FROM requests WHERE storeId = ${storeId} AND status = 'approved' AND DATE_TRUNC('month', createdAt) = DATE_TRUNC('month', CURRENT_DATE)`;
  const store = await sql`SELECT id, name, budget FROM stores WHERE id = ${storeId}`;
  const totalSpent = Number(spent[0]?.total ?? 0);
  const storeBudget = Number(store[0]?.budget ?? 0);
  return Math.max(storeBudget - totalSpent, 0);
}

/**
 * Returns a map of storeId -> remaining budget for all stores in a single query,
 * avoiding N+1 database calls when enriching a list of requests.
 */
export async function getAllStoreRemainingBudgets(stores: Store[]): Promise<Map<number, number>> {
  await ensureSchemaOnce();
  const sql = getSql();
  const spent = await sql`
    SELECT storeid as "storeId", COALESCE(SUM(amount), 0) as total
    FROM requests
    WHERE status = 'approved'
      AND DATE_TRUNC('month', createdat) = DATE_TRUNC('month', CURRENT_DATE)
    GROUP BY storeid
  `;
  const spentMap = new Map<number, number>(spent.map((r: any) => [Number(r.storeId), Number(r.total)]));
  const result = new Map<number, number>();
  for (const store of stores) {
    result.set(store.id, Math.max(store.budget - (spentMap.get(store.id) ?? 0), 0));
  }
  return result;
}

export async function performRequestAction(requestId: number, userId: number, action: 'approved' | 'rejected' | 'queried', comment?: string) {
  await ensureSchemaOnce();
  const sql = getSql();
  const validStatus = action === 'queried' ? 'queried' : action;
  await sql`UPDATE requests SET status = ${validStatus}, actionComment = ${comment || null}, queryComment = ${action === 'queried' ? comment : null}, updatedAt = CURRENT_TIMESTAMP WHERE id = ${requestId}`;
  await sql`INSERT INTO approvals (requestId, userId, action, comment) VALUES (${requestId}, ${userId}, ${action}, ${comment || null})`;
  return getRequestById(requestId);
}

function mapOakerQuestion(row: any): OakerQuestionRecord {
  return {
    id: Number(row.id),
    section: row.section,
    standard: row.standard,
    weighting: Number(row.weighting),
    active: Boolean(row.active),
    expressPinned: Boolean(row.expressPinned ?? row.expresspinned),
    sortOrder: Number(row.sortOrder ?? row.sortorder ?? row.id),
    createdAt: row.createdAt ?? row.createdat,
    updatedAt: row.updatedAt ?? row.updatedat,
  };
}

export async function getOakerQuestionBank(options?: { includeInactive?: boolean }): Promise<OakerQuestionRecord[]> {
  await ensureSchemaOnce();
  const sql = getSql();
  const includeInactive = options?.includeInactive ?? false;
  const result = await sql.query(
    `SELECT id, section, standard, weighting, active, expresspinned as "expressPinned", sortorder as "sortOrder", createdat as "createdAt", updatedat as "updatedAt"
     FROM oaker_questions
     WHERE ($1 = true OR active = true)
     ORDER BY active DESC, sortorder, id`,
    [includeInactive],
  );
  return result.map(mapOakerQuestion);
}

export async function createOakerQuestion(data: { section: OakerQuestion['section']; standard: string; weighting: number; active?: boolean; expressPinned?: boolean }) {
  await ensureSchemaOnce();
  const sql = getSql();
  const maxResult = await sql`SELECT COALESCE(MAX(id), 0)::int as id, COALESCE(MAX(sortorder), 0)::int as "sortOrder" FROM oaker_questions`;
  const id = Number(maxResult[0]?.id ?? 0) + 1;
  const sortOrder = Number(maxResult[0]?.sortOrder ?? 0) + 1;
  const result = await sql`
    INSERT INTO oaker_questions (id, section, standard, weighting, active, expressPinned, sortOrder, updatedAt)
    VALUES (${id}, ${data.section}, ${data.standard.trim()}, ${data.weighting}, ${data.active ?? true}, ${data.expressPinned ?? false}, ${sortOrder}, CURRENT_TIMESTAMP)
    RETURNING id, section, standard, weighting, active, expresspinned as "expressPinned", sortorder as "sortOrder", createdat as "createdAt", updatedat as "updatedAt"
  `;
  return mapOakerQuestion(result[0]);
}

export async function updateOakerQuestion(
  questionId: number,
  data: { section: OakerQuestion['section']; standard: string; weighting: number; active: boolean; expressPinned: boolean },
) {
  await ensureSchemaOnce();
  const sql = getSql();
  const result = await sql`
    UPDATE oaker_questions
    SET section = ${data.section},
        standard = ${data.standard.trim()},
        weighting = ${data.weighting},
        active = ${data.active},
        expressPinned = ${data.expressPinned},
        updatedAt = CURRENT_TIMESTAMP
    WHERE id = ${questionId}
    RETURNING id, section, standard, weighting, active, expresspinned as "expressPinned", sortorder as "sortOrder", createdat as "createdAt", updatedat as "updatedAt"
  `;
  return result[0] ? mapOakerQuestion(result[0]) : undefined;
}

// Photo requests do not need to seed the entire question bank on cold starts.
let photoTableReady: Promise<void> | undefined;

async function ensurePhotoTable() {
  const sql = getSql();
  photoTableReady ??= sql`CREATE TABLE IF NOT EXISTS oaker_photos (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      owner_id INTEGER NOT NULL,
      inspection_id INTEGER REFERENCES oaker_inspections(id) ON DELETE CASCADE,
      jpeg BYTEA NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`.then(async () => {
    await sql`ALTER TABLE oaker_photos ADD COLUMN IF NOT EXISTS action_store INTEGER`;
  }).catch(error => {
    photoTableReady = undefined;
    throw error;
  });
  await photoTableReady;
}

export async function saveOakerPhoto(userId: number, jpeg: Buffer) {
  await ensurePhotoTable();
  const sql = getSql();
  const [row] = await sql`
    INSERT INTO oaker_photos (owner_id, jpeg)
    VALUES (${userId}, decode(${jpeg.toString('base64')}, 'base64')) RETURNING id
  `;
  return row.id as string;
}

export async function discardOakerPhotos(userId: number, ids: string[]) {
  await ensurePhotoTable();
  const sql = getSql();
  await sql`DELETE FROM oaker_photos WHERE owner_id = ${userId} AND inspection_id IS NULL AND action_store IS NULL
    AND id = ANY(${ids}::uuid[])`;
}

export async function getOakerPhoto(id: string, access: { userId: number } | { inspectionId: number }) {
  await ensurePhotoTable();
  const sql = getSql();
  // Submitted evidence follows the same Oaker-wide access as the inspection detail route.
  const [row] = 'userId' in access
    ? await sql`SELECT jpeg FROM oaker_photos WHERE id = ${id} AND (
        (owner_id = ${access.userId} AND action_store IS NULL) OR inspection_id IS NOT NULL OR
        EXISTS (SELECT 1 FROM users u WHERE u.id = ${access.userId} AND u.isactive AND action_store IS NOT NULL
          AND (u.storeid = action_store OR u.role IN ('director','super_admin') OR u.isofficialoakerchecker))
      )`
    : await sql`SELECT jpeg FROM oaker_photos WHERE id = ${id} AND inspection_id = ${access.inspectionId}`;
  return row ? Buffer.from(row.jpeg) : null;
}

let actionsReady: Promise<void> | undefined;

export async function actionDatabase() {
  const sql = getSql();
  actionsReady ??= (async () => {
    await ensureSchemaOnce();
    await ensurePhotoTable();
    await sql`CREATE TABLE IF NOT EXISTS oaker_actions (
      id SERIAL PRIMARY KEY, store INTEGER NOT NULL REFERENCES stores(id), question INTEGER,
      title TEXT NOT NULL, kind TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open',
      owner TEXT NOT NULL DEFAULT '', priority TEXT NOT NULL DEFAULT 'Normal', target DATE,
      created TIMESTAMPTZ NOT NULL DEFAULT now(), resolved TIMESTAMPTZ,
      failures INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL DEFAULT 1, history JSONB NOT NULL
    )`;
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS oaker_outstanding_standard
      ON oaker_actions(store, question) WHERE resolved IS NULL AND question IS NOT NULL`;
    await sql`CREATE TABLE IF NOT EXISTS oaker_action_mail (
      action INTEGER REFERENCES oaker_actions(id) ON DELETE CASCADE,
      stage INTEGER NOT NULL, recipient TEXT NOT NULL, claimed TIMESTAMPTZ NOT NULL DEFAULT now(),
      sent TIMESTAMPTZ, PRIMARY KEY (action, stage, recipient)
    )`;
  })().catch(error => {
    actionsReady = undefined;
    throw error;
  });
  await actionsReady;
  return sql;
}

export async function createOakerInspection(data: {
  storeId: number;
  userId: number;
  checkerName?: string | null;
  mode: OakerMode;
  score: number;
  maxScore: number;
  percentage: number;
  rating: OakerRating;
  notes?: string | null;
  responses: Array<{
    questionId: number;
    section: string;
    standard: string;
    weighting: number;
    answer: OakerAnswer;
    comments?: string | null;
    photos?: string[];
  }>;
}) {
  const sql = await actionDatabase();
  const ids = data.responses.flatMap(response => response.photos ?? []).map(photoId);
  // Lock every draft photo before creating anything. A missing or reused photo
  // leaves the entire check unsubmitted, including its other photos.
  const [result] = await sql`
    WITH evidence AS (
      SELECT id FROM oaker_photos
      WHERE id = ANY(${ids}::uuid[]) AND owner_id = ${data.userId} AND inspection_id IS NULL AND action_store IS NULL
      ORDER BY id FOR UPDATE
    ), inspection AS (
      INSERT INTO oaker_inspections (storeId, userId, checkerName, mode, score, maxScore, percentage, rating, notes, isOfficial)
      SELECT s.id, ${data.userId}, ${data.checkerName?.trim() || null}, ${data.mode},
        ${data.score}, ${data.maxScore}, ${data.percentage}, ${data.rating}, ${data.notes ?? null},
        COALESCE((SELECT isOfficialOakerChecker FROM users WHERE id = ${data.userId}), false)
      FROM stores s
      WHERE s.id = ${data.storeId} AND s.isactive = true
        AND (SELECT count(*) FROM evidence) = ${ids.length}
      RETURNING id
    ), attached AS (
      UPDATE oaker_photos SET inspection_id = inspection.id FROM inspection
      WHERE oaker_photos.id IN (SELECT id FROM evidence)
    ), answers AS (
      INSERT INTO oaker_responses (inspectionId, questionId, section, standard, weighting, answer, comments, photos)
      SELECT inspection.id, r."questionId", r.section, r.standard, r.weighting, r.answer, r.comments, r.photos::text
      FROM inspection CROSS JOIN jsonb_to_recordset(${JSON.stringify(data.responses)}::jsonb)
        AS r("questionId" int, section text, standard text, weighting real, answer text, comments text, photos jsonb)
      RETURNING *
    ), failures AS (
      INSERT INTO oaker_actions AS a (store, question, title, kind, failures, history)
      SELECT ${data.storeId}, questionid, standard, answer, 1,
        jsonb_build_array(jsonb_build_object(
          'at', now(), 'by', COALESCE(${data.checkerName?.trim() || null}::text, (SELECT name FROM users WHERE id = ${data.userId})),
          'label', CASE WHEN answer = 'no' THEN 'No' ELSE 'Capex' END, 'text', COALESCE(comments,''),
          'photos', COALESCE(photos::jsonb,'[]'::jsonb), 'inspection', inspectionid,
          'mode', ${data.mode}::text, 'standard', standard, 'section', section
        ))
      FROM answers WHERE answer IN ('no','capex') ORDER BY questionid
      ON CONFLICT (store, question) WHERE resolved IS NULL AND question IS NOT NULL
      DO UPDATE SET failures = a.failures + 1, revision = a.revision + 1,
        kind = CASE WHEN a.kind = 'capex' THEN a.kind ELSE excluded.kind END,
        status = CASE WHEN a.status = 'review' THEN 'progress' ELSE a.status END,
        history = a.history || excluded.history
    )
    SELECT id FROM inspection
  `;
  return result ? getOakerInspectionById(Number(result.id)) : null;
}

export async function getOakerInspectionById(id: number) {
  await ensureSchemaOnce();
  const sql = getSql();
  const inspections = await sql.query(
    `SELECT
       i.id,
       i.storeid as "storeId",
       s.name as "storeName",
       i.userid as "userId",
       COALESCE(NULLIF(i.checkername, ''), u.name) as "inspectorName",
       i.mode,
       i.score,
       i.maxscore as "maxScore",
       i.percentage,
       i.rating,
       i.notes,
       i.editreason as "editReason",
       i.editedat as "editedAt",
       i.reportpath as "reportPath",
       i.reporttext as "reportText",
       i.isofficial as "isOfficial",
       i.createdat as "createdAt",
       i.submittedat as "submittedAt"
     FROM oaker_inspections i
     JOIN stores s ON s.id = i.storeid
     JOIN users u ON u.id = i.userid
     WHERE i.id = $1`,
    [id],
  );
  const inspection = inspections[0] as OakerInspectionRecord | undefined;
  if (!inspection) return undefined;

  const responses = await sql.query(
    `SELECT
       id,
       inspectionid as "inspectionId",
       questionid as "questionId",
       section,
       standard,
       weighting,
       answer,
       comments,
       photos
     FROM oaker_responses
     WHERE inspectionid = $1
     ORDER BY questionid`,
    [id],
  );

  return {
    ...inspection,
    score: Number(inspection.score),
    maxScore: Number(inspection.maxScore),
    percentage: Number(inspection.percentage),
    responses: responses.map((response: any) => ({
      ...response,
      weighting: Number(response.weighting),
      photos: typeof response.photos === 'string' ? JSON.parse(response.photos || '[]') : [],
    })) as OakerResponseRecord[],
  };
}

export async function updateOakerInspection(data: {
  inspectionId: number;
  notes?: string | null;
  editReason: string;
  responses: Array<{
    id: number;
    answer: OakerAnswer;
    comments?: string | null;
  }>;
}) {
  await ensureSchemaOnce();
  const sql = getSql();
  const existing = await getOakerInspectionById(data.inspectionId);
  if (!existing) return undefined;

  const responseById = new Map(existing.responses.map((response) => [response.id, response]));
  if (data.responses.length !== existing.responses.length) {
    throw new Error('Every response must be included when editing a check.');
  }

  const mergedResponses = data.responses.map((response) => {
    const existingResponse = responseById.get(response.id);
    if (!existingResponse) throw new Error('One or more responses do not belong to this check.');
    if (!OAKER_ANSWERS.includes(response.answer)) throw new Error('One or more responses are invalid.');
    return {
      ...existingResponse,
      answer: response.answer,
      comments: response.comments?.trim() || null,
    };
  });

  const score = mergedResponses.reduce((sum, response) => sum + (response.answer === 'yes' ? response.weighting : 0), 0);
  const maxScore = mergedResponses.reduce((sum, response) => (
    response.answer === 'not_applicable' ? sum : sum + response.weighting
  ), 0);
  const percentage = maxScore > 0 ? Math.round((score / maxScore) * 1000) / 10 : 0;
  const rating = calculateOakerRating(percentage);

  for (const response of mergedResponses) {
    await sql.query(
      `UPDATE oaker_responses
       SET answer = $1, comments = $2
       WHERE id = $3 AND inspectionid = $4`,
      [response.answer, response.comments, response.id, data.inspectionId],
    );
  }

  await sql.query(
    `UPDATE oaker_inspections
     SET score = $1,
         maxscore = $2,
         percentage = $3,
         rating = $4,
         notes = $5,
         editreason = $6,
         editedat = CURRENT_TIMESTAMP
     WHERE id = $7`,
    [
      score,
      maxScore,
      percentage,
      rating,
      data.notes?.trim() || null,
      data.editReason.trim(),
      data.inspectionId,
    ],
  );

  return getOakerInspectionById(data.inspectionId);
}

export async function getOakerInspections(filters: { archivedOnly?: boolean; storeId?: number; role: string; userStoreId?: number | null }, limit = 50): Promise<OakerInspectionRecord[]> {
  await ensureSchemaOnce();
  const sql = getSql();
  const isManager = filters.role === 'manager';
  const storeId = filters.storeId ?? null;
  const userStoreId = filters.userStoreId ?? null;
  const result = await sql.query(
    `SELECT
       i.id,
       i.storeid as "storeId",
       s.name as "storeName",
       i.userid as "userId",
       COALESCE(NULLIF(i.checkername, ''), u.name) as "inspectorName",
       i.mode,
       i.score,
       i.maxscore as "maxScore",
       i.percentage,
       i.rating,
       i.notes,
       i.editreason as "editReason",
       i.editedat as "editedAt",
       i.reportpath as "reportPath",
       i.reporttext as "reportText",
       i.isofficial as "isOfficial",
       i.createdat as "createdAt",
       i.submittedat as "submittedAt"
     FROM oaker_inspections i
     JOIN stores s ON s.id = i.storeid
     JOIN users u ON u.id = i.userid
     WHERE ($1 = false OR i.storeid = $2)
       AND ($3::int IS NULL OR i.storeid = $3)
       AND s.isactive = $5
     ORDER BY i.submittedat DESC
     LIMIT $4`,
    [isManager, userStoreId, storeId, limit, !filters.archivedOnly],
  );

  return result.map((item: any) => ({
    ...item,
    score: Number(item.score),
    maxScore: Number(item.maxScore),
    percentage: Number(item.percentage),
    isOfficial: Boolean(item.isOfficial),
  })) as OakerInspectionRecord[];
}

export async function deleteOakerInspection(inspectionId: number) {
  await ensureSchemaOnce();
  const sql = getSql();
  await sql.query('DELETE FROM oaker_responses WHERE inspectionid = $1', [inspectionId]);
  await sql.query('DELETE FROM oaker_inspections WHERE id = $1', [inspectionId]);
}

export async function getOakerQuestionStats(storeId?: number): Promise<OakerQuestionStats[]> {
  await ensureSchemaOnce();
  const sql = getSql();
  const result = await sql.query(
    `SELECT
       r.questionid as "questionId",
       COUNT(*) FILTER (WHERE r.answer IN ('no', 'capex'))::int as "failureCount",
       COUNT(*) FILTER (WHERE r.answer IN ('no', 'capex') AND i.storeid = $1)::int as "storeFailureCount",
       COUNT(*) FILTER (WHERE r.answer IN ('no', 'capex') AND i.storeid = $1 AND i.submittedat >= NOW() - INTERVAL '60 days')::int as "recentFailureCount"
     FROM oaker_responses r
     JOIN oaker_inspections i ON i.id = r.inspectionid
     JOIN stores s ON s.id = i.storeid AND s.isactive = true
     GROUP BY r.questionid
     ORDER BY "failureCount" DESC`,
    [storeId ?? null],
  );
  return result.map((item: any) => ({
    questionId: Number(item.questionId),
    failureCount: Number(item.failureCount ?? 0),
    storeFailureCount: Number(item.storeFailureCount ?? 0),
    recentFailureCount: Number(item.recentFailureCount ?? 0),
  }));
}

export async function getDashboardData(from: string, to: string) {
  await ensureSchemaOnce();
  const sql = getSql();

  const totalBudget = await sql`SELECT COALESCE(SUM(budget), 0) AS total FROM stores`;
  const totalSpent = await sql`
    SELECT COALESCE(SUM(amount), 0) AS total
    FROM requests
    WHERE status = 'approved'
      AND createdAt >= ${from}::date
      AND createdAt < ${to}::date
  `;
  const byStore = await sql`
    SELECT s.name, s.budget,
      COALESCE(SUM(CASE WHEN r.status = 'approved' THEN r.amount ELSE 0 END), 0) AS total,
      COALESCE(SUM(CASE WHEN r.status IN ('pending', 'queried') THEN r.amount ELSE 0 END), 0) AS pending
    FROM stores s
    LEFT JOIN requests r
      ON r.storeId = s.id
      AND r.createdAt >= ${from}::date
      AND r.createdAt < ${to}::date
    GROUP BY s.id, s.name
    ORDER BY total DESC
  `;
  const byCategory = await sql`
    SELECT category, COALESCE(SUM(amount), 0) as total
    FROM requests
    WHERE status = 'approved'
      AND createdAt >= ${from}::date
      AND createdAt < ${to}::date
    GROUP BY category
    ORDER BY total DESC
  `;
  const topExpenses = await sql.query(
    `SELECT ${REQUEST_SELECT}, s.name as "storeName", u.name as "requesterName"
     FROM requests r
     JOIN stores s ON r.storeid = s.id
     JOIN users u ON r.userid = u.id
     WHERE r.status = 'approved'
       AND r.createdat >= $1::date
       AND r.createdat < $2::date
       AND LOWER(BTRIM(s.name)) <> 'kildare village'
     ORDER BY r.amount DESC
     LIMIT 5`,
    [from, to],
  );

  const budgetTotal = Number(totalBudget[0]?.total ?? 0);
  const spentTotal = Number(totalSpent[0]?.total ?? 0);

  return {
    totalBudget: budgetTotal,
    totalSpent: spentTotal,
    remainingBudget: Math.max(budgetTotal - spentTotal, 0),
    byStore: byStore.map((item) => ({
      name: String(item.name),
      budget: Number(item.budget),
      total: Number(item.total),
      pending: Number(item.pending),
    })),
    byCategory: byCategory.map((item) => ({ category: String(item.category), total: Number(item.total) })),
    topExpenses: topExpenses as RequestRecord[],
  };
}
