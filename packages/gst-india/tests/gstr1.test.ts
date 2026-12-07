// Shapes follow DiceCodes' scripts/gstr1-json-test.mjs (the portal-accepted India Compliance format).
import assert from "node:assert/strict"
import { test } from "node:test"
import { buildGstr1, hsnSplitFrom, portalDate, stripEmpty } from "../src/index"

const item = (rt: number, txval: number, inter = false) => {
  const tax = Math.round(txval * rt) / 100
  return inter ? { rt, txval, iamt: tax, camt: 0, samt: 0 } : { rt, txval, iamt: 0, camt: tax / 2, samt: tax / 2 }
}

test("portal date and HSN split month", () => {
  assert.equal(portalDate("2026-12-05"), "05-12-2026")
  assert.equal(hsnSplitFrom("042025"), false)
  assert.equal(hsnSplitFrom("052025"), true)
})

test("stripEmpty keeps zero, drops blanks", () => {
  assert.deepEqual(stripEmpty({ a: 0, b: "", c: [], d: { e: null }, f: [1] }), { a: 0, f: [1] })
})

test("b2b, b2cs, b2cl, credit notes and HSN lists", () => {
  const file = buildGstr1({
    gstin: "33AAAAA0000A1Z5", fp: "122026",
    invoices: [
      { inum: "SHOP1-GST-0001", idt: "2026-12-05", val: 11800, pos: "33", ctin: "33KLMNO9012P1Z8", items: [item(18, 10000)] },
      { inum: "SHOP1-GST-0002", idt: "2026-12-05", val: 1180, pos: "33", items: [item(18, 1000)] },
      { inum: "SHOP1-GST-0003", idt: "2026-12-06", val: 236000, pos: "29", items: [item(18, 200000, true)] },
    ],
    notes: [{ nt_num: "SHOP1-GST-CN0001", nt_dt: "2026-12-07", ntty: "C", val: 590, pos: "33", items: [item(18, 500)] }],
    hsn: [
      { b2b: true, hsn_sc: "8517", desc: "Mobile phones", uqc: "NOS", qty: 1, rt: 18, txval: 10000, iamt: 0, camt: 900, samt: 900 },
      { b2b: false, hsn_sc: "8517", desc: "Mobile phones", uqc: "NOS", qty: 2, rt: 18, txval: 200500, iamt: 36000, camt: 45, samt: 45 },
    ],
    docs: [{ nature: 1, from: "SHOP1-GST-0001", to: "SHOP1-GST-0003", total: 3, cancelled: 0 }],
  }) as Record<string, any>
  assert.equal(file.b2b[0].ctin, "33KLMNO9012P1Z8")
  assert.equal(file.b2b[0].inv[0].idt, "05-12-2026")
  assert.deepEqual(file.b2b[0].inv[0].itms[0].itm_det, { rt: 18, txval: 10000, iamt: 0, camt: 900, samt: 900, csamt: 0 })
  assert.equal(file.b2cl[0].pos, "29", "inter-state B2C above ₹1 lakh")
  assert.equal(file.b2cs.length, 1)
  assert.equal(file.b2cs[0].txval, 500, "small B2C sale net of its credit note")
  assert.equal(file.hsn.hsn_b2b.length, 1)
  assert.equal(file.hsn.hsn_b2c[0].num, 1)
  assert.equal(file.doc_issue.doc_det[0].docs[0].net_issue, 3)
  assert.equal(file.cdnr, undefined, "empty tables are left out")
})
