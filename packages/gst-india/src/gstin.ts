// GSTIN: clean, check (with the real checksum) and decode
// (ported from DiceCodes Free GST Billing Software, MIT; see NOTICE.md).
//
//   33 ABCDE1234F 1 Z 5
//   |  |          | | +- check character over the first 14
//   |  |          | +--- Z regular taxpayer (D TDS deductor, C TCS collector)
//   |  |          +----- which registration of that PAN in that state
//   |  +---------------- PAN; its 4th letter is the kind of entity
//   +------------------- state code

import { stateNameForCode } from "./states"

const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"
const FORMAT = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z][A-Z][0-9A-Z]$/

const ENTITY: Readonly<Record<string, string>> = {
  P: "Individual", C: "Company", F: "Firm / LLP", H: "HUF", A: "Association of persons",
  T: "Trust", B: "Body of individuals", L: "Local authority", J: "Artificial juridical person", G: "Government",
}
const TAXPAYER: Readonly<Record<string, string>> = { Z: "Regular", D: "TDS deductor", C: "TCS collector" }

/** A GSTIN pasted with spaces or invisible characters: keep only 0-9 A-Z when that leaves 15 characters. */
export function cleanGstin(value: string | null | undefined): string {
  const raw = String(value ?? "")
  const tight = raw.toUpperCase().replace(/[^0-9A-Z]/g, "")
  return tight.length === 15 ? tight : raw.trim()
}

export function gstinFormatOk(value: string | null | undefined): boolean {
  return FORMAT.test(String(value ?? "").trim().toUpperCase())
}

/** The check character the first 14 characters call for (Luhn mod 36). */
export function gstinCheckChar(first14: string): string {
  const s = first14.toUpperCase()
  let sum = 0
  for (let i = 0; i < 14; i += 1) {
    const product = CHARS.indexOf(s[i]) * (i % 2 ? 2 : 1)
    sum += Math.floor(product / 36) + (product % 36)
  }
  return CHARS[(36 - (sum % 36)) % 36]
}

/** Format and checksum. A single mistyped or swapped character fails. */
export function gstinChecksumOk(value: string | null | undefined): boolean {
  const g = String(value ?? "").trim().toUpperCase()
  return FORMAT.test(g) && gstinCheckChar(g.slice(0, 14)) === g[14]
}

export interface GstinFacts {
  gstin: string
  stateCode: string
  /** null for codes that are not a state (96 foreign, 97 other territory, 99 centre). */
  state: string | null
  pan: string
  entityType: string | null
  taxpayerType: string | null
  checksumOk: boolean
}

export function decodeGstin(value: string | null | undefined): GstinFacts | null {
  const gstin = cleanGstin(value).toUpperCase()
  if (gstin.length !== 15) return null
  const pan = gstin.slice(2, 12)
  return {
    gstin,
    stateCode: gstin.slice(0, 2),
    state: stateNameForCode(gstin.slice(0, 2)),
    pan,
    entityType: ENTITY[pan[3]] ?? null,
    taxpayerType: TAXPAYER[gstin[13]] ?? null,
    checksumOk: gstinChecksumOk(gstin),
  }
}

/** Why a GSTIN cannot be saved, or "" when it can. Blank is allowed (the caller decides if it is required). */
export function gstinProblem(value: string | null | undefined): string {
  const g = cleanGstin(value).toUpperCase()
  if (!g) return ""
  if (g.length !== 15) return "A GSTIN has 15 characters"
  if (!FORMAT.test(g)) return "This is not a GSTIN (2 digits, PAN, then 3 characters)"
  if (!gstinChecksumOk(g)) return "This GSTIN has a typing mistake (its last character does not match)"
  return ""
}
