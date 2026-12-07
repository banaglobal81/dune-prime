import type { LanguageCode } from "../languages";
import { en, type Catalog } from "./en";
import { ja } from "./ja";
import { ko } from "./ko";
import { th } from "./th";
import { zh } from "./zh";

/** Every language catalog by code. Each one is typed `Catalog`, so all of them have the same keys as English. */
export const CATALOGS: Record<LanguageCode, Catalog> = { en, ko, th, zh, ja };
