import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { AppConfig } from '../config.ts';
import { AppError } from '../errors.ts';
import { ClubRepository, type UserRecord } from '../repositories/club-repository.ts';

export class AuthService {
    private readonly repository: ClubRepository;
    private readonly config: AppConfig;

    constructor(
        repository: ClubRepository,
        config: AppConfig
    ) {
        this.repository = repository;
        this.config = config;
    }

    async login(username: string, password: string): Promise<{ token: string; user: Omit<UserRecord, 'password_hash'> }> {
        const user = await this.repository.findUserByUsername(username);
        if (!user || !(await bcrypt.compare(password, user.password_hash))) {
            throw new AppError(401, 'INVALID_CREDENTIALS', 'Username or password is incorrect.');
        }

        const token = jwt.sign({}, this.config.jwtSecret, {
            algorithm: 'HS256',
            subject: String(user.id),
            expiresIn: '1h'
        });
        const { password_hash: _passwordHash, ...safeUser } = user;
        return { token, user: safeUser };
    }
}
