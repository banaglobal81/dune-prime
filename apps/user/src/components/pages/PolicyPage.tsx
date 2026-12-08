import { PageShell } from "@/components/layout/PageShell";
import { Section } from "@/components/ui/Section";
import type { LanguageCode } from "@/lib/languages";
import { getStrings } from "@/lib/i18n/server";
import styles from "./PolicyPage.module.css";

/** A text page: the privacy policy or the terms of sale. The copy is in the dictionaries. */
export function PolicyPage({
  locale,
  route,
}: {
  locale: LanguageCode;
  route: "privacy" | "terms";
}) {
  const dict = getStrings(locale);
  const page = dict[route];

  return (
    <PageShell locale={locale} route={route} dict={dict}>
      <Section className={styles.page}>
        <header className={styles.head}>
          <h1 className={styles.title}>{page.title}</h1>
          <p className="lead">{page.lead}</p>
          <p className={`lab dim ${styles.updated}`}>{page.updated}</p>
        </header>

        <div className={styles.body}>
          {page.sections.map((section, index) => (
            <section key={section.heading} className={styles.section}>
              <h2 className={styles.heading}>
                <span className={styles.number}>{String(index + 1).padStart(2, "0")}</span>
                {section.heading}
              </h2>
              {section.body.map((text) => (
                <p key={text}>{text}</p>
              ))}
              {section.items?.length ? (
                <ul className={styles.list}>
                  {section.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : null}
              {section.after?.map((text) => (
                <p key={text}>{text}</p>
              ))}
            </section>
          ))}
        </div>
      </Section>
    </PageShell>
  );
}
