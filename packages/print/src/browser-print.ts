// Prints an HTML document through the browser's own print dialog, from a
// hidden iframe. Works with any printer the computer already has (thermal
// roll, A4 or A5): no drivers, USB or Bluetooth needed, unlike the ESC/POS
// path in printer.ts. Ported from Embroidery-Shop-Manager lib/thermal-print
// (HUB-DOC-04); the paper size, extra styles and title are options so any
// app can lay out its own receipt or slip.
//
// Import from "@rajesh-hub/print/browser-print" to avoid pulling in the
// ESC/POS and Excel code.

export type PaperSize = '58mm' | '80mm' | 'A5' | 'A4';

export interface PrintHtmlOptions {
  /** Document title: shown by the print dialog and used as the PDF file name. */
  title?: string;
  /** Default 80mm (thermal roll). */
  paper?: PaperSize;
  /** Extra CSS appended after the built-in styles. */
  css?: string;
  /** Wait before printing so images (a logo) can load. Default 300 ms. */
  delayMs?: number;
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const ROLL: Record<'58mm' | '80mm', { width: string; pad: string; font: string }> = {
  '58mm': { width: '58mm', pad: '2mm 3mm', font: '10px' },
  '80mm': { width: '80mm', pad: '3mm 4mm', font: '11px' },
};

/** Helper classes available to the body HTML: center, right, bold, muted, small, big, divider, row. */
const SHARED_CSS = `
  * { box-sizing: border-box; }
  .center { text-align: center; }
  .right { text-align: right; }
  .bold { font-weight: bold; }
  .muted { color: #444; }
  .small { font-size: 0.82em; }
  .big { font-size: 1.4em; }
  .divider { border-top: 1px dashed #000; margin: 6px 0; }
  .row { display: flex; justify-content: space-between; gap: 6px; }
  p { margin: 1px 0; }
  img { max-width: 100%; }
`;

/** The full HTML document `printHtml` prints; exposed for previews and tests. */
export function buildPrintDocument(bodyHtml: string, options: PrintHtmlOptions = {}): string {
  const paper = options.paper ?? '80mm';
  const title = escapeHtml(options.title ?? 'Print');
  const pageCss =
    paper === '58mm' || paper === '80mm'
      ? `@page { size: ${ROLL[paper].width} auto; margin: 0; }
  body { width: ${ROLL[paper].width}; margin: 0; padding: ${ROLL[paper].pad}; font-family: "Courier New", Courier, monospace; font-size: ${ROLL[paper].font}; line-height: 1.4; color: #000; }
  h1 { font-size: 1.3em; margin: 2px 0; }
  h2 { font-size: 1em; margin: 6px 0 2px; letter-spacing: 1px; }`
      : `@page { size: ${paper}; margin: 12mm; }
  body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; font-size: 12px; line-height: 1.45; color: #000; }
  h1 { font-size: 1.6em; margin: 0 0 4px; }
  h2 { font-size: 1.05em; margin: 14px 0 4px; }
  table { width: 100%; border-collapse: collapse; }
  th, td { text-align: left; padding: 5px 4px; border-bottom: 1px solid #ccc; vertical-align: top; }
  th.right, td.right { text-align: right; }`;
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>${title}</title>
<style>
  ${pageCss}
  ${SHARED_CSS}
  ${options.css ?? ''}
</style>
</head>
<body>${bodyHtml}</body>
</html>`;
}

/**
 * Renders `bodyHtml` in a hidden iframe and opens the browser's print dialog.
 * Resolves once the dialog has been asked for (browsers don't report whether
 * the person printed or cancelled).
 */
export function printHtml(bodyHtml: string, options: PrintHtmlOptions = {}): Promise<void> {
  return new Promise((resolve) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
    document.body.appendChild(frame);

    const doc = frame.contentWindow?.document;
    if (!doc) {
      frame.remove();
      resolve();
      return;
    }
    doc.open();
    doc.write(buildPrintDocument(bodyHtml, options));
    doc.close();

    // A short delay lets images and layout settle before the dialog captures the page.
    setTimeout(() => {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
      setTimeout(() => frame.remove(), 1000);
      resolve();
    }, options.delayMs ?? 300);
  });
}
