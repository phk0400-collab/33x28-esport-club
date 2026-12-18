import 'dotenv/config';
import { loadConfig } from './config.ts';
import { openDatabase } from './db/connection.ts';
import { migrateDown, migrateUp } from './db/migrations.ts';
import { seedDatabase } from './db/seed.ts';

const command = process.argv[2];
const databaseFile = process.env.DB_FILE ?? './data/club.sqlite';
const db = await openDatabase(databaseFile);

try {
    if (command === 'migrate') {
        await migrateUp(db);
        console.log('Database migrations are up to date.');
    } else if (command === 'rollback') {
        await migrateDown(db);
        console.log('The latest database migration was rolled back.');
    } else if (command === 'seed') {
        await migrateUp(db);
        await seedDatabase(db, loadConfig());
        console.log('Mock tables and menu items were seeded.');
    } else {
        throw new Error('Usage: npm run db:migrate | db:rollback | db:seed');
    }
} catch (error) {
    console.error('Database command failed.', error);
    process.exitCode = 1;
} finally {
    await db.close();
}
