// Indian states and union territories with their 2-digit GST state codes
// (ported from DiceCodes Free GST Billing Software, MIT; see NOTICE.md).

export const GST_STATE_CODES: Readonly<Record<string, string>> = {
  "Jammu and Kashmir": "01", "Himachal Pradesh": "02", "Punjab": "03", "Chandigarh": "04",
  "Uttarakhand": "05", "Haryana": "06", "Delhi": "07", "Rajasthan": "08", "Uttar Pradesh": "09",
  "Bihar": "10", "Sikkim": "11", "Arunachal Pradesh": "12", "Nagaland": "13", "Manipur": "14",
  "Mizoram": "15", "Tripura": "16", "Meghalaya": "17", "Assam": "18", "West Bengal": "19",
  "Jharkhand": "20", "Odisha": "21", "Chhattisgarh": "22", "Madhya Pradesh": "23", "Gujarat": "24",
  "Dadra and Nagar Haveli and Daman and Diu": "26", "Maharashtra": "27", "Karnataka": "29", "Goa": "30",
  "Lakshadweep": "31", "Kerala": "32", "Tamil Nadu": "33", "Puducherry": "34",
  "Andaman and Nicobar Islands": "35", "Telangana": "36", "Andhra Pradesh": "37", "Ladakh": "38",
}

/** State names in dropdown order (states, then union territories). */
export const INDIAN_STATES = Object.keys(GST_STATE_CODES).sort((a, b) => a.localeCompare(b))

// Andhra Pradesh was 28 before June 2014; Daman & Diu was 25 before the 2020 merger.
const LEGACY_STATE_CODE: Readonly<Record<string, string>> = { "28": "37", "25": "26" }

const NAME_BY_CODE: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(GST_STATE_CODES).map(([name, code]) => [code, name]),
)
const CODE_BY_LOWER: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(GST_STATE_CODES).map(([name, code]) => [name.toLowerCase(), code]),
)

export function stateNameForCode(code: string | null | undefined): string | null {
  const c = String(code ?? "").trim()
  return NAME_BY_CODE[LEGACY_STATE_CODE[c] ?? c] ?? null
}

/** 2-digit code from a state name, a 2-digit code or a GSTIN; "" when unknown. */
export function getStateCode(stateCodeOrGstin: string | null | undefined): string {
  const s = String(stateCodeOrGstin ?? "").trim()
  if (!s) return ""
  if (/^\d{2}[A-Z0-9]{13}$/i.test(s) || /^\d{2}$/.test(s)) {
    const prefix = s.slice(0, 2)
    return LEGACY_STATE_CODE[prefix] ?? prefix
  }
  const code = CODE_BY_LOWER[s.toLowerCase()] ?? ""
  return LEGACY_STATE_CODE[code] ?? code
}

// Union territories WITHOUT their own legislature charge CGST + UTGST inside the territory:
// Chandigarh, Dadra & Nagar Haveli and Daman & Diu, Lakshadweep, Andaman & Nicobar, Ladakh.
// Delhi, Puducherry and J&K have legislatures and use CGST + SGST like states.
const UTS_WITHOUT_LEGISLATURE = new Set(["04", "26", "31", "35", "38"])

export function isUnionTerritoryWithoutLegislature(stateCode: string | null | undefined): boolean {
  if (!stateCode) return false
  return UTS_WITHOUT_LEGISLATURE.has(String(stateCode).padStart(2, "0"))
}

/** Inter-state when the place of supply is in a different state from the seller. null when either is unknown. */
export function isInterstate(sellerStateOrGstin: string | null | undefined, placeOfSupply: string | null | undefined): boolean | null {
  const ours = getStateCode(sellerStateOrGstin)
  const theirs = getStateCode(placeOfSupply)
  if (!ours || !theirs) return null
  return ours !== theirs
}
