import type { RequestHandler } from 'express';
import jwt, { type JwtPayload } from 'jsonwebtoken';
import type { Database } from 'sqlite';
import { AppError } from '../errors.ts';
import { ClubRepository } from '../repositories/club-repository.ts';

export function authenticate(db: Database, secret: string): RequestHandler {
    const repository = new ClubRepository(db);

    return async (req, _res, next) => {
        const authorization = req.header('authorization');
        const [scheme, token] = authorization?.split(/\s+/, 2) ?? [];
        if (scheme?.toLowerCase() !== 'bearer' || !token) {
            return next(new AppError(401, 'UNAUTHENTICATED', 'A bearer token is required.'));
        }

        let payload: JwtPayload;
        try {
            const verified = jwt.verify(token, secret, { algorithms: ['HS256'] });
            if (typeof verified === 'string' || typeof verified.sub !== 'string') {
                return next(new AppError(401, 'INVALID_TOKEN', 'The access token is invalid.'));
            }
            payload = verified;
        } catch {
            return next(new AppError(401, 'INVALID_TOKEN', 'The access token is invalid or expired.'));
        }

        const userId = Number(payload.sub);
        if (!Number.isSafeInteger(userId) || userId < 1) {
            return next(new AppError(401, 'INVALID_TOKEN', 'The access token is invalid.'));
        }

        const user = await repository.findUserById(userId);
        if (!user) {
            return next(new AppError(401, 'UNAUTHENTICATED', 'The account for this token no longer exists.'));
        }

        req.authUser = {
            id: user.id,
            username: user.username,
            display_name: user.display_name,
            role: user.role
        };
        return next();
    };
}

export const requireAdmin: RequestHandler = (req, _res, next) => {
    if (req.authUser?.role !== 'ADMIN') {
        return next(new AppError(403, 'FORBIDDEN', 'Administrator access is required.'));
    }
    return next();
};

export function authenticatedUser(req: Express.Request): NonNullable<Express.Request['authUser']> {
    if (!req.authUser) {
        throw new AppError(401, 'UNAUTHENTICATED', 'Authentication is required.');
    }
    return req.authUser;
}
