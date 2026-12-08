/** Times are shown in Dubai, money in AED. */
export const when = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Dubai",
});

export const aed = (fils: number) =>
  `AED ${(fils / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}`;
