import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { clientOverlayExport, getClientPdfPageCount } from '../src/services/pdfLibClient';
import { sanitizeMarkupForPreview } from '../src/utils/svgPreview';

describe('pdfLibClient & svgPreview', () => {
  it('creates, overlays, exports, and reopens a PDF cleanly', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([595, 842]);
    const origBytes = await doc.save();

    expect(await getClientPdfPageCount(origBytes)).toBe(1);

    const exported = await clientOverlayExport(origBytes, {
      layers: [
        {
          id: 't1',
          name: 'Overlay',
          type: 'text',
          pageIndex: 0,
          x: 72,
          y: 72,
          width: 200,
          height: 30,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          zIndex: 1,
          text: 'Test Overlay',
          fontSize: 14,
          color: '#111827',
        },
      ],
      textEdits: [],
      imageEdits: [],
      redactions: [],
    });

    expect(await getClientPdfPageCount(exported)).toBe(1);
    expect(exported.length).toBeGreaterThan(origBytes.length);
  });

  it('strips scripts and event handlers from SVG preview markup', () => {
    const dirty =
      '<svg onclick="alert(1)"><script>evil()</script><circle cx="5" cy="5" r="4"/></svg>';
    const clean = sanitizeMarkupForPreview(dirty);
    expect(clean).not.toContain('<script');
    expect(clean).not.toContain('onclick');
    expect(clean).toContain('<circle');
  });
});
