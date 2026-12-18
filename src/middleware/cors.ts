import type { RequestHandler } from 'express';
import { AppError } from '../errors.ts';

export function corsFor(origins: string[]): RequestHandler {
    const allowedOrigins = new Set(origins);

    return (req, res, next) => {
        const origin = req.header('origin');
        if (!origin) {
            return next();
        }
        if (!allowedOrigins.has(origin)) {
            return next(new AppError(403, 'ORIGIN_NOT_ALLOWED', 'This origin is not allowed to access the API.'));
        }

        res.vary('Origin');
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
        res.setHeader('Access-Control-Max-Age', '600');

        if (req.method === 'OPTIONS') {
            res.status(204).end();
            return;
        }
        return next();
    };
}
