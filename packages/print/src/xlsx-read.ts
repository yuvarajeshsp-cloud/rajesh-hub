// Read an .xlsx file into rows of text, without a spreadsheet library (an .xlsx is a zip of XML files).
// Ported from DiceCodes Free GST Billing Software (MIT; see packages/gst-india/NOTICE.md).
// Old binary .xls files are not read; ask for .xlsx or CSV.

import { strFromU8, unzipSync } from "fflate"

const decode = (s: string) => String(s)
  .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&amp;/g, "&")

const texts = (xml: string) =>
  [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g)].map((m) => decode(m[1] || "")).join("")
const attr = (tag: string, name: string) => (new RegExp(`\\s${name}="([^"]*)"`).exec(tag) || [])[1]
const colIndex = (ref: string) =>
  [...String(ref).replace(/\d+$/, "")].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1

/** Excel's day number (1900 system) -> YYYY-MM-DD. */
export function excelSerialToIso(n: number | string): string {
  const v = Number(n)
  if (!Number.isFinite(v) || v < 1) return ""
  return new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86_400_000).toISOString().slice(0, 10)
}

export interface XlsxSheet {
  name: string
  rows: string[][]
}

/** bytes -> sheets in workbook order. Numbers come back as Excel stores them ("15" or "3.52901234567890E+14" for long numbers typed as numbers). */
export function readXlsx(bytes: Uint8Array | ArrayBuffer): XlsxSheet[] {
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes))
  } catch {
    throw new Error("This is not an .xlsx file. In Excel, use File > Save As > Excel Workbook (.xlsx) or CSV.")
  }
  const text = (p: string) => (files[p] ? strFromU8(files[p]) : "")
  const book = text("xl/workbook.xml")
  if (!book) throw new Error("The file has no sheets.")
  const rels = Object.fromEntries(
    [...text("xl/_rels/workbook.xml.rels").matchAll(/<Relationship\b[^>]*>/g)].map(([tag]) => [attr(tag, "Id"), attr(tag, "Target")]),
  )
  const shared = [...text("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1]))
  return [...book.matchAll(/<sheet\b[^>]*>/g)].map(([tag]) => {
    const target = rels[attr(tag, "r:id") ?? ""] || ""
    const path = target.startsWith("/") ? target.slice(1) : `xl/${target}`
    const rows: string[][] = []
    for (const rm of text(path).matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
      const at = Number(attr(rm[1], "r")) - 1
      const row: string[] = []
      for (const cm of rm[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const type = attr(cm[1], "t")
        const body = cm[2] || ""
        const v = (/<v>([\s\S]*?)<\/v>/.exec(body) || [])[1]
        let value = ""
        if (type === "s") value = shared[Number(v)] ?? ""
        else if (type === "inlineStr") value = texts(body)
        else if (type === "b") value = v === "1" ? "TRUE" : "FALSE"
        else if (v !== undefined) value = decode(v)
        const ref = attr(cm[1], "r")
        const c = ref ? colIndex(ref) : row.length
        while (row.length < c) row.push("")
        row[c] = value
      }
      const r = Number.isFinite(at) && at >= rows.length ? at : rows.length
      while (rows.length < r) rows.push([])
      rows[r] = row
    }
    return { name: decode(attr(tag, "name") || ""), rows }
  })
}

/** CSV text -> rows (quotes, doubled quotes and newlines inside quotes handled). */
export function readCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ""
  let quoted = false
  const s = text.replace(/^﻿/, "")
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++ }
      else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === ",") { row.push(cell); cell = "" }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++
      row.push(cell); rows.push(row); row = []; cell = ""
    } else cell += ch
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row) }
  return rows
}
