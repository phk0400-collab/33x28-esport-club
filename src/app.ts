import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Database } from 'sqlite';
import type { AppConfig } from './config.ts';
import { corsFor } from './middleware/cors.ts';
import { ClubRepository } from './repositories/club-repository.ts';
import { createAuthRouter } from './routes/auth-routes.ts';
import { createClubRouter } from './routes/club-routes.ts';
import { AuthService } from './services/auth-service.ts';
import { errorHandler, notFoundHandler } from './middleware/error-handler.ts';

export function createApp(db: Database, config: AppConfig): Express {
    const app = express();
    const repository = new ClubRepository(db);
    const authService = new AuthService(repository, config);

    app.disable('x-powered-by');
    app.use(helmet());
    app.use(corsFor(config.corsOrigins));
    app.use(express.json({ limit: '32kb' }));
    app.use('/api/auth', createAuthRouter(authService));
    app.use('/api', createClubRouter(db, config));
    app.use(notFoundHandler);
    app.use(errorHandler);

    return app;
}
