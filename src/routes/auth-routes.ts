import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { AuthService } from '../services/auth-service.ts';

const credentialsSchema = z.object({
    username: z.string().min(1).max(50),
    password: z.string().min(1).max(256)
}).strict();

export function createAuthRouter(service: AuthService): Router {
    const router = Router();
    const loginLimiter = rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 10,
        standardHeaders: true,
        legacyHeaders: false,
        message: {
            error: { code: 'RATE_LIMITED', message: 'Too many login attempts. Try again later.' }
        }
    });

    router.post('/login', loginLimiter, async (req, res) => {
        const body = credentialsSchema.parse(req.body);
        const result = await service.login(body.username, body.password);
        res.json({
            access_token: result.token,
            token_type: 'Bearer',
            expires_in: 3600,
            user: result.user
        });
    });

    return router;
}
