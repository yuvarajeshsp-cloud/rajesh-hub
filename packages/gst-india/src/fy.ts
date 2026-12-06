// Indian financial year (1 April to 31 March).

/** "2026-27" for any date from 1 Apr 2026 to 31 Mar 2027. */
export function financialYear(date: Date | string = new Date()): string {
  const d = typeof date === "string" ? new Date(`${date.slice(0, 10)}T00:00:00`) : date
  const y = d.getFullYear()
  const start = d.getMonth() >= 3 ? y : y - 1
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`
}

/** First and last day of a financial year label such as "2026-27", as YYYY-MM-DD. */
export function financialYearRange(label: string): { from: string; to: string } | null {
  const m = /^(\d{4})-(\d{2})$/.exec(label)
  if (!m) return null
  const start = Number(m[1])
  return { from: `${start}-04-01`, to: `${start + 1}-03-31` }
}

/** GST return period for a date: "MMYYYY" (the portal's `fp`). */
export function returnPeriod(date: Date | string = new Date()): string {
  const d = typeof date === "string" ? new Date(`${date.slice(0, 10)}T00:00:00`) : date
  return `${String(d.getMonth() + 1).padStart(2, "0")}${d.getFullYear()}`
}
