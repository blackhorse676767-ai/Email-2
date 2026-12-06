import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOAD_DIR = path.resolve(DATA_DIR, 'uploads');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const DB_PATH = path.resolve(DATA_DIR, 'smartmail.db');
export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_settings (
    owner_uid TEXT PRIMARY KEY,
    owner_email TEXT NOT NULL,
    default_sender_name TEXT NOT NULL DEFAULT '',
    default_signature TEXT NOT NULL DEFAULT '',
    tracking_opens_enabled INTEGER NOT NULL DEFAULT 1,
    tracking_clicks_enabled INTEGER NOT NULL DEFAULT 1,
    include_unsubscribe_link INTEGER NOT NULL DEFAULT 1,
    timezone TEXT NOT NULL DEFAULT 'UTC',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS campaigns (
    id TEXT PRIMARY KEY,
    owner_uid TEXT NOT NULL,
    owner_email TEXT NOT NULL,
    name TEXT NOT NULL,
    sender_name TEXT NOT NULL DEFAULT '',
    reply_to_email TEXT NOT NULL DEFAULT '',
    subject TEXT NOT NULL,
    body_html TEXT NOT NULL,
    signature_html TEXT NOT NULL DEFAULT '',
    track_opens INTEGER NOT NULL DEFAULT 1,
    track_clicks INTEGER NOT NULL DEFAULT 1,
    include_unsubscribe INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'draft',
    scheduled_at TEXT,
    timezone TEXT NOT NULL DEFAULT 'UTC',
    followup_enabled INTEGER NOT NULL DEFAULT 0,
    followup_delay_days INTEGER NOT NULL DEFAULT 3,
    followup_subject TEXT NOT NULL DEFAULT '',
    followup_body_html TEXT NOT NULL DEFAULT '',
    followup_status TEXT NOT NULL DEFAULT 'none',
    followup_scheduled_at TEXT,
    total_recipients INTEGER NOT NULL DEFAULT 0,
    sent_count INTEGER NOT NULL DEFAULT 0,
    failed_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    sent_at TEXT
  );

  CREATE TABLE IF NOT EXISTS recipients (
    id TEXT PRIMARY KEY,
    campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    tracking_id TEXT UNIQUE NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    gmail_message_id TEXT,
    gmail_thread_id TEXT,
    error_message TEXT,
    sent_at TEXT,
    open_count INTEGER NOT NULL DEFAULT 0,
    first_opened_at TEXT,
    last_opened_at TEXT,
    click_count INTEGER NOT NULL DEFAULT 0,
    last_clicked_at TEXT,
    followup_sent INTEGER NOT NULL DEFAULT 0,
    followup_sent_at TEXT,
    followup_error TEXT
  );

  CREATE TABLE IF NOT EXISTS attachments (
    id TEXT PRIMARY KEY,
    campaign_id TEXT REFERENCES campaigns(id) ON DELETE CASCADE,
    owner_uid TEXT NOT NULL,
    original_name TEXT NOT NULL,
    stored_name TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tracking_events (
    id TEXT PRIMARY KEY,
    campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
    recipient_id TEXT NOT NULL REFERENCES recipients(id) ON DELETE CASCADE,
    tracking_id TEXT NOT NULL,
    event_type TEXT NOT NULL,
    target_url TEXT,
    user_agent TEXT,
    ip_hash TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS unsubscribes (
    id TEXT PRIMARY KEY,
    owner_uid TEXT NOT NULL,
    email TEXT NOT NULL,
    campaign_id TEXT,
    reason TEXT,
    created_at TEXT NOT NULL,
    UNIQUE(owner_uid, email)
  );

  CREATE INDEX IF NOT EXISTS idx_campaigns_owner ON campaigns(owner_uid, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_recipients_campaign ON recipients(campaign_id);
  CREATE INDEX IF NOT EXISTS idx_recipients_tracking ON recipients(tracking_id);
  CREATE INDEX IF NOT EXISTS idx_events_campaign ON tracking_events(campaign_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_unsubscribes_owner_email ON unsubscribes(owner_uid, email);
`);

const userSettingsCols = db.prepare(`PRAGMA table_info(user_settings)`).all() as Array<{ name: string }>;
if (!userSettingsCols.some((c) => c.name === 'tracking_base_url')) {
  db.exec(`ALTER TABLE user_settings ADD COLUMN tracking_base_url TEXT NOT NULL DEFAULT ''`);
}

function getOrCreateSigningSecret(): string {
  if (process.env.TRACKING_SIGNING_SECRET && process.env.TRACKING_SIGNING_SECRET.length >= 16) {
    return process.env.TRACKING_SIGNING_SECRET;
  }
  const existing = db.prepare('SELECT value FROM app_meta WHERE key = ?').get('tracking_hmac_secret') as
    | { value: string }
    | undefined;
  if (existing?.value) {
    return existing.value;
  }
  const secret = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?)').run('tracking_hmac_secret', secret);
  return secret;
}

export const TRACKING_HMAC_SECRET = getOrCreateSigningSecret();

export function signTrackingRedirect(trackingId: string, targetUrl: string): string {
  return crypto
    .createHmac('sha256', TRACKING_HMAC_SECRET)
    .update(`${trackingId}|${targetUrl}`)
    .digest('hex')
    .slice(0, 32);
}

export function verifyTrackingRedirect(trackingId: string, targetUrl: string, signature: string): boolean {
  if (!signature || typeof signature !== 'string') return false;
  const expected = signTrackingRedirect(trackingId, targetUrl);
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function hashIp(ip: string | undefined): string {
  if (!ip) return '';
  return crypto.createHmac('sha256', TRACKING_HMAC_SECRET).update(ip).digest('hex').slice(0, 16);
}
