import type { Database } from 'sqlite';
import { AppError } from '../errors.ts';

const initialSchema = `
CREATE TABLE users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    display_name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'CUSTOMER' CHECK (role IN ('ADMIN', 'CUSTOMER')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE tables (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    table_number TEXT NOT NULL UNIQUE,
    zone TEXT NOT NULL,
    spec_summary TEXT,
    hourly_rate NUMERIC NOT NULL DEFAULT 0 CHECK (hourly_rate >= 0),
    status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (status IN ('AVAILABLE', 'OCCUPIED', 'MAINTENANCE')),
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE menu_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT,
    price NUMERIC CHECK (price IS NULL OR price >= 0),
    price_note TEXT,
    is_available INTEGER NOT NULL DEFAULT 1 CHECK (is_available IN (0, 1)),
    is_deleted INTEGER NOT NULL DEFAULT 0 CHECK (is_deleted IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    admin_id INTEGER NOT NULL REFERENCES users(id),
    action TEXT NOT NULL,
    target_table TEXT NOT NULL,
    target_id INTEGER NOT NULL,
    detail TEXT,
    timestamp TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_tables_active_zone ON tables(is_active, zone);
CREATE INDEX idx_menu_items_visible ON menu_items(is_deleted, is_available, category);
CREATE INDEX idx_audit_logs_timestamp ON audit_logs(timestamp DESC);
`;

const dropSchema = `
DROP TABLE IF EXISTS audit_logs;
DROP TABLE IF EXISTS menu_items;
DROP TABLE IF EXISTS tables;
DROP TABLE IF EXISTS users;
`;

export async function migrateUp(db: Database): Promise<void> {
    await db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)');
    const applied = await db.get<{ version: string }>('SELECT version FROM schema_migrations WHERE version = ?', '001_initial');
    if (applied) {
        return;
    }

    await db.exec('BEGIN IMMEDIATE');
    try {
        await db.exec(initialSchema);
        await db.run('INSERT INTO schema_migrations (version) VALUES (?)', '001_initial');
        await db.exec('COMMIT');
    } catch (error) {
        await db.exec('ROLLBACK');
        throw error;
    }
}

export async function migrateDown(db: Database): Promise<void> {
    const trackingTable = await db.get<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'"
    );
    if (!trackingTable) {
        throw new AppError(409, 'NO_MIGRATION', 'There is no migration to roll back.');
    }

    const applied = await db.get<{ version: string }>('SELECT version FROM schema_migrations WHERE version = ?', '001_initial');
    if (!applied) {
        throw new AppError(409, 'NO_MIGRATION', 'There is no migration to roll back.');
    }

    await db.exec('BEGIN IMMEDIATE');
    try {
        await db.exec(dropSchema);
        await db.run('DELETE FROM schema_migrations WHERE version = ?', '001_initial');
        await db.exec('COMMIT');
    } catch (error) {
        await db.exec('ROLLBACK');
        throw error;
    }
}
