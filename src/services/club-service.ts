import type { Database } from 'sqlite';
import { AppError } from '../errors.ts';
import { ClubRepository, type TableRecord } from '../repositories/club-repository.ts';

async function transaction<T>(db: Database, operation: () => Promise<T>): Promise<T> {
    await db.exec('BEGIN IMMEDIATE');
    try {
        const result = await operation();
        await db.exec('COMMIT');
        return result;
    } catch (error) {
        await db.exec('ROLLBACK');
        throw error;
    }
}

function isUniqueTableNumberError(error: unknown): boolean {
    return error instanceof Error && error.message.includes('UNIQUE constraint failed: tables.table_number');
}

export class ClubService {
    private readonly db: Database;
    private readonly repository: ClubRepository;

    constructor(
        db: Database,
        repository: ClubRepository
    ) {
        this.db = db;
        this.repository = repository;
    }

    listPublicTables() {
        return this.repository.listTables();
    }

    listPublicMenu() {
        return this.repository.listMenu();
    }

    listAdminTables() {
        return this.repository.listTables(true);
    }

    listAdminMenu() {
        return this.repository.listMenu(true);
    }

    listAuditLogs() {
        return this.repository.listAuditLogs();
    }

    async createTable(adminId: number, input: {
        table_number: string;
        zone: string;
        spec_summary: string | null;
        hourly_rate: number;
        status: TableRecord['status'];
    }) {
        try {
            return await transaction(this.db, async () => {
                const result = await this.repository.createTable(input);
                await this.repository.addAuditLog(
                    adminId,
                    'CREATE_TABLE',
                    'tables',
                    result.lastID,
                    `Created table ${input.table_number} (${input.zone}).`
                );
                return { id: result.lastID };
            });
        } catch (error) {
            if (isUniqueTableNumberError(error)) {
                throw new AppError(409, 'TABLE_EXISTS', 'A table with that number already exists.');
            }
            throw error;
        }
    }

    async deleteTable(adminId: number, id: number): Promise<void> {
        await transaction(this.db, async () => {
            const table = await this.repository.getTable(id);
            if (!table || !table.is_active) {
                throw new AppError(404, 'TABLE_NOT_FOUND', 'Table was not found.');
            }
            if (table.status === 'OCCUPIED') {
                throw new AppError(409, 'TABLE_OCCUPIED', 'An occupied table cannot be deactivated.');
            }

            await this.repository.markTableInactive(id);
            await this.repository.addAuditLog(
                adminId,
                'DELETE_TABLE',
                'tables',
                id,
                `Deactivated table ${table.table_number}.`
            );
        });
    }

    async updateTableStatus(adminId: number, id: number, status: TableRecord['status']): Promise<void> {
        await transaction(this.db, async () => {
            const table = await this.repository.getTable(id);
            if (!table || !table.is_active) {
                throw new AppError(404, 'TABLE_NOT_FOUND', 'Table was not found.');
            }
            if (table.status === status) {
                return;
            }

            await this.repository.updateTableStatus(id, status);
            await this.repository.addAuditLog(
                adminId,
                'UPDATE_TABLE',
                'tables',
                id,
                `Changed table ${table.table_number} status to ${status}.`
            );
        });
    }

    async createMenuItem(adminId: number, input: {
        name: string;
        category: string;
        description: string | null;
        price: number | null;
        price_note: string | null;
        is_available: boolean;
    }) {
        return transaction(this.db, async () => {
            const result = await this.repository.createMenuItem(input);
            await this.repository.addAuditLog(
                adminId,
                'CREATE_MENU',
                'menu_items',
                result.lastID,
                `Created menu item ${input.name}.`
            );
            return { id: result.lastID };
        });
    }

    async updateMenuItem(adminId: number, id: number, changes: {
        name?: string;
        category?: string;
        description?: string | null;
        price?: number | null;
        price_note?: string | null;
        is_available?: boolean;
    }): Promise<void> {
        await transaction(this.db, async () => {
            const item = await this.repository.getMenuItem(id);
            if (!item || item.is_deleted) {
                throw new AppError(404, 'MENU_ITEM_NOT_FOUND', 'Menu item was not found.');
            }

            const updated = { ...item, ...changes };
            if (updated.price === null && !updated.price_note) {
                throw new AppError(400, 'PRICE_NOTE_REQUIRED', 'A price note is required when price is not set.');
            }

            await this.repository.updateMenuItem({
                id,
                name: updated.name,
                category: updated.category,
                description: updated.description,
                price: updated.price,
                price_note: updated.price_note,
                is_available: updated.is_available
            });
            await this.repository.addAuditLog(
                adminId,
                'UPDATE_MENU',
                'menu_items',
                id,
                `Updated menu item ${updated.name}.`
            );
        });
    }

    async deleteMenuItem(adminId: number, id: number): Promise<void> {
        await transaction(this.db, async () => {
            const item = await this.repository.getMenuItem(id);
            if (!item || item.is_deleted) {
                throw new AppError(404, 'MENU_ITEM_NOT_FOUND', 'Menu item was not found.');
            }

            await this.repository.markMenuItemDeleted(id);
            await this.repository.addAuditLog(
                adminId,
                'DELETE_MENU',
                'menu_items',
                id,
                `Deleted menu item ${item.name}.`
            );
        });
    }
}
