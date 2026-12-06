// CGST / SGST / UTGST / IGST for one line
// (the rounding rule is ported from DiceCodes Free GST Billing Software, MIT; see NOTICE.md).
//
// Tax is rounded to the paisa once per line; inside a state it is then halved. An odd paisa leaves half a
// paisa: it goes UP on both halves everywhere (screen, CSV, JSON), so the halves of many lines add up the
// same way on every report instead of drifting a paisa per line between CGST and SGST.

export interface TaxSplit {
  /** Value before tax, after discount. */
  taxable: number
  cgst: number
  sgst: number
  utgst: number
  igst: number
  /** taxable + all tax */
  total: number
}

const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100

/**
 * @param amount     line value after discount (GST-inclusive when `inclusive`)
 * @param ratePct    GST rate, e.g. 18
 * @param interstate IGST when true
 * @param intraUT    a union territory without a legislature: CGST + UTGST instead of CGST + SGST
 */
export function splitTax({ amount, ratePct, inclusive = true, interstate = false, intraUT = false }: {
  amount: number
  ratePct: number
  inclusive?: boolean
  interstate?: boolean
  intraUT?: boolean
}): TaxSplit {
  const value = Math.max(0, Number(amount) || 0)
  const rate = Math.max(0, Number(ratePct) || 0)
  const taxable = inclusive && rate > 0 ? value / (1 + rate / 100) : value
  const rawTax = inclusive ? value - taxable : (taxable * rate) / 100
  const paise = Math.round(rawTax * 100)
  const tax = paise / 100
  if (interstate) {
    return { taxable: r2(taxable), cgst: 0, sgst: 0, utgst: 0, igst: tax, total: r2(taxable + tax) }
  }
  const half = paise / 200 + (paise % 2 ? 1e-7 : 0)
  return {
    taxable: r2(taxable), cgst: half, sgst: intraUT ? 0 : half, utgst: intraUT ? half : 0, igst: 0,
    total: r2(taxable + tax),
  }
}

/** Selling price from cost and markup %, rounded to the rupee. */
export function priceFromMarkup(cost: number, markupPct: number): number {
  return Math.round((Number(cost) || 0) * (1 + (Number(markupPct) || 0) / 100))
}

/** Round to the rupee and the round-off that took it there (for the bill total). */
export function roundOff(total: number): { rounded: number; roundOff: number } {
  const rounded = Math.round(Number(total) || 0)
  return { rounded, roundOff: r2(rounded - (Number(total) || 0)) }
}
