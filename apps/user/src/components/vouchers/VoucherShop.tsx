"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";

import formStyles from "@/components/inquiry/InquiryForm.module.css";
import { Button, ButtonLink } from "@/components/ui/Button";
import { useReloadOnReturn } from "@/hooks/useReloadOnReturn";
import { ACCOUNT_API } from "@/lib/account";
import { localizedPath } from "@/lib/i18n/routes";
import type { Catalog } from "@/lib/i18n/server";
import type { LanguageCode } from "@/lib/languages";
import { fill, formatPrice, VOUCHER_API, type ProductList, type ProductView } from "@/lib/vouchers";
import { StayCard } from "./StayCard";
import face from "./StayCard.module.css";
import styles from "./Vouchers.module.css";

type Copy = Catalog["vouchers"];
type Failure = keyof Copy["errors"];

const FAILURES: Record<number, Failure> = { 409: "changed", 429: "rateLimited" };

/**
 * The published stay cards. While online purchase is open, buying needs an account and payment
 * happens on Stripe's page; otherwise visitors are sent to the inquiry form.
 */
export function VoucherShop({ locale, copy }: { locale: LanguageCode; copy: Copy }) {
  // The browser's Back button from the payment page must not show a stuck button.
  useReloadOnReturn();
  const [list, setList] = useState<ProductList | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      const [response, session] = await Promise.all([
        fetch(`${VOUCHER_API.products}?locale=${locale}`).catch(() => null),
        fetch(ACCOUNT_API.session).catch(() => null),
      ]);
      const result = response?.ok
        ? ((await response.json().catch(() => null)) as ProductList | null)
        : null;
      if (!active) return;
      setSignedIn(Boolean(session?.ok));
      if (result) setList(result);
      else setFailed(true);
    })();
    return () => {
      active = false;
    };
  }, [locale]);

  if (failed) {
    return (
      <p className={formStyles.formError} role="alert">
        {copy.errors.failed}
      </p>
    );
  }
  if (!list) return <p className={styles.note}>{copy.loading}</p>;
  const { products, purchaseOpen, refundUsed } = list;
  return (
    <>
      {purchaseOpen ? (
        // How to buy and use a card; its first step is paying online.
        <ol className={styles.steps}>
          {copy.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      ) : (
        <p className={styles.note}>
          {copy.closed} <Link href={localizedPath(locale, "home", "contact")}>{copy.inquire}</Link>
        </p>
      )}
      {refundUsed ? <p className={styles.note}>{copy.refundUsed}</p> : null}
      {products.length ? (
        <ul className={styles.grid}>
          {[...products]
            .sort((a, b) => a.value - b.value)
            .map((product) => (
              <li key={product.id} className={styles.card}>
                <ProductCard
                  product={product}
                  purchaseOpen={purchaseOpen}
                  signedIn={signedIn}
                  locale={locale}
                  copy={copy}
                />
              </li>
            ))}
        </ul>
      ) : (
        <p className={styles.note}>{copy.empty}</p>
      )}
    </>
  );
}

function ProductCard({
  product,
  purchaseOpen,
  signedIn,
  locale,
  copy,
}: {
  product: ProductView;
  purchaseOpen: boolean;
  signedIn: boolean;
  locale: LanguageCode;
  copy: Copy;
}) {
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);

  const buy = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (new FormData(event.currentTarget).get("agreed") !== "on") {
      setFailure("agree");
      return;
    }
    setFailure(null);
    setSending(true);
    const response = await fetch(VOUCHER_API.checkout, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        productId: product.id,
        version: product.version,
        agreed: true,
        locale,
      }),
    }).catch(() => null);
    if (response?.status === 401) {
      window.location.assign(localizedPath(locale, "login"));
      return;
    }
    const result = response?.ok
      ? ((await response.json().catch(() => null)) as { url: string } | null)
      : null;
    if (result) {
      window.location.assign(result.url);
      return;
    }
    const refusal = (await response?.json().catch(() => null)) as { error?: string } | null;
    setFailure(
      refusal?.error === "daily_limit"
        ? "dailyLimit"
        : (FAILURES[response?.status ?? 0] ?? "failed"),
    );
    setSending(false);
  };

  return (
    <>
      <StayCard value={product.value} label={copy.cardName}>
        <div>
          <span className={face.label}>{copy.value}</span>
          <strong className={face.amount}>{formatPrice(locale, product.value)}</strong>
        </div>
      </StayCard>
      <h2 className={`${styles.name} ${styles.productName}`}>{product.name}</h2>
      <p className={styles.facts}>{fill(copy.validity, { months: product.validMonths })}</p>
      {product.description ? <p className={styles.text}>{product.description}</p> : null}
      <h3 className={styles.label}>{copy.terms}</h3>
      <p className={styles.text}>{product.terms}</p>
      {!purchaseOpen ? null : signedIn ? (
        <form onSubmit={buy} className={styles.buy} noValidate>
          <label className={styles.agree}>
            <input type="checkbox" name="agreed" />
            <span>{copy.agree}</span>
          </label>
          {/* A new tab, so that reading the terms does not lose the page being bought from. */}
          <Link href={localizedPath(locale, "terms")} target="_blank" className={styles.termsLink}>
            {copy.termsLink}
          </Link>
          <Button type="submit" variant="solidOnDark" disabled={sending}>
            {sending ? copy.buying : copy.buy}
          </Button>
          <p className={formStyles.formError} role="alert">
            {failure ? copy.errors[failure] : null}
          </p>
        </form>
      ) : (
        <div className={styles.buy}>
          <ButtonLink href={localizedPath(locale, "login")} variant="outlineOnDark">
            {copy.login}
          </ButtonLink>
        </div>
      )}
    </>
  );
}
