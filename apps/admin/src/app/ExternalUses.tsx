import type { Voucher } from "@dune-prime/core/domain/voucher";
import { usd } from "@dune-prime/core/domain/voucher";

import { when } from "@/lib/format";
import { strings } from "@/lib/strings";

const t = strings.external;

/** Where a card was used outside this website: partner, amount, time and their reference. */
export function ExternalUses({ uses }: { uses: Voucher["redemptions"] }) {
  if (!uses.length) return null;
  return (
    <>
      <p className="muted">{t.title}</p>
      <ul>
        {uses.map((use) => (
          <li key={use.id}>
            {use.partner} · {usd(use.amount)} · {when.format(new Date(use.approvedAt))} ·{" "}
            {t.reference} {use.reference}
          </li>
        ))}
      </ul>
    </>
  );
}
