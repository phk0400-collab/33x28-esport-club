import assert from 'node:assert/strict';
import test from 'node:test';
import { loadConfig } from '../config.ts';

const baseEnvironment = {
    JWT_SECRET: 'test-secret-with-more-than-thirty-two-characters',
    ADMIN_USERNAME: 'admin',
    ADMIN_PASSWORD: '1234'
};

test('allows the requested admin credentials only in development', () => {
    const config = loadConfig({ ...baseEnvironment, NODE_ENV: 'development' });

    assert.equal(config.adminUsername, 'admin');
    assert.equal(config.adminPassword, '1234');
    assert.throws(
        () => loadConfig({
            ...baseEnvironment,
            NODE_ENV: 'production',
            CORS_ORIGINS: 'https://club.example'
        }),
        /at least 12 characters/
    );
});

test('requires exact HTTPS CORS origins in production', () => {
    const productionEnvironment = {
        ...baseEnvironment,
        NODE_ENV: 'production',
        ADMIN_PASSWORD: 'secure-production-password'
    };

    assert.throws(
        () => loadConfig({ ...productionEnvironment, CORS_ORIGINS: 'http://localhost:5500' }),
        /exact HTTPS origins/
    );
    assert.deepEqual(
        loadConfig({ ...productionEnvironment, CORS_ORIGINS: 'https://club.example' }).corsOrigins,
        ['https://club.example']
    );
});
