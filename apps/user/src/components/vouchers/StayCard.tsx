import type { ReactNode } from "react";

import { cdnUrl } from "@/lib/cdn";
import styles from "./StayCard.module.css";

/** One finish per face value (US cents). */
const FINISHES: Record<number, string | undefined> = {
  50_000: styles.sand,
  100_000: styles.clay,
  500_000: styles.lagoon,
  1_000_000: styles.night,
};

/**
 * The face of an online stay card, drawn with CSS, SVG and the brand logo. Children are the
 * figures; they use `div`, `dl` and `span`, because the dark section recolours paragraphs.
 */
export function StayCard({
  value,
  label,
  muted = false,
  children,
}: {
  value: number;
  label: string;
  /** A card that cannot be used now. */
  muted?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={styles.frame}>
      <div
        className={[styles.card, FINISHES[value] ?? styles.night, muted && styles.muted]
          .filter(Boolean)
          .join(" ")}
      >
        <svg
          className={styles.dunes}
          viewBox="0 0 400 160"
          preserveAspectRatio="none"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M0 108C70 64 128 62 196 98S318 118 400 52V160H0Z" />
          <path d="M0 142C92 148 150 90 238 104S346 150 400 126V160H0Z" />
        </svg>
        <div className={styles.top}>
          <span className={styles.brand}>
            {/* Plain <img>: tiny vector files that need no optimisation. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={cdnUrl("/brand/logo-mark.svg")} alt="" width={43} height={38} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={cdnUrl("/brand/logo-wordmark.svg")} alt="" width={131} height={29} />
          </span>
          <span className={styles.label}>{label}</span>
        </div>
        {children}
      </div>
    </div>
  );
}
