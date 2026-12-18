import type { UserRecord } from '../repositories/club-repository.ts';

declare global {
    namespace Express {
        interface Request {
            authUser?: Pick<UserRecord, 'id' | 'username' | 'display_name' | 'role'>;
        }
    }
}

export {};
