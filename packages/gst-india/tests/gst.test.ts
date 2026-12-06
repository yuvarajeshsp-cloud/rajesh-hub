// Cases follow DiceCodes' own tests (scripts/tax-test.mjs) where they exist.
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  amountInWords, autoFillRate, cleanGstin, decodeGstin, financialYear, getStateCode, gstinChecksumOk,
  gstinProblem, isInterstate, isUnionTerritoryWithoutLegislature, priceFromMarkup, returnPeriod, splitTax,
  stateNameForCode, suggestGstRate,
} from "../src/index"

test("GSTIN checksum", () => {
  assert.equal(gstinChecksumOk("27AAPFU0939F1ZV"), true)
  assert.equal(gstinChecksumOk("27AAPFU0939F1ZW"), false, "wrong last character")
  assert.equal(gstinChecksumOk("72AAPFU0939F1ZV"), false, "transposed state digits")
  assert.equal(gstinChecksumOk("27AAPFU9039F1ZV"), false, "transposed PAN digits")
  assert.equal(gstinProblem(""), "")
  assert.match(gstinProblem("27AAPFU0939F1ZW"), /typing mistake/)
  assert.equal(cleanGstin(" 27aapfu0939f1zv​"), "27AAPFU0939F1ZV")
})

test("GSTIN decode", () => {
  const d = decodeGstin("27AAPFU0939F1ZV")!
  assert.equal(d.state, "Maharashtra")
  assert.equal(d.pan, "AAPFU0939F")
  assert.equal(d.entityType, "Firm / LLP")
  assert.equal(d.taxpayerType, "Regular")
})

test("state codes", () => {
  assert.equal(getStateCode("Tamil Nadu"), "33")
  assert.equal(getStateCode("tamil nadu"), "33")
  assert.equal(getStateCode("33ABCDE1234F1Z5"), "33")
  assert.equal(getStateCode("28AAAAA0000A1Z5"), "37", "old Andhra Pradesh code")
  assert.equal(stateNameForCode("33"), "Tamil Nadu")
  assert.equal(isInterstate("Tamil Nadu", "Karnataka"), true)
  assert.equal(isInterstate("33", "Tamil Nadu"), false)
  assert.equal(isInterstate("33", ""), null)
  assert.equal(isUnionTerritoryWithoutLegislature("04"), true, "Chandigarh")
  assert.equal(isUnionTerritoryWithoutLegislature("07"), false, "Delhi has a legislature")
})

test("tax split, GST-inclusive price", () => {
  const s = splitTax({ amount: 29900, ratePct: 18 })
  assert.equal(s.taxable, 25338.98)
  assert.equal(Math.round((s.cgst + s.sgst) * 100) / 100, 4561.02)
  assert.equal(s.igst, 0)
  const i = splitTax({ amount: 29900, ratePct: 18, interstate: true })
  assert.equal(i.igst, 4561.02)
  const ut = splitTax({ amount: 1180, ratePct: 18, intraUT: true })
  assert.equal(ut.sgst, 0)
  assert.equal(ut.utgst, 90)
  // An odd paisa: both halves round the half paisa up, consistently.
  const odd = splitTax({ amount: 0.01, ratePct: 18, inclusive: false })
  assert.equal(Math.round(odd.cgst * 100) / 100, 0)
})

test("price from markup", () => {
  assert.equal(priceFromMarkup(26000, 15), 29900)
  assert.equal(priceFromMarkup(26000, 5), 27300)
})

test("HSN hints", () => {
  assert.equal(autoFillRate("8517"), 18)
  assert.equal(autoFillRate("85171300"), 18, "longest prefix")
  assert.equal(autoFillRate("2202"), null, "two rates: hint only")
  assert.equal(suggestGstRate("12"), null)
})

test("amount in words", () => {
  assert.equal(amountInWords(0), "Zero Rupees Only")
  assert.equal(amountInWords(29900), "Twenty Nine Thousand Nine Hundred Rupees Only")
  assert.equal(amountInWords(1234.5), "One Thousand Two Hundred and Thirty Four Rupees and Fifty Paise Only")
  assert.equal(amountInWords(1_50_00_00_000), "One Hundred and Fifty Crore Rupees Only")
})

test("financial year and return period", () => {
  assert.equal(financialYear("2026-12-06"), "2026-27")
  assert.equal(financialYear("2027-03-31"), "2026-27")
  assert.equal(financialYear("2027-04-01"), "2027-28")
  assert.equal(returnPeriod("2026-12-06"), "122026")
})
