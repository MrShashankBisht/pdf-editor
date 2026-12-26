import { describe, expect, it } from 'vitest';
import {
  bboxToRect,
  clampRectToPage,
  computeAlignmentGuides,
  pdfToScreenRect,
  rectToBbox,
  screenToPdfRect,
  snapValue,
} from '../src/utils/coordinates';

describe('coordinate transformations', () => {
  it('converts bbox to rect and back accurately', () => {
    const rect = bboxToRect([100, 50, 250, 120]);
    expect(rect).toEqual({ x: 100, y: 50, width: 150, height: 70 });
    expect(rectToBbox(rect)).toEqual([100, 50, 250, 120]);
  });

  it('scales between PDF points and screen pixels reversibly', () => {
    const pdfRect = { x: 72, y: 144, width: 200, height: 80 };
    const screen = pdfToScreenRect(pdfRect, 1.5);
    expect(screen).toEqual({ x: 108, y: 216, width: 300, height: 120 });
    expect(screenToPdfRect(screen, 1.5)).toEqual(pdfRect);
  });

  it('snaps values to grid when enabled', () => {
    expect(snapValue(23, 10, true)).toBe(20);
    expect(snapValue(27, 10, true)).toBe(30);
    expect(snapValue(23, 10, false)).toBe(23);
  });

  it('clamps object rect within page bounds', () => {
    const clamped = clampRectToPage({ x: -20, y: 810, width: 100, height: 60 }, 595, 842);
    expect(clamped.x).toBe(0);
    expect(clamped.y).toBe(782);
  });

  it('computes center alignment guides against page and siblings', () => {
    const res = computeAlignmentGuides(
      { x: 249, y: 100, width: 100, height: 40 },
      [],
      600,
      800,
      5
    );
    expect(res.snappedX).toBe(250);
    expect(res.guides.some((g) => g.orientation === 'vertical' && g.position === 300)).toBe(true);
  });
});
