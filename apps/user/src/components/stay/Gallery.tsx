"use client";

import Image from "next/image";
import { useState } from "react";

import type { PhotoAsset } from "@/content/photos";
import type { Catalog } from "@/lib/i18n/server";
import { fill } from "@/lib/vouchers";
import styles from "./Stay.module.css";

/** One large photo with a button for every photo below it. */
export function Gallery({
  home,
  photos,
  alts,
  copy,
  eager,
}: {
  home: string;
  photos: PhotoAsset[];
  alts: string[];
  copy: Catalog["stay"]["gallery"];
  /** The first photo on the page loads at once. */
  eager?: boolean;
}) {
  const [shown, setShown] = useState(0);
  const photo = photos[shown]!;

  return (
    <div role="group" aria-label={fill(copy.label, { home })}>
      <div className={styles.main}>
        <Image
          key={photo.src}
          src={photo.src}
          alt={alts[shown] ?? ""}
          fill
          sizes="(max-width: 900px) 100vw, 640px"
          loading={eager ? "eager" : "lazy"}
          fetchPriority={eager ? "high" : undefined}
        />
      </div>
      <ul className={styles.thumbs}>
        {photos.map((thumb, index) => (
          <li key={thumb.src}>
            <button
              type="button"
              aria-pressed={index === shown}
              aria-label={fill(copy.show, {
                current: index + 1,
                total: photos.length,
                photo: alts[index] ?? "",
              })}
              onClick={() => setShown(index)}
            >
              <Image src={thumb.src} alt="" fill sizes="96px" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
