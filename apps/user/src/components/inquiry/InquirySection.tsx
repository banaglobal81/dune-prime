import { ContactEmail } from "@/components/layout/ContactLinks";
import { Section } from "@/components/ui/Section";
import { siteConfig } from "@/config/site";
import { dialingOptions } from "@/content/dialing-codes";
import type { LanguageCode } from "@/lib/languages";
import type { Catalog } from "@/lib/i18n/server";
import { InquiryPanel } from "./InquiryPanel";
import styles from "./InquirySection.module.css";

/** "Let's talk": contact details on the left, inquiry form (and chat tab, when enabled) on the right. */
export function InquirySection({ locale, dict }: { locale: LanguageCode; dict: Catalog }) {
  const copy = dict.inquiry;
  const { features } = siteConfig;

  return (
    <Section id="contact" tone="dark" aria-labelledby="contact-title">
      <h2 id="contact-title" className={styles.title} data-reveal>
        {copy.title}
      </h2>
      <div className={styles.layout} data-reveal>
        <div>
          <p className="lead">{copy.lead}</p>
          <dl className={styles.reach}>
            <div>
              <dt>{copy.emailLabel}</dt>
              <dd>
                <ContactEmail />
              </dd>
            </div>
          </dl>
          <p className={styles.hours}>{copy.hours}</p>
        </div>
        <InquiryPanel
          locale={locale}
          copy={copy}
          dialingOptions={dialingOptions(locale)}
          chatEnabled={features.chat}
        />
      </div>
    </Section>
  );
}
