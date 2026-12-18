import { z } from 'zod';

const configSchema = z.object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('production'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    DB_FILE: z.string().min(1).default('./data/club.sqlite'),
    CORS_ORIGINS: z.string().default('http://localhost:5500,http://127.0.0.1:5500,http://localhost:8080,http://127.0.0.1:8080')
        .refine((value) => !value.split(',').some((origin) => origin.trim() === '*'), 'Wildcard CORS origins are not allowed.'),
    JWT_SECRET: z.string().min(32).refine((value) => !value.toLowerCase().includes('replace-with-'), 'Replace the example secret.'),
    ADMIN_USERNAME: z.string().min(3).max(50),
    ADMIN_PASSWORD: z.string().min(4).refine((value) => !value.toLowerCase().includes('replace-with-'), 'Replace the example password.'),
    ADMIN_DISPLAY_NAME: z.string().min(1).max(100).default('Club Administrator')
}).superRefine((config, context) => {
    if (config.NODE_ENV !== 'development' && config.ADMIN_PASSWORD.length < 12) {
        context.addIssue({
            code: 'custom',
            path: ['ADMIN_PASSWORD'],
            message: 'Must be at least 12 characters outside development.'
        });
    }

    if (config.NODE_ENV === 'production') {
        const origins = config.CORS_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean);
        const hasInvalidOrigin = origins.length === 0 || origins.some((origin) => {
            try {
                const parsedOrigin = new URL(origin);
                return parsedOrigin.protocol !== 'https:' || parsedOrigin.origin !== origin;
            } catch {
                return true;
            }
        });

        if (hasInvalidOrigin) {
            context.addIssue({
                code: 'custom',
                path: ['CORS_ORIGINS'],
                message: 'Production CORS origins must be exact HTTPS origins without a path.'
            });
        }
    }
});

export type AppConfig = {
    nodeEnv: 'development' | 'test' | 'production';
    port: number;
    databaseFile: string;
    corsOrigins: string[];
    jwtSecret: string;
    adminUsername: string;
    adminPassword: string;
    adminDisplayName: string;
};

export function loadConfig(environment: NodeJS.ProcessEnv = process.env): AppConfig {
    const parsed = configSchema.safeParse(environment);
    if (!parsed.success) {
        throw new Error(`Invalid environment configuration: ${parsed.error.issues.map((issue) => issue.path.join('.') + ' ' + issue.message).join('; ')}`);
    }

    return {
        nodeEnv: parsed.data.NODE_ENV,
        port: parsed.data.PORT,
        databaseFile: parsed.data.DB_FILE,
        corsOrigins: parsed.data.CORS_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean),
        jwtSecret: parsed.data.JWT_SECRET,
        adminUsername: parsed.data.ADMIN_USERNAME,
        adminPassword: parsed.data.ADMIN_PASSWORD,
        adminDisplayName: parsed.data.ADMIN_DISPLAY_NAME
    };
}
