import type { Role, TokenPurpose, User } from "../domain/user";
import type { UserChange, UserRepository } from "../ports";

/** Keeps accounts in memory: for tests and local runs without a database. */
export class MemoryUserRepository implements UserRepository {
  private readonly users = new Map<string, User>();
  private readonly sessions = new Map<string, { userId: string; expiresAt: Date }>();

  private readonly emailTokens = new Map<
    string,
    { userId: string; purpose: TokenPurpose; expiresAt: Date }
  >();

  async findByEmail(email: string): Promise<User | null> {
    return [...this.users.values()].find((u) => u.email === email) ?? null;
  }

  async findById(id: string): Promise<User | null> {
    return this.users.get(id) ?? null;
  }

  async list(role: Role): Promise<User[]> {
    return [...this.users.values()].filter((u) => u.role === role);
  }

  async create(user: User): Promise<boolean> {
    if (await this.findByEmail(user.email)) return false;
    this.users.set(user.id, { ...user });
    return true;
  }

  async update(id: string, change: UserChange): Promise<void> {
    const user = this.users.get(id);
    if (!user) return;
    if (change.passwordHash) user.passwordHash = change.passwordHash;
    if (change.disabledAt === null) user.disabledAt = undefined;
    if (change.emailVerifiedAt) user.emailVerifiedAt = change.emailVerifiedAt;
  }

  async disable(id: string, actorId: string, at: Date): Promise<boolean> {
    const user = this.users.get(id);
    const actor = this.users.get(actorId);
    if (!user || !actor || actor.disabledAt) return false;
    user.disabledAt = at.toISOString();
    return true;
  }

  async createSession(
    tokenHash: string,
    userId: string,
    expiresAt: Date,
    passwordHash: string | undefined,
  ): Promise<boolean> {
    const user = this.users.get(userId);
    if (!user || user.disabledAt || user.passwordHash !== passwordHash) return false;
    this.sessions.set(tokenHash, { userId, expiresAt });
    return true;
  }

  async findBySession(tokenHash: string, now: Date): Promise<User | null> {
    const session = this.sessions.get(tokenHash);
    return session && session.expiresAt > now ? this.findById(session.userId) : null;
  }

  async deleteSession(tokenHash: string): Promise<void> {
    this.sessions.delete(tokenHash);
  }

  async deleteUserSessions(userId: string, exceptTokenHash?: string): Promise<void> {
    for (const [hash, session] of this.sessions) {
      if (session.userId === userId && hash !== exceptTokenHash) this.sessions.delete(hash);
    }
  }

  async replaceUnconfirmed(id: string, name: string, passwordHash: string): Promise<boolean> {
    const user = this.users.get(id);
    if (!user || user.emailVerifiedAt) return false;
    Object.assign(user, { name, passwordHash });
    return true;
  }

  async confirmAddress(id: string, passwordHash: string, at: Date): Promise<boolean> {
    const user = this.users.get(id);
    if (user?.passwordHash !== passwordHash) return false;
    user.emailVerifiedAt = at.toISOString();
    return true;
  }

  async saveEmailToken(
    tokenHash: string,
    userId: string,
    purpose: TokenPurpose,
    expiresAt: Date,
  ): Promise<void> {
    for (const [hash, token] of this.emailTokens) {
      if (token.userId === userId && token.purpose === purpose) this.emailTokens.delete(hash);
    }
    this.emailTokens.set(tokenHash, { userId, purpose, expiresAt });
  }

  async findByEmailToken(
    tokenHash: string,
    purpose: TokenPurpose,
    now: Date,
  ): Promise<User | null> {
    const token = this.emailTokens.get(tokenHash);
    return token?.purpose === purpose && token.expiresAt > now ? this.findById(token.userId) : null;
  }

  async takeEmailToken(tokenHash: string, purpose: TokenPurpose, now: Date): Promise<User | null> {
    const token = this.emailTokens.get(tokenHash);
    if (token?.purpose !== purpose || token.expiresAt <= now) return null;
    this.emailTokens.delete(tokenHash);
    return this.findById(token.userId);
  }

  async deleteEmailTokens(userId: string): Promise<void> {
    for (const [hash, token] of this.emailTokens) {
      if (token.userId === userId) this.emailTokens.delete(hash);
    }
  }

  private readonly google = new Map<string, string>();

  async findByGoogle(subject: string): Promise<User | null> {
    const userId = this.google.get(subject);
    return userId ? this.findById(userId) : null;
  }

  async linkGoogle(userId: string, subject: string): Promise<boolean> {
    if (this.google.has(subject) || [...this.google.values()].includes(userId)) return false;
    this.google.set(subject, userId);
    return true;
  }
}
