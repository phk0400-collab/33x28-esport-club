import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import sqlite3 from 'sqlite3';
import { open, type Database } from 'sqlite';

export async function openDatabase(filename: string): Promise<Database> {
    if (filename !== ':memory:') {
        await mkdir(path.dirname(path.resolve(filename)), { recursive: true });
    }

    const db = await open({
        filename,
        driver: sqlite3.Database
    });
    await db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
    return db;
}
