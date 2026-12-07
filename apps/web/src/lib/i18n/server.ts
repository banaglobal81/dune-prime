import "server-only";

import type { LanguageCode } from "../languages";
import { CATALOGS } from "./catalogs";
import type { Catalog } from "./en";

/** The text catalog of a language. Server-only: copy is rendered into static HTML at build time. */
export function getStrings(locale: LanguageCode): Catalog {
  return CATALOGS[locale];
}

export type { Catalog };
