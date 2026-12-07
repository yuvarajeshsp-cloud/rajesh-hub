// GSTR-1 JSON for the GST portal's offline tool, from plain invoice and note rows.
// Ported from gst-billing-software (DiceCodes, MIT, see NOTICE.md): src/utils/gstr1Json.js, which was
// checked against the files India Compliance produces and the portal accepts. Kept here free of any one
// app's bill shape: the app turns its own records into the rows below.
//
// Covered: b2b, b2cl, b2cs, cdnr, cdnur (B2C large), hsn (one list before May 2025, B2B / B2C lists from
// May 2025), doc_issue. Not covered (none of our apps make them): exports, nil-rated table, e-commerce.

export interface TaxItem {
  /** GST rate, e.g. 18 */
  rt: number
  txval: number
  iamt: number
  camt: number
  samt: number
  csamt?: number
}

export interface Gstr1Invoice {
  inum: string
  /** Invoice date: Date, "YYYY-MM-DD" or ISO timestamp */
  idt: string | Date
  /** Invoice value including tax */
  val: number
  /** Place of supply, two-digit state code */
  pos: string
  /** Buyer GSTIN for B2B; empty for B2C */
  ctin?: string | null
  items: TaxItem[]
  /** Reverse charge, normally false */
  rcm?: boolean
}

export interface Gstr1Note {
  nt_num: string
  nt_dt: string | Date
  /** C = credit note, D = debit note */
  ntty: "C" | "D"
  val: number
  pos: string
  ctin?: string | null
  items: TaxItem[]
}

export interface HsnRow {
  b2b: boolean
  hsn_sc: string
  desc: string
  /** Unit quantity code, e.g. NOS */
  uqc: string
  qty: number
  rt: number
  txval: number
  iamt: number
  camt: number
  samt: number
  csamt?: number
}

export interface DocSeries {
  /** 1 invoices, 5 credit notes, 12 delivery challans */
  nature: 1 | 5 | 12
  from: string
  to: string
  total: number
  cancelled: number
}

const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100
export const HSN_DESC_MAX = 30
/** B2C invoices above this, inter-state, go in b2cl (₹1,00,000 from 1 Aug 2024; ₹2,50,000 before). */
export const B2CL_LIMIT = 100000

export function portalDate(d: string | Date): string {
  const x = typeof d === "string" ? new Date(d.length === 10 ? `${d}T00:00:00` : d) : d
  return `${String(x.getDate()).padStart(2, "0")}-${String(x.getMonth() + 1).padStart(2, "0")}-${x.getFullYear()}`
}

/** fp, the return period, is MMYYYY. */
export const hsnSplitFrom = (fp: string) => Number(fp.slice(2)) * 100 + Number(fp.slice(0, 2)) >= 202505

/** The portal rejects blank values: drop '', null, undefined, empty lists and objects at every level. 0 stays. */
export function stripEmpty<T>(value: T): T | undefined {
  if (Array.isArray(value)) {
    const list = value.map(stripEmpty).filter((v) => v !== undefined)
    return (list.length ? list : undefined) as T | undefined
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) {
      const s = stripEmpty(v)
      if (s !== undefined) out[k] = s
    }
    return (Object.keys(out).length ? out : undefined) as T | undefined
  }
  return (value === "" || value === null || value === undefined ? undefined : value) as T | undefined
}

/** One item per rate, numbered, as the portal wants them. */
function itemsByRate(items: TaxItem[]) {
  const by = new Map<number, TaxItem>()
  for (const i of items) {
    const m = by.get(i.rt) ?? { rt: i.rt, txval: 0, iamt: 0, camt: 0, samt: 0, csamt: 0 }
    m.txval += i.txval; m.iamt += i.iamt; m.camt += i.camt; m.samt += i.samt; m.csamt = (m.csamt ?? 0) + (i.csamt ?? 0)
    by.set(i.rt, m)
  }
  return [...by.values()].map((d, n) => ({
    num: n + 1,
    itm_det: { rt: d.rt, txval: r2(d.txval), iamt: r2(d.iamt), camt: r2(d.camt), samt: r2(d.samt), csamt: r2(d.csamt ?? 0) },
  }))
}

const isInter = (pos: string, sellerState: string) => pos !== sellerState

export function hsnTable(rows: HsnRow[], fp: string) {
  const clean = (r: HsnRow, i: number) => {
    const { b2b: _b2b, ...row } = r
    return { num: i + 1, ...row, csamt: r2(row.csamt ?? 0), desc: String(row.desc || "").trim().slice(0, HSN_DESC_MAX).trim() }
  }
  if (!hsnSplitFrom(fp)) {
    const merged = new Map<string, HsnRow>()
    for (const r of rows) {
      const k = `${r.hsn_sc}|${r.rt}|${r.uqc}`
      const m = merged.get(k)
      if (!m) merged.set(k, { ...r, b2b: false })
      else { m.qty += r.qty; m.txval += r.txval; m.iamt += r.iamt; m.camt += r.camt; m.samt += r.samt; m.csamt = (m.csamt ?? 0) + (r.csamt ?? 0) }
    }
    return { data: [...merged.values()].map(clean) }
  }
  return { hsn_b2b: rows.filter((r) => r.b2b).map(clean), hsn_b2c: rows.filter((r) => !r.b2b).map(clean) }
}

export function docIssue(series: DocSeries[]) {
  const by = new Map<number, DocSeries[]>()
  for (const s of series) by.set(s.nature, [...(by.get(s.nature) ?? []), s])
  return {
    doc_det: [...by].map(([nature, list]) => ({
      doc_num: nature,
      docs: list.map((d, i) => ({ num: i + 1, from: d.from, to: d.to, totnum: d.total, cancel: d.cancelled, net_issue: d.total - d.cancelled })),
    })),
  }
}

export interface Gstr1Input {
  gstin: string
  /** MMYYYY */
  fp: string
  invoices: Gstr1Invoice[]
  notes: Gstr1Note[]
  hsn: HsnRow[]
  docs: DocSeries[]
}

/** The whole GSTR-1 file. Invoices with a buyer GSTIN go to b2b; the rest to b2cl or b2cs. */
export function buildGstr1({ gstin, fp, invoices, notes, hsn, docs }: Gstr1Input) {
  const seller = gstin.slice(0, 2)
  const b2bBy = new Map<string, unknown[]>()
  const b2clBy = new Map<string, unknown[]>()
  const b2cs = new Map<string, { sply_ty: string; pos: string; typ: string; rt: number; txval: number; iamt: number; camt: number; samt: number; csamt: number }>()

  for (const inv of invoices) {
    if (inv.ctin) {
      const list = b2bBy.get(inv.ctin) ?? []
      list.push({ inum: inv.inum, idt: portalDate(inv.idt), val: r2(inv.val), pos: inv.pos, rchrg: inv.rcm ? "Y" : "N", inv_typ: "R", itms: itemsByRate(inv.items) })
      b2bBy.set(inv.ctin, list)
    } else if (isInter(inv.pos, seller) && inv.val > B2CL_LIMIT) {
      const list = b2clBy.get(inv.pos) ?? []
      list.push({ inum: inv.inum, idt: portalDate(inv.idt), val: r2(inv.val), itms: itemsByRate(inv.items).map((x) => ({ num: x.num, itm_det: { rt: x.itm_det.rt, txval: x.itm_det.txval, iamt: x.itm_det.iamt, csamt: x.itm_det.csamt } })) })
      b2clBy.set(inv.pos, list)
    } else {
      for (const i of inv.items) addB2cs(b2cs, inv.pos, seller, i, 1)
    }
  }

  const cdnrBy = new Map<string, unknown[]>()
  const cdnur: unknown[] = []
  for (const n of notes) {
    const nt = { ntty: n.ntty, nt_num: n.nt_num, nt_dt: portalDate(n.nt_dt), val: r2(n.val), pos: n.pos, rchrg: "N", inv_typ: "R", itms: itemsByRate(n.items) }
    if (n.ctin) cdnrBy.set(n.ctin, [...(cdnrBy.get(n.ctin) ?? []), nt])
    else if (isInter(n.pos, seller) && n.val > B2CL_LIMIT) cdnur.push({ ntty: n.ntty, nt_num: n.nt_num, nt_dt: portalDate(n.nt_dt), val: r2(n.val), typ: "B2CL", pos: n.pos, itms: nt.itms })
    // A small B2C credit note reduces its b2cs row (the portal nets them there).
    else for (const i of n.items) addB2cs(b2cs, n.pos, seller, i, n.ntty === "C" ? -1 : 1)
  }

  const file = {
    gstin, fp, version: "GST3.2.2", hash: "hash",
    b2b: [...b2bBy].map(([ctin, inv]) => ({ ctin, inv })),
    b2cl: [...b2clBy].map(([pos, inv]) => ({ pos, inv })),
    b2cs: [...b2cs.values()].map((r) => ({ ...r, txval: r2(r.txval), iamt: r2(r.iamt), camt: r2(r.camt), samt: r2(r.samt), csamt: r2(r.csamt) })).filter((r) => r.txval !== 0),
    cdnr: [...cdnrBy].map(([ctin, nt]) => ({ ctin, nt })),
    cdnur,
    hsn: hsnTable(hsn.map((r) => ({ ...r, qty: r2(r.qty), txval: r2(r.txval), iamt: r2(r.iamt), camt: r2(r.camt), samt: r2(r.samt) })), fp),
    doc_issue: docIssue(docs),
  }
  return stripEmpty(file) ?? { gstin, fp }
}

function addB2cs(map: Map<string, { sply_ty: string; pos: string; typ: string; rt: number; txval: number; iamt: number; camt: number; samt: number; csamt: number }>, pos: string, seller: string, i: TaxItem, sign: 1 | -1) {
  const sply_ty = isInter(pos, seller) ? "INTER" : "INTRA"
  const k = `${sply_ty}|${pos}|${i.rt}`
  const r = map.get(k) ?? { sply_ty, pos, typ: "OE", rt: i.rt, txval: 0, iamt: 0, camt: 0, samt: 0, csamt: 0 }
  r.txval += sign * i.txval; r.iamt += sign * i.iamt; r.camt += sign * i.camt; r.samt += sign * i.samt; r.csamt += sign * (i.csamt ?? 0)
  map.set(k, r)
}
