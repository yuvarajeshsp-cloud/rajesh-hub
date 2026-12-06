// Code 128 barcodes drawn as SVG, and printable label sheets. No library.
// Ported from DiceCodes Free GST Billing Software (MIT; see packages/gst-india/NOTICE.md).
//
// Set B covers letters, digits and the usual signs (everything a USB scanner types); runs of 4 or more
// digits go in set C, two digits per symbol, so number codes print half as wide and scan more easily.
// Bars are drawn in whole printer dots (0.127 mm at 203 dpi), which is what keeps them scannable.

// Bar and space widths (in modules) of the 107 Code 128 symbols: values 0-105, then Stop (106).
const PATTERNS = (
  "212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 "
  + "221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 "
  + "221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 "
  + "212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 "
  + "231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 "
  + "231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 "
  + "314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 "
  + "112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 "
  + "111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 "
  + "214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 "
  + "114131 311141 411131 211412 211214 211232 2331112"
).split(" ")
const START_B = 104
const START_C = 105
const CODE_B = 100
const CODE_C = 99
const STOP = 106
const QUIET = 10 // blank modules each side

const PRINTABLE = /^[\x20-\x7e]+$/
/** What fits on a 38 mm label at a scannable bar width. */
export const BARCODE_MAX = 24

function code128Parts(s: string) {
  const parts: { set: "B" | "C"; text: string }[] = []
  const push = (set: "B" | "C", t: string) => {
    const last = parts[parts.length - 1]
    if (last && last.set === set) last.text += t
    else parts.push({ set, text: t })
  }
  let i = 0
  while (i < s.length) {
    let j = i
    while (j < s.length && s[j] >= "0" && s[j] <= "9") j++
    if (j - i >= 4) {
      if ((j - i) % 2) {
        push("B", s[i])
        i++
      }
      push("C", s.slice(i, j))
      i = j
    } else {
      const end = Math.max(j, i + 1)
      push("B", s.slice(i, end))
      i = end
    }
  }
  return parts
}

/** Symbol values: Start, data (with set switches), checksum (Start + value x position, mod 103), Stop. */
export function code128Values(text: string): number[] {
  const s = String(text ?? "")
  if (!s || !PRINTABLE.test(s)) throw new Error("Code 128 takes letters, digits and the usual signs only")
  const parts = code128Parts(s)
  const data: number[] = []
  parts.forEach((part, k) => {
    if (k > 0) data.push(part.set === "C" ? CODE_C : CODE_B)
    if (part.set === "C") for (let i = 0; i < part.text.length; i += 2) data.push(Number(part.text.slice(i, i + 2)))
    else for (const c of part.text) data.push(c.charCodeAt(0) - 32)
  })
  const start = parts[0].set === "C" ? START_C : START_B
  const check = data.reduce((sum, v, i) => sum + v * (i + 1), start) % 103
  return [start, ...data, check, STOP]
}

/** Widths of every bar and space, bar first (no quiet zones). */
export const code128Widths = (text: string) => code128Values(text).flatMap((v) => [...PATTERNS[v]].map(Number))

/** 1 (bar) / 0 (space) per module, e.g. Start B = 11010010000. */
export const code128Modules = (text: string) =>
  code128Widths(text).map((w, i) => (i % 2 === 0 ? "1" : "0").repeat(w)).join("")

/** Modules across the whole barcode, quiet zones included. */
export const code128Width = (text: string) => code128Modules(text).length + 2 * QUIET

export const PRINT_DOT_MM = 0.127
export const MIN_MODULE_MM = 0.19

/** Bar width in whole printer dots (at most 3) for this width; `fits` false when too narrow to scan. */
export function moduleWidthMm(text: string, widthMm: number) {
  const modules = code128Width(text)
  const dots = Math.min(3, Math.floor(widthMm / (modules * PRINT_DOT_MM)))
  const x = Math.round(Math.max(1, dots) * PRINT_DOT_MM * 1000) / 1000
  return { x, modules, fits: x >= MIN_MODULE_MM && modules * x <= widthMm + 1e-9 }
}

/** SVG of the bars only. With moduleMm its width is exact (never stretched across); without, it fills its box. */
export function code128Svg(text: string, moduleMm = 0): string {
  const widths = code128Widths(text)
  let x = QUIET
  let d = ""
  widths.forEach((w, i) => {
    if (i % 2 === 0) d += `M${x} 0h${w}v10h-${w}z`
    x += w
  })
  const total = x + QUIET
  const size = moduleMm > 0 ? ` width="${Math.round(total * moduleMm * 1000) / 1000}mm" height="100%"` : ""
  return `<svg xmlns="http://www.w3.org/2000/svg"${size} viewBox="0 0 ${total} 10" preserveAspectRatio="none" shape-rendering="crispEdges" aria-hidden="true"><path d="${d}" fill="#000"/></svg>`
}

/** Why a code cannot be used as a barcode, or "" when it can. */
export function barcodeProblem(code: string): string {
  const c = String(code ?? "").trim()
  if (!c) return "Enter a barcode"
  if (c.length > BARCODE_MAX) return `A barcode can be up to ${BARCODE_MAX} characters`
  if (!PRINTABLE.test(c)) return "A barcode can have English letters, digits and the usual signs only"
  return ""
}

// ---- Label sheets ----

export interface LabelLayout {
  id: string
  label: string
  cols: number
  rows: number
  /** label width and height, sheet margins and gaps, in mm */
  w: number
  h: number
  top: number
  left: number
  gapX: number
  gapY: number
  /** a thermal roll: one label per page */
  roll?: boolean
}

export const LABEL_LAYOUTS: LabelLayout[] = [
  { id: "roll-50x25", label: "Thermal roll, 50 x 25 mm (one label each)", roll: true, cols: 1, rows: 1, w: 50, h: 25, top: 0, left: 0, gapX: 0, gapY: 0 },
  { id: "roll-38x25", label: "Thermal roll, 38 x 25 mm (one label each)", roll: true, cols: 1, rows: 1, w: 38, h: 25, top: 0, left: 0, gapX: 0, gapY: 0 },
  { id: "a4-65", label: "A4 sheet, 65 labels (38 x 21 mm)", cols: 5, rows: 13, w: 38.1, h: 21.2, top: 10.7, left: 4.7, gapX: 2.5, gapY: 0 },
  { id: "a4-40", label: "A4 sheet, 40 labels (48 x 25 mm)", cols: 4, rows: 10, w: 48.5, h: 25.4, top: 21.5, left: 8, gapX: 0, gapY: 0 },
  { id: "a4-24", label: "A4 sheet, 24 labels (64 x 34 mm)", cols: 3, rows: 8, w: 64, h: 33.9, top: 12.9, left: 7, gapX: 2, gapY: 0 },
]
export const layoutById = (id: string) => LABEL_LAYOUTS.find((l) => l.id === id) ?? LABEL_LAYOUTS[0]

/** One label: optional heading (business), the name, optional price, the barcode, extra text lines under it. */
export interface LabelContent {
  code: string
  name: string
  price?: string
  heading?: string
  extra?: string[]
}

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
const labelFactor = (L: LabelLayout) => Math.min(L.h / 25, L.w / 48)

/** Width the bars can use on this layout. */
export const barsWidthMm = (layoutId: string) => {
  const L = layoutById(layoutId)
  return Math.round((L.w - 4 * labelFactor(L)) * 100) / 100
}

/** Does this code print at a scannable bar width on this layout? */
export function codeFitsLabel(code: string, layoutId: string): boolean {
  try {
    return moduleWidthMm(String(code).trim(), barsWidthMm(layoutId)).fits
  } catch {
    return false
  }
}

function labelHtml(barsMm: number, l: LabelContent) {
  let bars: string
  try {
    bars = code128Svg(l.code, moduleWidthMm(l.code, barsMm).x)
  } catch {
    bars = '<span class="bad">invalid code</span>'
  }
  return `<div class="label">${l.heading ? `<div class="biz">${esc(l.heading)}</div>` : ""}<div class="name">${esc(l.name)}</div>${l.price ? `<div class="price">${esc(l.price)}</div>` : ""}<div class="bars">${bars}</div><div class="digits">${esc(l.code)}</div>${(l.extra ?? []).map((t) => `<div class="extra">${esc(t)}</div>`).join("")}</div>`
}

/** A whole printable page: one entry per label. Sheets show on grey on screen; the printout leaves that out. */
export function labelSheetHtml(labels: LabelContent[], layoutId: string, title = "Labels"): string {
  const L = layoutById(layoutId)
  const perPage = L.cols * L.rows
  const pages: LabelContent[][] = []
  for (let i = 0; i < labels.length; i += perPage) pages.push(labels.slice(i, i + perPage))
  const pageW = L.roll ? L.w : 210
  const pageH = L.roll ? L.h : 297
  const f = labelFactor(L)
  const mm = (n: number) => `${Math.round(n * 100) / 100}mm`
  const barsMm = barsWidthMm(layoutId)
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
@page { size: ${L.roll ? `${mm(pageW)} ${mm(pageH)}` : "A4 portrait"}; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #fff; color: #000; font-family: Arial, Helvetica, sans-serif; }
.sheet { width: ${mm(pageW)}; height: ${mm(pageH)}; padding: ${mm(L.top)} 0 0 ${mm(L.left)}; display: grid; grid-template-columns: repeat(${L.cols}, ${mm(L.w)}); grid-auto-rows: ${mm(L.h)}; column-gap: ${mm(L.gapX)}; row-gap: ${mm(L.gapY)}; align-content: start; overflow: hidden; break-after: page; page-break-after: always; background: #fff; }
.sheet:last-child { break-after: auto; page-break-after: auto; }
.label { width: ${mm(L.w)}; height: ${mm(L.h)}; overflow: hidden; padding: ${mm(1 * f)} ${mm(2 * f)}; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; line-height: 1.1; }
.biz { font-size: ${mm(2 * f)}; font-weight: 700; max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.name { font-size: ${mm(2.5 * f)}; max-width: 100%; max-height: 2.25em; overflow: hidden; word-break: break-word; }
.price { font-size: ${mm(2.8 * f)}; font-weight: 700; }
.bars { width: 100%; flex: 1 1 auto; min-height: ${mm(4 * f)}; max-height: ${mm(10 * f)}; margin-top: ${mm(0.5 * f)}; display: flex; justify-content: center; align-items: stretch; }
.bars svg { display: block; flex: none; }
.bad { font-size: ${mm(2.4 * f)}; color: #b91c1c; align-self: center; }
.digits { font-family: 'Courier New', monospace; font-size: ${mm(2.3 * f)}; letter-spacing: 0.04em; }
.extra { font-family: 'Courier New', monospace; font-size: ${mm(2 * f)}; max-width: 100%; white-space: nowrap; overflow: hidden; }
@media screen {
  body { background: #e5e7eb; padding: 10px; }
  .sheet { margin: 0 auto 10px; box-shadow: 0 1px 4px rgba(0,0,0,.25); }
  .label { outline: 1px dashed #cbd5e1; outline-offset: -1px; }
}
</style></head><body>${pages.map((pg) => `<div class="sheet">${pg.map((l) => labelHtml(barsMm, l)).join("")}</div>`).join("")}</body></html>`
}

/** Opens the label sheet in a new window and starts printing (the browser's print dialog picks the printer). */
export function printLabels(labels: LabelContent[], layoutId: string, title = "Labels"): boolean {
  const win = window.open("", "_blank", "width=480,height=640")
  if (!win) return false
  win.document.open()
  win.document.write(labelSheetHtml(labels, layoutId, title))
  win.document.close()
  win.addEventListener("load", () => {
    win.focus()
    win.print()
  })
  return true
}
