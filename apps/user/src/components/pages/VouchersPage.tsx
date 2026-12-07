import { PageShell } from "@/components/layout/PageShell";
import { Section } from "@/components/ui/Section";
import { VoucherShop } from "@/components/vouchers/VoucherShop";
import styles from "@/components/vouchers/Vouchers.module.css";
import { getStrings } from "@/lib/i18n/server";
import type { LanguageCode } from "@/lib/languages";

/** Stay vouchers on sale: a static shell whose list comes from `/api/vouchers/`. */
export function VouchersPage({ locale }: { locale: LanguageCode }) {
  const dict = getStrings(locale);
  const copy = dict.vouchers;

  return (
    <PageShell locale={locale} route="vouchers" dict={dict}>
      <Section tone="dark" className={styles.page}>
        <div className={styles.wrap}>
          <h1 className={styles.title}>{copy.title}</h1>
          <p className={styles.lead}>{copy.lead}</p>
          <ol className={styles.steps}>
            {copy.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <VoucherShop locale={locale} copy={copy} />
        </div>
      </Section>
    </PageShell>
  );
}
