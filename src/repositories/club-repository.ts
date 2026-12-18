import type { Database } from 'sqlite';

export type UserRecord = {
    id: number;
    username: string;
    password_hash: string;
    display_name: string;
    role: 'ADMIN' | 'CUSTOMER';
};

export type TableRecord = {
    id: number;
    table_number: string;
    zone: string;
    spec_summary: string | null;
    hourly_rate: number;
    status: 'AVAILABLE' | 'OCCUPIED' | 'MAINTENANCE';
    is_active: boolean;
};

export type MenuRecord = {
    id: number;
    name: string;
    category: string;
    description: string | null;
    price: number | null;
    price_note: string | null;
    is_available: boolean;
    is_deleted: boolean;
};

type TableRow = Omit<TableRecord, 'is_active'> & { is_active: number };
type MenuRow = Omit<MenuRecord, 'is_available' | 'is_deleted'> & {
    is_available: number;
    is_deleted: number;
};

export type AuditLogRecord = {
    id: number;
    admin_id: number;
    admin_name: string;
    action: string;
    target_table: string;
    target_id: number;
    detail: string | null;
    timestamp: string;
};

export class ClubRepository {
    private readonly db: Database;

    constructor(db: Database) {
        this.db = db;
    }

    findUserByUsername(username: string): Promise<UserRecord | undefined> {
        return this.db.get<UserRecord>('SELECT * FROM users WHERE username = ?', username);
    }

    findUserById(id: number): Promise<UserRecord | undefined> {
        return this.db.get<UserRecord>('SELECT * FROM users WHERE id = ?', id);
    }

    async listTables(includeInactive = false): Promise<TableRecord[]> {
        const rows = await this.db.all<TableRow[]>(
            `SELECT id, table_number, zone, spec_summary, hourly_rate, status, is_active
             FROM tables ${includeInactive ? '' : 'WHERE is_active = 1'} ORDER BY id`
        );
        return rows.map((row) => ({ ...row, is_active: row.is_active === 1 }));
    }

    async getTable(id: number): Promise<TableRecord | undefined> {
        const row = await this.db.get<TableRow>('SELECT * FROM tables WHERE id = ?', id);
        return row ? { ...row, is_active: row.is_active === 1 } : undefined;
    }

    async listMenu(includeDeleted = false): Promise<MenuRecord[]> {
        const rows = await this.db.all<MenuRow[]>(
            `SELECT id, name, category, description, price, price_note, is_available, is_deleted
             FROM menu_items ${includeDeleted ? '' : 'WHERE is_deleted = 0'} ORDER BY category, id`
        );
        return rows.map((row) => ({
            ...row,
            is_available: row.is_available === 1,
            is_deleted: row.is_deleted === 1
        }));
    }

    async getMenuItem(id: number): Promise<MenuRecord | undefined> {
        const row = await this.db.get<MenuRow>('SELECT * FROM menu_items WHERE id = ?', id);
        return row
            ? {
                ...row,
                is_available: row.is_available === 1,
                is_deleted: row.is_deleted === 1
            }
            : undefined;
    }

    async createTable(input: {
        table_number: string;
        zone: string;
        spec_summary: string | null;
        hourly_rate: number;
        status: TableRecord['status'];
    }): Promise<{ lastID: number }> {
        const result = await this.db.run(
            `INSERT INTO tables (table_number, zone, spec_summary, hourly_rate, status)
             VALUES (?, ?, ?, ?, ?)`,
            input.table_number,
            input.zone,
            input.spec_summary,
            input.hourly_rate,
            input.status
        );
        if (result.lastID === undefined) {
            throw new Error('SQLite did not return the inserted table id.');
        }
        return { lastID: result.lastID };
    }

    markTableInactive(id: number): Promise<void> {
        return this.db.run(
            'UPDATE tables SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
            id
        ).then(() => undefined);
    }

    async updateTableStatus(id: number, status: TableRecord['status']): Promise<void> {
        await this.db.run(
            'UPDATE tables SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
            status,
            id
        );
    }

    async createMenuItem(input: {
        name: string;
        category: string;
        description: string | null;
        price: number | null;
        price_note: string | null;
        is_available: boolean;
    }): Promise<{ lastID: number }> {
        const result = await this.db.run(
            `INSERT INTO menu_items (name, category, description, price, price_note, is_available)
             VALUES (?, ?, ?, ?, ?, ?)`,
            input.name,
            input.category,
            input.description,
            input.price,
            input.price_note,
            Number(input.is_available)
        );
        if (result.lastID === undefined) {
            throw new Error('SQLite did not return the inserted menu item id.');
        }
        return { lastID: result.lastID };
    }

    async updateMenuItem(input: {
        id: number;
        name: string;
        category: string;
        description: string | null;
        price: number | null;
        price_note: string | null;
        is_available: boolean;
    }): Promise<void> {
        await this.db.run(
            `UPDATE menu_items
             SET name = ?, category = ?, description = ?, price = ?, price_note = ?,
                 is_available = ?, updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`,
            input.name,
            input.category,
            input.description,
            input.price,
            input.price_note,
            Number(input.is_available),
            input.id
        );
    }

    markMenuItemDeleted(id: number): Promise<void> {
        return this.db.run(
            `UPDATE menu_items
             SET is_deleted = 1, is_available = 0, updated_at = CURRENT_TIMESTAMP
             WHERE id = ?`,
            id
        ).then(() => undefined);
    }

    async addAuditLog(adminId: number, action: string, targetTable: string, targetId: number, detail: string): Promise<void> {
        await this.db.run(
            `INSERT INTO audit_logs (admin_id, action, target_table, target_id, detail)
             VALUES (?, ?, ?, ?, ?)`,
            adminId,
            action,
            targetTable,
            targetId,
            detail
        );
    }

    listAuditLogs(): Promise<AuditLogRecord[]> {
        return this.db.all<AuditLogRecord[]>(
            `SELECT a.id, a.admin_id, u.display_name AS admin_name, a.action,
                    a.target_table, a.target_id, a.detail, a.timestamp
             FROM audit_logs a JOIN users u ON u.id = a.admin_id
             ORDER BY a.id DESC LIMIT 100`
        );
    }
}
