/**
 * Coordinate transformation layer mapping between PDF space (72 DPI points, top-left origin
 * matching PyMuPDF page.rect and PDF.js viewport at scale=1) and screen/canvas pixels.
 */

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface AlignmentGuide {
  orientation: 'vertical' | 'horizontal';
  position: number; // PDF points
}

export function bboxToRect(bbox: [number, number, number, number]): Rect {
  const [x0, y0, x1, y1] = bbox;
  return {
    x: Math.min(x0, x1),
    y: Math.min(y0, y1),
    width: Math.max(1, Math.abs(x1 - x0)),
    height: Math.max(1, Math.abs(y1 - y0)),
  };
}

export function rectToBbox(rect: Rect): [number, number, number, number] {
  return [rect.x, rect.y, rect.x + rect.width, rect.y + rect.height];
}

export function pdfToScreen(value: number, zoom: number): number {
  return value * zoom;
}

export function screenToPdf(value: number, zoom: number): number {
  return zoom > 0 ? value / zoom : value;
}

export function pdfToScreenRect(rect: Rect, zoom: number): Rect {
  return {
    x: rect.x * zoom,
    y: rect.y * zoom,
    width: rect.width * zoom,
    height: rect.height * zoom,
  };
}

export function screenToPdfRect(rect: Rect, zoom: number): Rect {
  const z = zoom > 0 ? zoom : 1;
  return {
    x: rect.x / z,
    y: rect.y / z,
    width: rect.width / z,
    height: rect.height / z,
  };
}

export function snapValue(value: number, gridSize: number, enabled: boolean): number {
  if (!enabled || gridSize <= 0) return value;
  return Math.round(value / gridSize) * gridSize;
}

export function clampRectToPage(rect: Rect, pageWidth: number, pageHeight: number): Rect {
  const width = Math.min(Math.max(4, rect.width), pageWidth);
  const height = Math.min(Math.max(4, rect.height), pageHeight);
  const x = Math.max(0, Math.min(rect.x, pageWidth - width));
  const y = Math.max(0, Math.min(rect.y, pageHeight - height));
  return { x, y, width, height };
}

export function computeAlignmentGuides(
  active: Rect,
  siblings: Rect[],
  pageWidth: number,
  pageHeight: number,
  thresholdPt = 5
): { snappedX: number; snappedY: number; guides: AlignmentGuide[] } {
  let snappedX = active.x;
  let snappedY = active.y;
  const guides: AlignmentGuide[] = [];

  const activeCx = active.x + active.width / 2;
  const activeRight = active.x + active.width;
  const activeCy = active.y + active.height / 2;
  const activeBottom = active.y + active.height;

  const vTargets = [pageWidth / 2];
  const hTargets = [pageHeight / 2];

  for (const sib of siblings) {
    vTargets.push(sib.x, sib.x + sib.width / 2, sib.x + sib.width);
    hTargets.push(sib.y, sib.y + sib.height / 2, sib.y + sib.height);
  }

  for (const tx of vTargets) {
    if (Math.abs(active.x - tx) <= thresholdPt) {
      snappedX = tx;
      guides.push({ orientation: 'vertical', position: tx });
      break;
    }
    if (Math.abs(activeCx - tx) <= thresholdPt) {
      snappedX = tx - active.width / 2;
      guides.push({ orientation: 'vertical', position: tx });
      break;
    }
    if (Math.abs(activeRight - tx) <= thresholdPt) {
      snappedX = tx - active.width;
      guides.push({ orientation: 'vertical', position: tx });
      break;
    }
  }

  for (const ty of hTargets) {
    if (Math.abs(active.y - ty) <= thresholdPt) {
      snappedY = ty;
      guides.push({ orientation: 'horizontal', position: ty });
      break;
    }
    if (Math.abs(activeCy - ty) <= thresholdPt) {
      snappedY = ty - active.height / 2;
      guides.push({ orientation: 'horizontal', position: ty });
      break;
    }
    if (Math.abs(activeBottom - ty) <= thresholdPt) {
      snappedY = ty - active.height;
      guides.push({ orientation: 'horizontal', position: ty });
      break;
    }
  }

  return { snappedX, snappedY, guides };
}
