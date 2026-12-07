/** Display languages offered in the language menu. Each name is written in its own language, as language pickers conventionally do. */
export type LanguageCode = "en" | "ko" | "th" | "zh" | "ja";

export interface Language {
  readonly code: LanguageCode;
  readonly nativeName: string;
  /** False while a language's text catalog is not ready: the entry is listed but cannot be chosen. */
  readonly available: boolean;
  /** BCP 47 tag for hreflang and <html lang>. */
  readonly hreflang: string;
  /** Open Graph locale. */
  readonly ogLocale: string;
}

export const LANGUAGES: readonly Language[] = [
  { code: "en", nativeName: "English", available: true, hreflang: "en", ogLocale: "en_US" },
  { code: "ko", nativeName: "한국어", available: true, hreflang: "ko", ogLocale: "ko_KR" },
  { code: "th", nativeName: "ไทย", available: true, hreflang: "th", ogLocale: "th_TH" },
  { code: "zh", nativeName: "中文", available: true, hreflang: "zh-Hans", ogLocale: "zh_CN" },
  { code: "ja", nativeName: "日本語", available: true, hreflang: "ja", ogLocale: "ja_JP" },
];

export const DEFAULT_LANGUAGE: LanguageCode = "en";

export function languageByCode(code: LanguageCode): Language {
  return LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0]!;
}
