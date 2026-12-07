import { createHash, randomBytes, randomUUID } from "node:crypto";

import { hashPassword, verifyPassword } from "./password";
import type { Role, User } from "../domain/user";
import type { Logger, UserRepository } from "../ports";

export const SESSION_HOURS = 12;

interface NewAccount {
  email: string;
  name: string;
  password: string;
}

export interface Session {
  token: string;
  expiresAt: Date;
  user: User;
}

const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

/** Email and password sign-in with server-side sessions that can be revoked. */
export class AuthService {
  /** Checked when the email is unknown, so both failures take the same time. */
  private readonly decoyHash = hashPassword(randomBytes(16).toString("hex"));

  constructor(
    private readonly users: UserRepository,
    private readonly logger: Logger,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /**
   * Null for a wrong email, wrong password, disabled account or, when `role` is given, another
   * role: callers cannot tell which.
   */
  async login(email: string, password: string, role?: Role): Promise<Session | null> {
    const user = await this.users.findByEmail(email);
    const matches = await verifyPassword(password, user?.passwordHash ?? (await this.decoyHash));
    if (!user?.passwordHash || !matches || user.disabledAt) return null;
    if (role && user.role !== role) return null;
    return this.startSession(user);
  }

  /** Creates a session for an already verified user. Null if the account changed meanwhile. */
  private async startSession(user: User): Promise<Session | null> {
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(this.now().getTime() + SESSION_HOURS * 3_600_000);
    const created = await this.users.createSession(
      tokenHash(token),
      user.id,
      expiresAt,
      user.passwordHash,
    );
    return created ? { token, expiresAt, user } : null;
  }

  async authenticate(token: string): Promise<User | null> {
    const user = await this.users.findBySession(tokenHash(token), this.now());
    return user && !user.disabledAt ? user : null;
  }

  async logout(token: string): Promise<void> {
    await this.users.deleteSession(tokenHash(token));
  }

  /** Signs out every other session of this user. False when the current password is wrong. */
  async changePassword(user: User, token: string, current: string, next: string): Promise<boolean> {
    if (!user.passwordHash || !(await verifyPassword(current, user.passwordHash))) return false;
    await this.users.update(user.id, { passwordHash: await hashPassword(next) });
    await this.users.deleteUserSessions(user.id, tokenHash(token));
    return true;
  }

  listAdmins(): Promise<User[]> {
    return this.users.list("admin");
  }

  /** Creates a visitor account and signs it in. Null when the email already has an account. */
  async register(input: NewAccount): Promise<Session | null> {
    const user = await this.create(input, "member");
    return user ? this.startSession(user) : null;
  }

  /** Null when the email already has an account. */
  createAdmin(input: NewAccount): Promise<User | null> {
    return this.create(input, "admin");
  }

  private async create(input: NewAccount, role: Role): Promise<User | null> {
    const user: User = {
      id: randomUUID(),
      email: input.email,
      name: input.name,
      role,
      passwordHash: await hashPassword(input.password),
      createdAt: this.now().toISOString(),
    };
    return (await this.users.create(user)) ? user : null;
  }

  /**
   * Disables, enables or resets the password of an admin. Either way their sessions end.
   * Disabling needs an `actorId` that is still active, so two admins cannot lock each other out.
   */
  async updateAdmin(
    id: string,
    change: { disabled?: boolean; password?: string },
    actorId: string,
  ): Promise<boolean> {
    const user = await this.users.findById(id);
    if (user?.role !== "admin") return false;
    if (change.disabled && !(await this.users.disable(id, actorId, this.now()))) return false;
    await this.users.update(id, {
      ...(change.password ? { passwordHash: await hashPassword(change.password) } : {}),
      ...(change.disabled === false ? { disabledAt: null } : {}),
    });
    if (change.password || change.disabled) await this.users.deleteUserSessions(id);
    return true;
  }

  /** Creates the first admin from the environment; does nothing once any admin exists. */
  async bootstrapAdmin(credentials?: { email: string; password: string }): Promise<void> {
    if (!credentials || (await this.users.list("admin")).length > 0) return;
    if (await this.createAdmin({ ...credentials, name: "Admin" })) {
      this.logger.info("Created the first admin account from ADMIN_EMAIL");
    } else {
      this.logger.warn("No admin created: ADMIN_EMAIL already has a visitor account");
    }
  }
}
