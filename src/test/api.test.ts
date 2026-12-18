import assert from 'node:assert/strict';
import { afterEach, before, test } from 'node:test';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import type { Database } from 'sqlite';
import { createApp } from '../app.ts';
import { openDatabase } from '../db/connection.ts';
import { migrateDown, migrateUp } from '../db/migrations.ts';
import { seedDatabase } from '../db/seed.ts';
import type { AppConfig } from '../config.ts';

const jwtSecret = 'test-secret-with-more-than-thirty-two-characters';
let passwordHash: string;
let db: Database;
let app: ReturnType<typeof createApp>;
let adminToken: string;
let customerToken: string;

const config: AppConfig = {
    nodeEnv: 'test',
    port: 3000,
    databaseFile: ':memory:',
    corsOrigins: ['http://localhost:5500'],
    jwtSecret,
    adminUsername: 'test_admin',
    adminPassword: 'not-used-in-this-fixture',
    adminDisplayName: 'Test Admin'
};

before(async () => {
    passwordHash = await bcrypt.hash('test-password-123', 4);
});

afterEach(async () => {
    if (db) {
        await db.close();
    }
});

async function setup(): Promise<void> {
    db = await openDatabase(':memory:');
    await migrateUp(db);
    await db.run(
        `INSERT INTO users (id, username, password_hash, display_name, role)
         VALUES (1, 'test_admin', ?, 'Test Admin', 'ADMIN')`,
        passwordHash
    );
    await db.run(
        `INSERT INTO users (id, username, password_hash, display_name, role)
         VALUES (2, 'test_customer', ?, 'Test Customer', 'CUSTOMER')`,
        passwordHash
    );
    app = createApp(db, config);
    adminToken = jwt.sign({}, jwtSecret, { subject: '1', algorithm: 'HS256', expiresIn: '1h' });
    customerToken = jwt.sign({}, jwtSecret, { subject: '2', algorithm: 'HS256', expiresIn: '1h' });
}

test('rejects admin routes without an authenticated admin', async () => {
    await setup();
    const response = await request(app)
        .post('/api/admin/tables')
        .send({ table_number: 'PC-21', zone: 'MAIN_HALL_PC', hourly_rate: 50 });

    assert.equal(response.status, 401);
});

test('login returns a bearer token without exposing the password hash', async () => {
    await setup();
    const response = await request(app)
        .post('/api/auth/login')
        .send({ username: 'test_admin', password: 'test-password-123' });

    assert.equal(response.status, 200);
    assert.equal(response.body.token_type, 'Bearer');
    assert.equal(typeof response.body.access_token, 'string');
    assert.equal(response.body.user.role, 'ADMIN');
    assert.equal('password_hash' in response.body.user, false);
});

test('prevents deleting an occupied table without changing it', async () => {
    await setup();
    await db.run(
        `INSERT INTO tables (id, table_number, zone, hourly_rate, status)
         VALUES (1, 'PC-02', 'MAIN_HALL_PC', 50, 'OCCUPIED')`
    );

    const response = await request(app)
        .delete('/api/admin/tables/1')
        .set('Authorization', `Bearer ${adminToken}`);
    const table = await db.get<{ is_active: number }>('SELECT is_active FROM tables WHERE id = 1');
    const logs = await db.get<{ count: number }>('SELECT COUNT(*) AS count FROM audit_logs');

    assert.equal(response.status, 409);
    assert.equal(table?.is_active, 1);
    assert.equal(logs?.count, 0);
});

test('soft-deletes an available table and writes its audit record atomically', async () => {
    await setup();
    await db.run(
        `INSERT INTO tables (id, table_number, zone, hourly_rate, status)
         VALUES (1, 'PC-01', 'MAIN_HALL_PC', 50, 'AVAILABLE')`
    );

    const response = await request(app)
        .delete('/api/admin/tables/1')
        .set('Authorization', `Bearer ${adminToken}`);
    const table = await db.get<{ is_active: number }>('SELECT is_active FROM tables WHERE id = 1');
    const log = await db.get<{ action: string; target_id: number }>('SELECT action, target_id FROM audit_logs');

    assert.equal(response.status, 204);
    assert.equal(table?.is_active, 0);
    assert.deepEqual(log, { action: 'DELETE_TABLE', target_id: 1 });
});

test('denies customer-role tokens access to admin endpoints', async () => {
    await setup();
    const response = await request(app)
        .get('/api/admin/tables')
        .set('Authorization', `Bearer ${customerToken}`);

    assert.equal(response.status, 403);
});

test('allows the configured development origin and answers preflight requests', async () => {
    await setup();
    const response = await request(app)
        .options('/api/admin/tables/1')
        .set('Origin', 'http://localhost:5500')
        .set('Access-Control-Request-Method', 'PATCH')
        .set('Access-Control-Request-Headers', 'authorization,content-type');

    assert.equal(response.status, 204);
    assert.equal(response.headers['access-control-allow-origin'], 'http://localhost:5500');
    assert.ok(response.headers['access-control-allow-methods']?.includes('PATCH'));
});

test('creates a station and rejects duplicate table numbers', async () => {
    await setup();
    const body = {
        table_number: 'PC-21',
        zone: 'MAIN_HALL_PC',
        spec_summary: 'Ryzen 5 | RTX 5060',
        hourly_rate: 50
    };
    const created = await request(app)
        .post('/api/admin/tables')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(body);
    const duplicate = await request(app)
        .post('/api/admin/tables')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(body);
    const log = await db.get<{ action: string; target_id: number }>('SELECT action, target_id FROM audit_logs');

    assert.equal(created.status, 201);
    assert.equal(duplicate.status, 409);
    assert.deepEqual(log, { action: 'CREATE_TABLE', target_id: created.body.data.id });
});

test('updates table status and writes an audit record', async () => {
    await setup();
    await db.run(
        `INSERT INTO tables (id, table_number, zone, hourly_rate, status)
         VALUES (1, 'PC-01', 'MAIN_HALL_PC', 50, 'AVAILABLE')`
    );

    const response = await request(app)
        .patch('/api/admin/tables/1')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'MAINTENANCE' });
    const table = await db.get<{ status: string }>('SELECT status FROM tables WHERE id = 1');
    const log = await db.get<{ action: string }>('SELECT action FROM audit_logs');

    assert.equal(response.status, 204);
    assert.equal(table?.status, 'MAINTENANCE');
    assert.equal(log?.action, 'UPDATE_TABLE');
});

test('updates menu availability and keeps out-of-stock items in the public menu', async () => {
    await setup();
    await db.run(
        `INSERT INTO menu_items (id, name, category, price, is_available)
         VALUES (1, 'Test drink', 'DRINKS', 60, 1)`
    );

    const response = await request(app)
        .patch('/api/admin/menus/1')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ is_available: false });
    const menu = await request(app).get('/api/menus');

    assert.equal(response.status, 204);
    assert.equal(menu.body.data[0].is_available, false);
    assert.equal(menu.body.data[0].is_deleted, false);
});

test('creates a menu item with a request-price note', async () => {
    await setup();
    const response = await request(app)
        .post('/api/admin/menus')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
            name: 'Seasonal shake',
            category: 'DRINKS',
            price: null,
            price_note: 'Ask at the bar'
        });
    const visibleMenu = await request(app).get('/api/menu');

    assert.equal(response.status, 201);
    assert.equal(
        visibleMenu.body.data.some((item: { name: string }) => item.name === 'Seasonal shake'),
        true
    );
});

test('validates menu price notes before creating a menu item', async () => {
    await setup();
    const response = await request(app)
        .post('/api/admin/menus')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
            name: 'Seasonal shake',
            category: 'DRINKS',
            price: null,
            price_note: null
        });

    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, 'VALIDATION_ERROR');
});

test('seeds the supplied tables, menu, and audit records idempotently', async () => {
    await setup();
    await seedDatabase(db, config);
    await seedDatabase(db, config);

    const counts = await db.get<{ tables: number; menu: number; audit: number }>(
        `SELECT
            (SELECT COUNT(*) FROM tables) AS tables,
            (SELECT COUNT(*) FROM menu_items) AS menu,
            (SELECT COUNT(*) FROM audit_logs) AS audit`
    );
    const publicTables = await request(app).get('/api/tables');
    const publicMenu = await request(app).get('/api/menu');

    assert.deepEqual(counts, { tables: 16, menu: 22, audit: 3 });
    assert.equal(typeof publicTables.body.data[0].is_active, 'boolean');
    assert.equal(typeof publicMenu.body.data[0].is_available, 'boolean');
});

test('supports rolling back and reapplying the schema migration', async () => {
    await setup();
    await migrateDown(db);
    await migrateUp(db);

    const usersTable = await db.get<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'users'"
    );
    assert.equal(usersTable?.name, 'users');
});
