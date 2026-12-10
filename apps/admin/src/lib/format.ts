/** Dirhams short enough for a calendar cell: 322 or 322.50. */
export const shortAed = (fils: number) =>
  (fils / 100).toLocaleString("en-US", { minimumFractionDigits: fils % 100 ? 2 : 0 });

/** Times are shown in Dubai. */
export const when = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Dubai",
});
