import { useId, type ReactNode } from "react";

import type { LanguageCode } from "@/lib/languages";

/** Simplified flags on a 24px circle, drawn as SVG so they look the same on every system (emoji flags do not render on Windows). */
const FLAGS: Record<LanguageCode, ReactNode> = {
  en: (
    <>
      <rect width="24" height="24" fill="#012169" />
      <path d="M0 0 24 24M24 0 0 24" stroke="#fff" strokeWidth="4.8" />
      <path d="M0 0 24 24M24 0 0 24" stroke="#C8102E" strokeWidth="1.6" />
      <path d="M12 0v24M0 12h24" stroke="#fff" strokeWidth="7" />
      <path d="M12 0v24M0 12h24" stroke="#C8102E" strokeWidth="4" />
    </>
  ),
  ko: (
    <>
      <rect width="24" height="24" fill="#fff" />
      <g transform="rotate(-33.7 12 12)">
        <path d="M7 12a5 5 0 0 1 10 0Z" fill="#CD2E3A" />
        <path d="M7 12a5 5 0 0 0 10 0Z" fill="#0047A0" />
        <circle cx="9.5" cy="12" r="2.5" fill="#CD2E3A" />
        <circle cx="14.5" cy="12" r="2.5" fill="#0047A0" />
      </g>
      <g stroke="#000" strokeWidth="0.9">
        <path d="M3.6 6.9 5.8 5.4M4.1 7.7 6.3 6.2M4.6 8.5 6.8 7" />
        <path d="M17.2 17 19.4 15.5M17.7 17.8 19.9 16.3M18.2 18.6 20.4 17.1" />
        <path d="M17.2 7 19.4 8.5M16.7 7.8 18.9 9.3M16.2 8.6 18.4 10.1" />
        <path d="M5.6 15 7.8 16.5M5.1 15.8 7.3 17.3M4.6 16.6 6.8 18.1" />
      </g>
    </>
  ),
  th: (
    <>
      <rect width="24" height="24" fill="#A51931" />
      <rect y="4" width="24" height="16" fill="#F4F5F8" />
      <rect y="8" width="24" height="8" fill="#2D2A4A" />
    </>
  ),
  zh: (
    <>
      <rect width="24" height="24" fill="#DE2910" />
      <path
        d="m7.5 4.2 1.2 3.6h3.8l-3.1 2.2 1.2 3.6-3.1-2.2-3.1 2.2 1.2-3.6-3.1-2.2h3.8Z"
        fill="#FFDE00"
      />
      <g fill="#FFDE00">
        <circle cx="13.2" cy="4.6" r="0.9" />
        <circle cx="15.2" cy="6.9" r="0.9" />
        <circle cx="15.2" cy="10" r="0.9" />
        <circle cx="13.2" cy="12.3" r="0.9" />
      </g>
    </>
  ),
  ja: (
    <>
      <rect width="24" height="24" fill="#fff" />
      <circle cx="12" cy="12" r="5.2" fill="#BC002D" />
    </>
  ),
};

export function Flag({ code, className }: { code: LanguageCode; className?: string }) {
  const clipId = `flag-clip-${useId()}`;
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <clipPath id={clipId}>
        <circle cx="12" cy="12" r="12" />
      </clipPath>
      <g clipPath={`url(#${clipId})`}>{FLAGS[code]}</g>
    </svg>
  );
}
