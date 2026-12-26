import { useEffect, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = `${workerUrl}?v=2`;

export function usePdfDocument(pdfBytes: Uint8Array | null) {
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!pdfBytes) {
      setPdfDoc(null);
      return;
    }

    let cancelled = false;
    let loadedTask: pdfjsLib.PDFDocumentLoadingTask | null = null;

    async function load() {
      try {
        setError(null);
        // Pass a cloned copy so worker buffer transfer never detaches store bytes
        const copy = pdfBytes!.slice();
        loadedTask = pdfjsLib.getDocument({ data: copy });
        const doc = await loadedTask.promise;
        if (!cancelled) {
          setPdfDoc(doc);
        } else {
          await doc.destroy();
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to parse PDF for rendering');
          setPdfDoc(null);
        }
      }
    }

    void load();

    return () => {
      cancelled = true;
      if (loadedTask) {
        void loadedTask.destroy();
      }
    };
  }, [pdfBytes]);

  return { pdfDoc, error };
}
