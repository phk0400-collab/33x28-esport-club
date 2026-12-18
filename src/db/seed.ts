import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import type { Database } from 'sqlite';
import type { AppConfig } from '../config.ts';

const seedSchema = z.object({
    mock_data: z.object({
        tables: z.array(z.object({
            id: z.number().int(),
            table_number: z.string(),
            zone: z.string(),
            spec_summary: z.string().nullable(),
            hourly_rate: z.number(),
            status: z.enum(['AVAILABLE', 'OCCUPIED', 'MAINTENANCE']),
            is_active: z.boolean()
        })),
        menu_items: z.array(z.object({
            id: z.number().int(),
            name: z.string(),
            category: z.string(),
            description: z.string().nullable(),
            price: z.number().nullable(),
            price_note: z.string().nullable(),
            is_available: z.boolean(),
            is_deleted: z.boolean()
        })),
        audit_logs: z.array(z.object({
            id: z.number().int(),
            admin_id: z.number().int(),
            action: z.string(),
            target_table: z.string(),
            target_id: z.number().int(),
            detail: z.string().nullable()
        }))
    })
});

export async function seedDatabase(db: Database, config: AppConfig): Promise<void> {
    const seedFile = fileURLToPath(new URL('../../data/mock-data.json', import.meta.url));
    const source = JSON.parse(await readFile(seedFile, 'utf8')) as unknown;
    const seed = seedSchema.parse(source).mock_data;
    await db.exec('BEGIN IMMEDIATE');
    try {
        let admin = await db.get<{ id: number; role: 'ADMIN' | 'CUSTOMER' }>(
            'SELECT id, role FROM users WHERE username = ?',
            config.adminUsername
        );
        if (!admin) {
            const passwordHash = await bcrypt.hash(config.adminPassword, 12);
            await db.run(
                `INSERT INTO users (username, password_hash, display_name, role)
                 VALUES (?, ?, ?, 'ADMIN')`,
                config.adminUsername,
                passwordHash,
                config.adminDisplayName
            );
            admin = await db.get<{ id: number; role: 'ADMIN' | 'CUSTOMER' }>(
                'SELECT id, role FROM users WHERE username = ?',
                config.adminUsername
            );
        }
        if (!admin || admin.role !== 'ADMIN') {
            throw new Error('The configured bootstrap account exists but is not an administrator.');
        }

        for (const table of seed.tables) {
            await db.run(
                `INSERT OR IGNORE INTO tables
                 (id, table_number, zone, spec_summary, hourly_rate, status, is_active)
                 VALUES (?, ?, ?, ?, ?, ?, ?)`,
                table.id,
                table.table_number,
                table.zone,
                table.spec_summary,
                table.hourly_rate,
                table.status,
                Number(table.is_active)
            );
        }

        for (const item of seed.menu_items) {
            await db.run(
                `INSERT OR IGNORE INTO menu_items
                 (id, name, category, description, price, price_note, is_available, is_deleted)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
                item.id,
                item.name,
                item.category,
                item.description,
                item.price,
                item.price_note,
                Number(item.is_available),
                Number(item.is_deleted)
            );
        }

        for (const log of seed.audit_logs) {
            await db.run(
                `INSERT OR IGNORE INTO audit_logs
                 (id, admin_id, action, target_table, target_id, detail)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                log.id,
                admin.id,
                log.action,
                log.target_table,
                log.target_id,
                log.detail
            );
        }

        await db.exec('COMMIT');
    } catch (error) {
        await db.exec('ROLLBACK');
        throw error;
    }
}
