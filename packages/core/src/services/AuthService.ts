import { createHash, randomBytes, randomUUID } from "node:crypto";

import { hashPassword, verifyPassword } from "./password";
import type { Role, TokenPurpose, User } from "../domain/user";
import type { GoogleClaims, Logger, UserRepository } from "../ports";

export const SESSION_HOURS = 12;
/** How long an emailed link works. */
export const EMAIL_LINK_HOURS: Record<TokenPurpose, number> = { verify: 24, reset: 1 };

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

/** What a sign-up leads to: a confirmation link, or a note to someone who already has an account. */
export type Registration =
  { kind: "verify"; user: User; token: string } | { kind: "exists"; user: User };

/**
 * `pending`: no account yet, ask for consent first. `unfinished`: the address has a sign-up that
 * was never confirmed. `refused`: anything else (unconfirmed by Google, a team or disabled account,
 * an account already linked to another Google identity, or an address Google does not run).
 */
export type GoogleSignIn = { session: Session } | "pending" | "unfinished" | "refused";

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

  /** Null for a wrong email, wrong password or disabled account: callers cannot tell which. */
  async login(email: string, password: string): Promise<Session | null> {
    const user = await this.checkPassword(email, password);
    return user ? this.startSession(user) : null;
  }

  /**
   * Visitor sign-in: team accounts fail like a wrong password. An address that is not confirmed
   * yet gets no session; the caller sends it a new link.
   */
  async loginMember(
    email: string,
    password: string,
  ): Promise<{ session: Session } | { unverified: User } | null> {
    const user = await this.checkPassword(email, password);
    if (user?.role !== "member") return null;
    if (!user.emailVerifiedAt) return { unverified: user };
    const session = await this.startSession(user);
    return session ? { session } : null;
  }

  private async checkPassword(email: string, password: string): Promise<User | null> {
    const user = await this.users.findByEmail(email);
    const matches = await verifyPassword(password, user?.passwordHash ?? (await this.decoyHash));
    return user?.passwordHash && matches && !user.disabledAt ? user : null;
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

  /**
   * A linked account signs in. A confirmed account with the same address is linked first, if Google
   * runs that mailbox. An unconfirmed one is never linked: somebody else may have chosen its
   * password.
   */
  async signInWithGoogle(claims: GoogleClaims): Promise<GoogleSignIn> {
    if (!claims.emailVerified) return "refused";
    let user = await this.users.findByGoogle(claims.subject);
    if (!user) {
      user = await this.users.findByEmail(claims.email);
      if (!user) return "pending";
      if (user.role !== "member" || user.disabledAt) return "refused";
      if (!user.emailVerifiedAt) return "unfinished";
      if (!claims.authoritative) return "refused";
      if (!(await this.users.linkGoogle(user.id, claims.subject))) return "refused";
    }
    if (user.role !== "member" || user.disabledAt) return "refused";
    const session = await this.startSession(user);
    return session ? { session } : "refused";
  }

  /** Creates the account of a first Google sign-in, after consent. It has no password. */
  async registerWithGoogle(claims: GoogleClaims): Promise<GoogleSignIn> {
    const at = this.now().toISOString();
    const user: User = {
      id: randomUUID(),
      email: claims.email,
      name: claims.name.trim().slice(0, 120) || claims.email.split("@")[0]!,
      role: "member",
      createdAt: at,
      emailVerifiedAt: at,
    };
    if (claims.emailVerified && (await this.users.create(user))) {
      await this.users.linkGoogle(user.id, claims.subject);
    }
    return this.signInWithGoogle(claims);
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

  /**
   * Creates an unconfirmed visitor account. Signing up again before confirming replaces the name
   * and password, so whoever signed up last with that address is not locked out by an earlier try.
   */
  async register(input: NewAccount): Promise<Registration | null> {
    // Hashed once whatever happens next, so a taken address does not answer faster or slower.
    const passwordHash = await hashPassword(input.password);
    const created = this.newUser(input, "member", passwordHash);
    if (await this.users.create(created)) return this.verification(created);
    const user = await this.users.findByEmail(input.email);
    if (!user) return null;
    const replaced =
      user.role === "member" &&
      !user.disabledAt &&
      (await this.users.replaceUnconfirmed(user.id, input.name, passwordHash));
    if (!replaced) return { kind: "exists", user };
    await this.users.deleteUserSessions(user.id);
    return this.verification({ ...user, name: input.name, passwordHash });
  }

  /** A new confirmation link; earlier ones stop working. */
  async verification(user: User): Promise<Registration & { kind: "verify" }> {
    return { kind: "verify", user, token: await this.emailLink(user, "verify") };
  }

  /**
   * Confirms the address and signs in. The password is asked as well as the link, so that opening
   * a link for an account somebody else created cannot activate it.
   */
  async confirmEmail(token: string, password: string): Promise<Session | "bad_password" | null> {
    const hash = tokenHash(token);
    const user = await this.users.findByEmailToken(hash, "verify", this.now());
    if (!user?.passwordHash || user.disabledAt) return null;
    if (!(await verifyPassword(password, user.passwordHash))) return "bad_password";
    if (!(await this.users.takeEmailToken(hash, "verify", this.now()))) return null;
    // Fails if somebody signed up again with this address while the password was being checked.
    if (!(await this.users.confirmAddress(user.id, user.passwordHash, this.now()))) return null;
    return this.startSession(user);
  }

  /** A link to set a new password, for a visitor account only. Null for anyone else. */
  async requestPasswordReset(email: string): Promise<{ user: User; token: string } | null> {
    const user = await this.users.findByEmail(email);
    if (user?.role !== "member" || user.disabledAt) return null;
    return { user, token: await this.emailLink(user, "reset") };
  }

  /**
   * Sets a new password from an emailed link, ends every session and signs in. Receiving the
   * link also confirms the address.
   */
  async resetPassword(token: string, password: string): Promise<Session | null> {
    const hash = tokenHash(token);
    if (!(await this.users.findByEmailToken(hash, "reset", this.now()))) return null;
    // Hashed before the link is used up: if the server is too busy, the link still works.
    const passwordHash = await hashPassword(password);
    const user = await this.users.takeEmailToken(hash, "reset", this.now());
    if (!user || user.role !== "member" || user.disabledAt) return null;
    await this.users.update(user.id, {
      passwordHash,
      emailVerifiedAt: this.now().toISOString(),
    });
    await this.users.deleteUserSessions(user.id);
    await this.users.deleteEmailTokens(user.id);
    return this.startSession({ ...user, passwordHash });
  }

  private async emailLink(user: User, purpose: TokenPurpose): Promise<string> {
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(this.now().getTime() + EMAIL_LINK_HOURS[purpose] * 3_600_000);
    await this.users.saveEmailToken(tokenHash(token), user.id, purpose, expiresAt);
    return token;
  }

  /** Null when the email already has an account. */
  createAdmin(input: NewAccount): Promise<User | null> {
    return this.create(input, "admin");
  }

  private async create(input: NewAccount, role: Role): Promise<User | null> {
    const user = this.newUser(input, role, await hashPassword(input.password));
    return (await this.users.create(user)) ? user : null;
  }

  private newUser(input: NewAccount, role: Role, passwordHash: string): User {
    return {
      id: randomUUID(),
      email: input.email,
      name: input.name,
      role,
      passwordHash,
      createdAt: this.now().toISOString(),
    };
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
