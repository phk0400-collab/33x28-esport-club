import 'dotenv/config';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { openDatabase } from './db/connection.ts';
import { migrateUp } from './db/migrations.ts';
import { seedDatabase } from './db/seed.ts';

const config = loadConfig();
const db = await openDatabase(config.databaseFile);

try {
    await migrateUp(db);
    await seedDatabase(db, config);

    const app = createApp(db, config);
    const server = config.nodeEnv === 'development'
        ? app.listen(config.port, '127.0.0.1', () => {
            console.log(`33X28 API listening on http://127.0.0.1:${config.port}`);
        })
        : app.listen(config.port, () => {
            console.log(`33X28 API listening on port ${config.port}`);
        });

    const shutdown = () => {
        server.close((error) => {
            if (error) {
                console.error('HTTP server shutdown failed.', error);
                process.exitCode = 1;
            }
            void db.close();
        });
    };

    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
} catch (error) {
    console.error('API startup failed.', error);
    await db.close();
    process.exitCode = 1;
}
