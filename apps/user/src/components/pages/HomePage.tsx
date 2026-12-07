import { InquirySection } from "@/components/inquiry/InquirySection";
import { PageShell } from "@/components/layout/PageShell";
import { FeatureGrid } from "@/components/sections/FeatureGrid";
import { FaqSection } from "@/components/sections/home/FaqSection";
import { AreasSection } from "@/components/sections/home/AreasSection";
import { HomesSection } from "@/components/sections/home/HomesSection";
import { OperatingSection } from "@/components/sections/home/OperatingSection";
import { ImageHero } from "@/components/sections/ImageHero";
import { SectionHead } from "@/components/sections/SectionHead";
import { SplitFeature } from "@/components/sections/SplitFeature";
import { JsonLd } from "@/components/seo/JsonLd";
import { ButtonLink, TextLink } from "@/components/ui/Button";
import { Section } from "@/components/ui/Section";
import { localizedPath } from "@/lib/i18n/routes";
import { type LanguageCode } from "@/lib/languages";
import { getStrings } from "@/lib/i18n/server";
import { faqJsonLd } from "@/lib/seo";
import styles from "./HomePage.module.css";

/**
 * Home, in reading order: promise, who we are, how we work, where, which homes, how we report,
 * who we work with, questions, and finally the inquiry form.
 */
export function HomePage({ locale }: { locale: LanguageCode }) {
  const dict = getStrings(locale);
  const { home } = dict;
  const contactHref = localizedPath(locale, "home", "contact");

  return (
    <PageShell locale={locale} route="home" dict={dict}>
      <ImageHero
        photo="hero"
        alt={home.hero.imageAlt}
        title={home.hero.title}
        lead={home.hero.lead}
        variant="page"
        actions={
          <>
            <ButtonLink href={contactHref} variant="solidOnDark">
              {home.hero.primaryCta}
            </ButtonLink>
            <ButtonLink href={localizedPath(locale, "home", "units")} variant="outlineOnDark">
              {home.hero.secondaryCta}
            </ButtonLink>
          </>
        }
      >
        <div className={styles.facts}>
          <FeatureGrid items={home.facts} variant="labelled" columns={3} rule={false} />
        </div>
      </ImageHero>

      <Section id="about" aria-labelledby="about-title">
        <SplitFeature photo="about" alt={home.about.imageAlt}>
          <h2 id="about-title">{home.about.title}</h2>
          {home.about.paragraphs.map((text) => (
            <p key={text} className="lead">
              {text}
            </p>
          ))}
          <p>
            <ButtonLink href={localizedPath(locale, "story")}>{home.about.storyLink}</ButtonLink>
          </p>
        </SplitFeature>
      </Section>

      <Section id="principles" flushTop aria-labelledby="principles-title">
        <SectionHead title={home.principles.title} titleId="principles-title" />
        <FeatureGrid items={home.principles.items} variant="headed" columns={3} />
      </Section>

      <Section id="how" tone="dark" aria-labelledby="model-title">
        <h2 id="model-title" className={styles.bandTitle} data-reveal>
          {home.model.title}
        </h2>
        <p className={`lead ${styles.bandLead}`} data-reveal>
          {home.model.lead}
        </p>
        <div className={styles.model}>
          <FeatureGrid items={home.model.steps} variant="boxed" columns={4} ordered />
        </div>
        <p className={styles.bandCta}>
          <TextLink href={contactHref} tone="onDark">
            {home.model.cta}
          </TextLink>
        </p>
      </Section>

      <AreasSection dict={dict} />

      <HomesSection locale={locale} dict={dict} />

      <OperatingSection locale={locale} dict={dict} />

      <Section id="partners" flushTop aria-labelledby="partners-title">
        <SplitFeature photo="part" alt={home.partners.imageAlt} imageRight>
          <h2 id="partners-title" className={styles.partnersTitle}>
            {home.partners.title}
          </h2>
          {home.partners.paragraphs.map((text) => (
            <p key={text} className="lead">
              {text}
            </p>
          ))}
        </SplitFeature>
      </Section>

      <FaqSection dict={dict} />
      <JsonLd data={faqJsonLd(home.faq.items)} />

      <InquirySection locale={locale} dict={dict} />
    </PageShell>
  );
}
