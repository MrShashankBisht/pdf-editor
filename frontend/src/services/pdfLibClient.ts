import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import type { EditorSessionPayload } from '../types/editor';

function hexToRgb(hex: string) {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return rgb(0, 0, 0);
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return rgb(r, g, b);
}

/**
 * Client-side pdf-lib helper for local PDF inspection and lightweight offline overlay export.
 * Note: Native text removal & secure redaction require the PyMuPDF backend pipeline.
 */
export async function getClientPdfPageCount(bytes: Uint8Array): Promise<number> {
  const pdfDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  return pdfDoc.getPageCount();
}

export async function clientOverlayExport(
  sourceBytes: Uint8Array,
  session: EditorSessionPayload
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(sourceBytes);
  const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const pages = pdfDoc.getPages();

  for (const layer of session.layers) {
    if (!layer.visible) continue;
    const page = pages[layer.pageIndex];
    if (!page) continue;
    const { height: pageHeight } = page.getSize();
    const pdfY = pageHeight - layer.y - layer.height;

    if (layer.type === 'text' && layer.text) {
      const size = layer.fontSize || 12;
      page.drawText(layer.text, {
        x: layer.x,
        y: pageHeight - layer.y - size,
        size,
        font: helvetica,
        color: hexToRgb(layer.color || '#111827'),
        opacity: layer.opacity,
        rotate: degrees(-layer.rotation),
      });
    } else if (layer.type === 'shape' || layer.type === 'whiteout') {
      page.drawRectangle({
        x: layer.x,
        y: pdfY,
        width: layer.width,
        height: layer.height,
        color: layer.type === 'whiteout' ? rgb(1, 1, 1) : layer.fillColor ? hexToRgb(layer.fillColor) : undefined,
        borderColor: layer.strokeColor ? hexToRgb(layer.strokeColor) : undefined,
        borderWidth: layer.strokeWidth || 0,
        opacity: layer.opacity,
      });
    }
  }

  return pdfDoc.save();
}
