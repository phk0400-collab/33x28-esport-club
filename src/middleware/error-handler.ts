import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../errors.ts';

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
    next(new AppError(404, 'NOT_FOUND', 'The requested endpoint was not found.'));
};

export const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    if (error instanceof AppError) {
        res.status(error.status).json({
            error: { code: error.code, message: error.message }
        });
        return;
    }

    if (error instanceof ZodError) {
        res.status(400).json({
            error: {
                code: 'VALIDATION_ERROR',
                message: 'Request validation failed.',
                details: error.issues.map((issue) => ({
                    path: issue.path.join('.'),
                    message: issue.message
                }))
            }
        });
        return;
    }

    if (error && typeof error === 'object' && 'status' in error && typeof error.status === 'number' && error.status >= 400 && error.status < 500) {
        const status = error.status;
        res.status(status).json({
            error: {
                code: status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INVALID_REQUEST',
                message: status === 413 ? 'The request payload is too large.' : 'The request could not be parsed.'
            }
        });
        return;
    }

    console.error(error);
    res.status(500).json({
        error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' }
    });
};
