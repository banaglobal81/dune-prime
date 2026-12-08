"use client";

import { useRef } from "react";

import { strings } from "@/lib/strings";
import { CARD_VALUES, MAX_CARD_VALUE, MIN_CARD_VALUE, usd } from "@dune-prime/core/domain/voucher";

const t = strings.products;

/** Any whole-dollar value, with the common ones one click away. */
export function ValueField({ defaultValue }: { defaultValue?: number }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <label>
        {t.value}
        <input
          ref={input}
          name="value"
          type="number"
          inputMode="numeric"
          min={MIN_CARD_VALUE}
          max={MAX_CARD_VALUE}
          step={1}
          defaultValue={defaultValue}
          placeholder={t.chooseValue}
          required
        />
      </label>
      <div role="group" aria-label={t.quickValues} className="choices">
        {CARD_VALUES.map((value) => (
          <button
            key={value}
            type="button"
            className="quiet"
            onClick={() => {
              if (input.current) input.current.value = String(value);
            }}
          >
            {usd(value * 100)}
          </button>
        ))}
      </div>
    </>
  );
}
