import { redirect } from "next/navigation";

import { saveProduct } from "@/app/actions";
import { ActionForm } from "@/app/ActionForm";
import { strings } from "@/lib/strings";
import { LOGIN_PATH, requireAdmin } from "@/server/session";
import { SUPPORTED_LOCALES } from "@dune-prime/core/domain/inquiry";
import { CARD_VALUES, usd, type Product } from "@dune-prime/core/domain/voucher";

const t = strings.products;

/** The product's value as one of the choices; undefined for one made before cards. */
const cardValue = (product: Product) => CARD_VALUES.find((v) => v * 100 === product.value);

function ProductForm({ product }: { product?: Product }) {
  return (
    <ActionForm action={saveProduct} className="stack" keepInput>
      <input type="hidden" name="id" value={product?.id ?? ""} />
      <label>
        {t.value}
        <select
          name="value"
          defaultValue={product && cardValue(product) ? cardValue(product) : ""}
          required
        >
          <option value="" disabled>
            {t.chooseValue}
          </option>
          {CARD_VALUES.map((value) => (
            <option key={value} value={value}>
              {usd(value * 100)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t.validMonths}
        <input
          name="validMonths"
          type="number"
          min={1}
          max={60}
          defaultValue={product?.validMonths ?? 12}
          required
        />
      </label>
      {SUPPORTED_LOCALES.map((locale) => {
        const english = locale === "en";
        const text = product?.texts[locale];
        return (
          <details key={locale} open={english}>
            <summary>{english ? t.english : t.optional(t.languages[locale])}</summary>
            <label>
              {t.name}
              <input
                name={`${locale}.name`}
                maxLength={120}
                defaultValue={text?.name}
                required={english}
              />
            </label>
            <label>
              {t.description}
              <textarea
                name={`${locale}.description`}
                rows={3}
                maxLength={2000}
                defaultValue={text?.description}
              />
            </label>
            <label>
              {t.terms}
              <textarea
                name={`${locale}.terms`}
                rows={5}
                maxLength={4000}
                defaultValue={text?.terms}
                required={english}
              />
            </label>
          </details>
        );
      })}
      <label className="check">
        <input name="published" type="checkbox" defaultChecked={product?.published ?? false} />
        {t.published}
      </label>
      <button type="submit">{product ? strings.save : t.add}</button>
    </ActionForm>
  );
}

export default async function ProductsPage() {
  const { panel, token } = await requireAdmin();
  const result = await panel.listProducts(token);
  if (!result.ok) redirect(LOGIN_PATH);

  return (
    <>
      <h1>{t.title}</h1>
      <p className="muted">{t.note}</p>
      {result.products.length === 0 ? <p>{t.empty}</p> : null}
      {result.products.map((product) => (
        <details key={product.id} className="card stack">
          <summary>
            <strong>{product.texts.ko?.name || product.texts.en.name}</strong>
            <small>
              {cardValue(product) ? usd(product.value) : t.chooseValue} ·{" "}
              {product.published ? t.onSale : t.hidden}
            </small>
          </summary>
          <ProductForm product={product} />
        </details>
      ))}

      <h2>{t.add}</h2>
      <div className="card stack">
        <ProductForm />
      </div>
    </>
  );
}
