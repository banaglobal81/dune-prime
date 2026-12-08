import { redirect } from "next/navigation";

import { deleteProduct, saveProduct } from "@/app/actions";
import { ActionForm } from "@/app/ActionForm";
import { strings } from "@/lib/strings";
import { LOGIN_PATH, requireAdmin } from "@/server/session";
import { SUPPORTED_LOCALES } from "@dune-prime/core/domain/inquiry";
import { MIN_CARD_VALUE, usd, type Product } from "@dune-prime/core/domain/voucher";
import { ValueField } from "./ValueField";

const t = strings.products;

/** The value in USD; undefined for a product made before cards, which has none yet. */
const cardValue = (product: Product) =>
  product.value >= MIN_CARD_VALUE * 100 ? product.value / 100 : undefined;

function ProductForm({ product }: { product?: Product }) {
  return (
    <ActionForm action={saveProduct} className="stack" keepInput>
      <input type="hidden" name="id" value={product?.id ?? ""} />
      <ValueField defaultValue={product && cardValue(product)} />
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
        <input name="published" type="checkbox" defaultChecked={product?.published ?? true} />
        {t.published}
      </label>
      <button type="submit">{product ? strings.save : t.add}</button>
    </ActionForm>
  );
}

function DeleteProduct({ id }: { id: string }) {
  return (
    <details>
      <summary>{t.delete}</summary>
      <ActionForm action={deleteProduct} className="stack">
        <input type="hidden" name="id" value={id} />
        <p className="muted">{t.deleteNote}</p>
        <label className="check">
          <input name="confirmed" type="checkbox" required />
          {t.deleteConfirm}
        </label>
        <button type="submit">{t.delete}</button>
      </ActionForm>
    </details>
  );
}

export default async function ProductsPage({ searchParams }: PageProps<"/products">) {
  const { deleted } = await searchParams;
  const { panel, token } = await requireAdmin();
  const result = await panel.listProducts(token);
  if (!result.ok) redirect(LOGIN_PATH);

  return (
    <>
      <h1>{t.title}</h1>
      {deleted ? (
        <p role="status" className="done">
          {t.deleted}
        </p>
      ) : null}
      <p className="muted">{t.note}</p>
      {result.products.length === 0 ? <p>{t.empty}</p> : null}
      {result.products.map((product) => (
        <details key={product.id} className="card stack">
          <summary>
            <strong>{product.texts.ko?.name || product.texts.en.name}</strong>
            <small>
              {cardValue(product) ? usd(product.value) : t.chooseValue} ·{" "}
              {product.published ? t.shown : t.hidden}
            </small>
          </summary>
          <ProductForm product={product} />
          <DeleteProduct id={product.id} />
        </details>
      ))}

      <h2>{t.add}</h2>
      <div className="card stack">
        <ProductForm />
      </div>
    </>
  );
}
