// Amount in words, Indian style (lakh, crore), and money formatting
// (ported from DiceCodes Free GST Billing Software, MIT; see NOTICE.md).

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve",
  "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"]
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"]

const twoDigits = (n: number) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ""}`)

function indian(n: number): string {
  const parts: string[] = []
  const crore = Math.floor(n / 10_000_000)
  n -= crore * 10_000_000
  const lakh = Math.floor(n / 100_000)
  n -= lakh * 100_000
  const thousand = Math.floor(n / 1000)
  n -= thousand * 1000
  const hundred = Math.floor(n / 100)
  n -= hundred * 100
  if (crore > 99) parts.push(`${indian(crore)} Crore`)
  else if (crore > 0) parts.push(`${twoDigits(crore)} Crore`)
  if (lakh > 0) parts.push(`${twoDigits(lakh)} Lakh`)
  if (thousand > 0) parts.push(`${twoDigits(thousand)} Thousand`)
  if (hundred > 0) parts.push(`${twoDigits(hundred)} Hundred`)
  if (n > 0) parts.push(`${parts.length ? "and " : ""}${twoDigits(n)}`)
  return parts.join(" ")
}

/** 1234.5 -> "One Thousand Two Hundred and Thirty Four Rupees and Fifty Paise Only" */
export function amountInWords(amount: number): string {
  const value = Math.round(Math.abs(Number(amount) || 0) * 100) / 100
  const rupees = Math.floor(value)
  const paise = Math.round((value - rupees) * 100)
  if (rupees === 0 && paise === 0) return "Zero Rupees Only"
  let out = rupees > 0 ? `${indian(rupees)} Rupees` : ""
  if (paise > 0) out += `${out ? " and " : ""}${indian(paise)} Paise`
  return `${out} Only`.replace(/\s+/g, " ")
}

/** ₹1,23,456.00 (Indian grouping). */
export function formatInr(amount: number, decimals = 2): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency", currency: "INR", minimumFractionDigits: decimals, maximumFractionDigits: decimals,
  }).format(Number(amount) || 0)
}
