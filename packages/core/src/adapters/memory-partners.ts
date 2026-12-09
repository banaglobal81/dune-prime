import type { Partner } from "../domain/partner";
import type { PartnerRepository, StoredPartner } from "../ports";

/** Partners in memory, for tests and local work without a database. */
export class MemoryPartnerRepository implements PartnerRepository {
  private readonly rows = new Map<string, StoredPartner>();

  async create(partner: StoredPartner) {
    const name = partner.name.toLowerCase();
    for (const row of this.rows.values()) {
      if (row.name.toLowerCase() === name || row.keyHash === partner.keyHash) return false;
    }
    this.rows.set(partner.id, { ...partner });
    return true;
  }

  async list() {
    return [...this.rows.values()]
      .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
      .map(strip);
  }

  async find(id: string) {
    const row = this.rows.get(id);
    return row ? strip(row) : null;
  }

  async findByKeyHash(keyHash: string) {
    for (const row of this.rows.values()) if (row.keyHash === keyHash) return strip(row);
    return null;
  }

  async setKey(id: string, keyHash: string, keyHint: string, at: Date) {
    const row = this.rows.get(id);
    if (!row) return false;
    for (const other of this.rows.values()) if (other.keyHash === keyHash) return false;
    Object.assign(row, { keyHash, keyHint, keyIssuedAt: at.toISOString() });
    return true;
  }

  async setStatus(id: string, status: "active" | "suspended", at: Date) {
    const row = this.rows.get(id);
    if (!row) return false;
    if (row.status === status) return true;
    row.status = status;
    if (status === "suspended") row.suspendedAt = at.toISOString();
    else delete row.suspendedAt;
    return true;
  }

  async updateDetails(id: string, details: { contactEmail: string; note: string }) {
    const row = this.rows.get(id);
    if (!row) return false;
    Object.assign(row, details);
    return true;
  }

  async touch(id: string, at: Date, minGapMs: number) {
    const row = this.rows.get(id);
    if (!row) return;
    if (!row.lastUsedAt || new Date(row.lastUsedAt).getTime() <= at.getTime() - minGapMs) {
      row.lastUsedAt = at.toISOString();
    }
  }
}

function strip({ keyHash: _, ...partner }: StoredPartner): Partner {
  return partner;
}
