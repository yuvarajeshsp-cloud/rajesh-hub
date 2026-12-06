// Cases from DiceCodes' scripts/barcode-test.mjs and xlsx-read-test.mjs.
import assert from "node:assert/strict"
import { test } from "node:test"
import { barcodeProblem, code128Modules, code128Values, codeFitsLabel, labelSheetHtml } from "../src/barcode"
import { excelSerialToIso, readCsv } from "../src/xlsx-read"

test("Code 128 values and checksums", () => {
  assert.deepEqual(code128Values("PJJ123C"), [104, 48, 42, 42, 17, 18, 19, 35, 55, 106])
  assert.deepEqual(code128Values("20000001"), [105, 20, 0, 0, 1, 26, 106])
  assert.deepEqual(code128Values("AB12345"), [104, 33, 34, 17, 99, 23, 45, 7, 106])
  assert.deepEqual(code128Values("12345678ABC"), [105, 12, 34, 56, 78, 100, 33, 34, 35, 27, 106])
  assert.equal(code128Modules("A"), "11010010000" + "10100011000" + "10001011000" + "1100011101011")
  assert.throws(() => code128Values("₹10"))
})

test("barcode rules and labels", () => {
  assert.equal(barcodeProblem("CL-PH-01842"), "")
  assert.match(barcodeProblem("x".repeat(30)), /up to/)
  assert.equal(codeFitsLabel("CL-PH-01842", "roll-50x25"), true)
  const html = labelSheetHtml([{ code: "CL-PH-01842", name: "Galaxy A35 5G", price: "₹29,900", extra: ["IMEI 352901234510001"] }], "roll-50x25")
  assert.match(html, /<svg/)
  assert.match(html, /IMEI 352901234510001/)
})

test("spreadsheet reading helpers", () => {
  assert.equal(excelSerialToIso(45658), "2025-01-01")
  assert.deepEqual(readCsv('a,"b, c","d ""q"""\r\n1,2,3\n'), [["a", "b, c", 'd "q"'], ["1", "2", "3"]])
})
