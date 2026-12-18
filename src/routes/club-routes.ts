import { Router } from 'express';
import { z } from 'zod';
import type { Database } from 'sqlite';
import type { AppConfig } from '../config.ts';
import { authenticate, authenticatedUser, requireAdmin } from '../middleware/auth.ts';
import { ClubRepository } from '../repositories/club-repository.ts';
import { ClubService } from '../services/club-service.ts';

const tableSchema = z.object({
    table_number: z.string().trim().min(1).max(20).regex(/^[A-Za-z0-9-]+$/),
    zone: z.enum(['MAIN_HALL_PC', 'PLAYSTATION_5', 'POOL_TABLE']),
    spec_summary: z.string().trim().max(255).nullable().default(null),
    hourly_rate: z.number().finite().min(0),
    status: z.enum(['AVAILABLE', 'OCCUPIED', 'MAINTENANCE']).default('AVAILABLE')
}).strict();

const tableStatusSchema = z.object({
    status: z.enum(['AVAILABLE', 'OCCUPIED', 'MAINTENANCE'])
}).strict();

const menuSchema = z.object({
    name: z.string().trim().min(1).max(120),
    category: z.enum(['BURGERS', 'MAINS', 'SNACKS', 'SWEETS', 'DRINKS']),
    description: z.string().trim().max(5000).nullable().default(null),
    price: z.number().finite().min(0).nullable(),
    price_note: z.string().trim().max(100).nullable().default(null),
    is_available: z.boolean().default(true)
}).strict().superRefine((item, context) => {
    if (item.price === null && !item.price_note) {
        context.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['price_note'],
            message: 'A price note is required when price is not set.'
        });
    }
});

const menuUpdateSchema = z.object({
    name: z.string().trim().min(1).max(120).optional(),
    category: z.enum(['BURGERS', 'MAINS', 'SNACKS', 'SWEETS', 'DRINKS']).optional(),
    description: z.string().trim().max(5000).nullable().optional(),
    price: z.number().finite().min(0).nullable().optional(),
    price_note: z.string().trim().max(100).nullable().optional(),
    is_available: z.boolean().optional()
}).strict().refine((item) => Object.keys(item).length > 0, 'At least one menu field must be provided.');

const idSchema = z.coerce.number().int().positive();

export function createClubRouter(db: Database, config: AppConfig): Router {
    const router = Router();
    const repository = new ClubRepository(db);
    const service = new ClubService(db, repository);
    const auth = authenticate(db, config.jwtSecret);

    router.get('/health', async (_req, res) => {
        await db.get('SELECT 1');
        res.json({ status: 'ok' });
    });

    router.get('/tables', async (_req, res) => {
        res.json({ data: await service.listPublicTables() });
    });

    router.get(['/menu', '/menus'], async (_req, res) => {
        res.json({ data: await service.listPublicMenu() });
    });

    const admin = Router();
    admin.use(auth, requireAdmin);

    admin.get('/tables', async (_req, res) => {
        res.json({ data: await service.listAdminTables() });
    });

    admin.post('/tables', async (req, res) => {
        const input = tableSchema.parse(req.body);
        const result = await service.createTable(authenticatedUser(req).id, input);
        res.status(201).json({ data: result });
    });

    admin.delete('/tables/:id', async (req, res) => {
        const id = idSchema.parse(req.params.id);
        await service.deleteTable(authenticatedUser(req).id, id);
        res.status(204).end();
    });

    admin.patch('/tables/:id', async (req, res) => {
        const id = idSchema.parse(req.params.id);
        const input = tableStatusSchema.parse(req.body);
        await service.updateTableStatus(authenticatedUser(req).id, id, input.status);
        res.status(204).end();
    });

    admin.get('/menus', async (_req, res) => {
        res.json({ data: await service.listAdminMenu() });
    });

    admin.post('/menus', async (req, res) => {
        const input = menuSchema.parse(req.body);
        const result = await service.createMenuItem(authenticatedUser(req).id, input);
        res.status(201).json({ data: result });
    });

    admin.delete('/menus/:id', async (req, res) => {
        const id = idSchema.parse(req.params.id);
        await service.deleteMenuItem(authenticatedUser(req).id, id);
        res.status(204).end();
    });

    admin.patch('/menus/:id', async (req, res) => {
        const id = idSchema.parse(req.params.id);
        const input = menuUpdateSchema.parse(req.body);
        await service.updateMenuItem(authenticatedUser(req).id, id, input);
        res.status(204).end();
    });

    admin.get('/audit-logs', async (_req, res) => {
        res.json({ data: await service.listAuditLogs() });
    });

    router.use('/admin', admin);
    return router;
}
