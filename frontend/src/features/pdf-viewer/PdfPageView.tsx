import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Lock } from 'lucide-react';
import { useEditorStore } from '../../stores/editorStore';
import type { ImageInfo, LayerItem, PageInspection, TextBlockInfo } from '../../types/editor';
import {
  bboxToRect,
  clampRectToPage,
  computeAlignmentGuides,
  pdfToScreenRect,
  snapValue,
  type AlignmentGuide,
  type Rect,
} from '../../utils/coordinates';
import { OverlayRenderer } from './OverlayRenderer';

interface PdfPageViewProps {
  pdfDoc: PDFDocumentProxy;
  pageIndex: number;
  pageInfo?: PageInspection;
  onContextMenuObject: (e: React.MouseEvent, id: string) => void;
  onSelectExistingImage: (img: ImageInfo) => void;
}

type DragState =
  | {
      kind: 'move';
      id: string;
      targetType: 'layer' | 'textEdit' | 'redaction';
      startClientX: number;
      startClientY: number;
      origRect: Rect;
    }
  | {
      kind: 'resize';
      id: string;
      targetType: 'layer' | 'textEdit' | 'redaction';
      handle: 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w';
      startClientX: number;
      startClientY: number;
      origRect: Rect;
      maintainAspect?: boolean;
    }
  | {
      kind: 'rotate';
      id: string;
      centerX: number;
      centerY: number;
    }
  | {
      kind: 'create';
      startX: number;
      startY: number;
      currentX: number;
      currentY: number;
    }
  | {
      kind: 'freehand';
      points: [number, number][];
    };

export function PdfPageView({
  pdfDoc,
  pageIndex,
  pageInfo,
  onContextMenuObject,
  onSelectExistingImage,
}: PdfPageViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isNearViewport, setIsNearViewport] = useState(pageIndex < 2);
  const [pageDim, setPageDim] = useState<{ w: number; h: number }>({
    w: pageInfo?.width || 595,
    h: pageInfo?.height || 842,
  });
  const [drag, setDrag] = useState<DragState | null>(null);
  const [guides, setGuides] = useState<AlignmentGuide[]>([]);
  const [inlineEditingId, setInlineEditingId] = useState<string | null>(null);

  const zoom = useEditorStore((s) => s.zoom);
  const activeTool = useEditorStore((s) => s.activeTool);
  const activeShapeKind = useEditorStore((s) => s.activeShapeKind);
  const showOriginalLayer = useEditorStore((s) => s.showOriginalLayer);
  const showGrid = useEditorStore((s) => s.showGrid);
  const snapToGrid = useEditorStore((s) => s.snapToGrid);
  const gridSize = useEditorStore((s) => s.gridSize);
  const showRulers = useEditorStore((s) => s.showRulers);
  const showMargins = useEditorStore((s) => s.showMargins);
  const marginPt = useEditorStore((s) => s.marginPt);
  const showGuides = useEditorStore((s) => s.showGuides);

  const layers = useEditorStore((s) => s.layers);
  const textEdits = useEditorStore((s) => s.textEdits);
  const imageEdits = useEditorStore((s) => s.imageEdits);
  const redactions = useEditorStore((s) => s.redactions);
  const selectedIds = useEditorStore((s) => s.selectedIds);
  const searchHits = useEditorStore((s) => s.searchHits);

  const selectOnly = useEditorStore((s) => s.selectOnly);
  const toggleSelect = useEditorStore((s) => s.toggleSelect);
  const addLayer = useEditorStore((s) => s.addLayer);
  const updateLayer = useEditorStore((s) => s.updateLayer);
  const upsertTextEdit = useEditorStore((s) => s.upsertTextEdit);
  const updateTextEdit = useEditorStore((s) => s.updateTextEdit);
  const addRedaction = useEditorStore((s) => s.addRedaction);
  const updateRedaction = useEditorStore((s) => s.updateRedaction);
  const pushSnapshot = useEditorStore((s) => s.pushSnapshot);
  const setCurrentPage = useEditorStore((s) => s.setCurrentPage);

  const pageLayers = useMemo(
    () =>
      layers
        .filter((l) => l.pageIndex === pageIndex && l.visible)
        .sort((a, b) => a.zIndex - b.zIndex),
    [layers, pageIndex]
  );

  const pageTextEdits = useMemo(
    () => textEdits.filter((t) => t.pageIndex === pageIndex && t.visible),
    [textEdits, pageIndex]
  );

  const pageImageEdits = useMemo(
    () => imageEdits.filter((im) => im.pageIndex === pageIndex && im.visible),
    [imageEdits, pageIndex]
  );

  const pageRedactions = useMemo(
    () => redactions.filter((r) => r.pageIndex === pageIndex && r.visible),
    [redactions, pageIndex]
  );

  const pageHits = useMemo(
    () => searchHits.filter((h) => h.page_index === pageIndex),
    [searchHits, pageIndex]
  );

  // Lazy visibility observer for efficient memory/CPU rendering on large PDFs
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setIsNearViewport(true);
            if (entry.intersectionRatio > 0.35) {
              setCurrentPage(pageIndex);
            }
          }
        }
      },
      { rootMargin: '400px 0px', threshold: [0.05, 0.4] }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [pageIndex, setCurrentPage]);

  // Render original PDF page onto Layer 1 canvas
  useEffect(() => {
    if (!isNearViewport || !canvasRef.current) return;
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null;

    async function renderPage() {
      try {
        const page = await pdfDoc.getPage(pageIndex + 1);
        if (cancelled || !canvasRef.current) return;
        const baseVp = page.getViewport({ scale: 1 });
        setPageDim({ w: baseVp.width, h: baseVp.height });

        const viewport = page.getViewport({ scale: zoom });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const canvas = canvasRef.current;
        canvas.width = Math.max(1, Math.floor(viewport.width * dpr));
        canvas.height = Math.max(1, Math.floor(viewport.height * dpr));
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, viewport.width, viewport.height);
        renderTask = page.render({ canvasContext: ctx, viewport });
        await renderTask.promise;
      } catch {
        // Ignore cancelled render
      }
    }

    void renderPage();

    return () => {
      cancelled = true;
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [pdfDoc, pageIndex, zoom, isNearViewport]);

  const toPdfPoint = React.useCallback(
    (clientX: number, clientY: number): [number, number] => {
      const rect = containerRef.current!.getBoundingClientRect();
      return [(clientX - rect.left) / zoom, (clientY - rect.top) / zoom];
    },
    [zoom]
  );

  // Global mouse move / up handlers during drag
  useEffect(() => {
    if (!drag) return;

    const handleMove = (e: PointerEvent) => {
      if (drag.kind === 'move') {
        const dx = (e.clientX - drag.startClientX) / zoom;
        const dy = (e.clientY - drag.startClientY) / zoom;
        let nextX = snapValue(drag.origRect.x + dx, gridSize, snapToGrid);
        let nextY = snapValue(drag.origRect.y + dy, gridSize, snapToGrid);

        if (showGuides) {
          const siblings = pageLayers
            .filter((l) => l.id !== drag.id)
            .map((l) => ({ x: l.x, y: l.y, width: l.width, height: l.height }));
          const aligned = computeAlignmentGuides(
            { ...drag.origRect, x: nextX, y: nextY },
            siblings,
            pageDim.w,
            pageDim.h
          );
          nextX = aligned.snappedX;
          nextY = aligned.snappedY;
          setGuides(aligned.guides);
        }

        const clamped = clampRectToPage(
          { x: nextX, y: nextY, width: drag.origRect.width, height: drag.origRect.height },
          pageDim.w,
          pageDim.h
        );

        if (drag.targetType === 'layer') {
          updateLayer(drag.id, { x: clamped.x, y: clamped.y });
        } else if (drag.targetType === 'textEdit') {
          updateTextEdit(drag.id, {
            targetBbox: [
              clamped.x,
              clamped.y,
              clamped.x + clamped.width,
              clamped.y + clamped.height,
            ],
          });
        } else if (drag.targetType === 'redaction') {
          updateRedaction(drag.id, {
            bbox: [
              clamped.x,
              clamped.y,
              clamped.x + clamped.width,
              clamped.y + clamped.height,
            ],
          });
        }
      } else if (drag.kind === 'resize') {
        const dx = (e.clientX - drag.startClientX) / zoom;
        const dy = (e.clientY - drag.startClientY) / zoom;
        let { x, y, width, height } = drag.origRect;

        if (drag.handle.includes('e')) width = Math.max(12, width + dx);
        if (drag.handle.includes('s')) height = Math.max(12, height + dy);
        if (drag.handle.includes('w')) {
          const nw = Math.max(12, width - dx);
          x = x + (width - nw);
          width = nw;
        }
        if (drag.handle.includes('n')) {
          const nh = Math.max(12, height - dy);
          y = y + (height - nh);
          height = nh;
        }

        if (drag.maintainAspect && drag.origRect.height > 0) {
          const ratio = drag.origRect.width / drag.origRect.height;
          height = Math.max(12, width / ratio);
        }

        const clamped = clampRectToPage({ x, y, width, height }, pageDim.w, pageDim.h);
        if (drag.targetType === 'layer') {
          updateLayer(drag.id, clamped);
        } else if (drag.targetType === 'textEdit') {
          updateTextEdit(drag.id, {
            targetBbox: [
              clamped.x,
              clamped.y,
              clamped.x + clamped.width,
              clamped.y + clamped.height,
            ],
          });
        } else if (drag.targetType === 'redaction') {
          updateRedaction(drag.id, {
            bbox: [
              clamped.x,
              clamped.y,
              clamped.x + clamped.width,
              clamped.y + clamped.height,
            ],
          });
        }
      } else if (drag.kind === 'rotate') {
        const angle =
          (Math.atan2(e.clientY - drag.centerY, e.clientX - drag.centerX) * 180) / Math.PI + 90;
        updateLayer(drag.id, { rotation: Math.round(angle) });
      } else if (drag.kind === 'create') {
        const [px, py] = toPdfPoint(e.clientX, e.clientY);
        setDrag({ ...drag, currentX: px, currentY: py });
      } else if (drag.kind === 'freehand') {
        const [px, py] = toPdfPoint(e.clientX, e.clientY);
        setDrag({ ...drag, points: [...drag.points, [px, py]] });
      }
    };

    const handleUp = () => {
      setGuides([]);
      if (drag.kind === 'create') {
        const x = Math.min(drag.startX, drag.currentX);
        const y = Math.min(drag.startY, drag.currentY);
        const w = Math.max(drag.startX === drag.currentX ? 140 : 16, Math.abs(drag.currentX - drag.startX));
        const h = Math.max(drag.startY === drag.currentY ? 36 : 16, Math.abs(drag.currentY - drag.startY));
        const clamped = clampRectToPage({ x, y, width: w, height: h }, pageDim.w, pageDim.h);
        const newId = `layer_${crypto.randomUUID().slice(0, 8)}`;

        if (activeTool === 'add_text') {
          addLayer({
            id: newId,
            name: 'Text Box',
            type: 'text',
            pageIndex,
            ...clamped,
            rotation: 0,
            opacity: 1,
            visible: true,
            locked: false,
            text: 'Double-click to edit text',
            fontFamily: 'Helvetica',
            fontSize: 14,
            color: '#111827',
            align: 'left',
            lineHeight: 1.25,
            padding: 4,
          });
          setInlineEditingId(newId);
        } else if (activeTool === 'shape') {
          addLayer({
            id: newId,
            name: `Shape (${activeShapeKind})`,
            type: 'shape',
            pageIndex,
            ...clamped,
            rotation: 0,
            opacity: 1,
            visible: true,
            locked: false,
            shapeKind: activeShapeKind,
            strokeColor: '#4f46e5',
            fillColor: activeShapeKind === 'line' || activeShapeKind === 'arrow' ? undefined : 'rgba(99, 102, 241, 0.15)',
            strokeWidth: 2,
            cornerRadius: 8,
            sides: 5,
          });
        } else if (activeTool === 'whiteout') {
          addLayer({
            id: newId,
            name: 'Whiteout Cover',
            type: 'whiteout',
            pageIndex,
            ...clamped,
            rotation: 0,
            opacity: 1,
            visible: true,
            locked: false,
            fillColor: '#ffffff',
          });
        } else if (activeTool === 'redact') {
          addRedaction({
            id: `red_${crypto.randomUUID().slice(0, 8)}`,
            name: 'Secure Redaction',
            pageIndex,
            bbox: [clamped.x, clamped.y, clamped.x + clamped.width, clamped.y + clamped.height],
            fillColor: '#000000',
            overlayText: 'REDACTED',
            visible: true,
            locked: false,
          });
        } else if (activeTool === 'highlight' || activeTool === 'underline' || activeTool === 'strikethrough') {
          addLayer({
            id: newId,
            name: activeTool.charAt(0).toUpperCase() + activeTool.slice(1),
            type: activeTool,
            pageIndex,
            ...clamped,
            height: activeTool === 'highlight' ? Math.max(14, clamped.height) : Math.max(16, clamped.height),
            rotation: 0,
            opacity: activeTool === 'highlight' ? 0.45 : 1,
            visible: true,
            locked: false,
            fillColor: '#facc15',
            color: activeTool === 'underline' ? '#2563eb' : '#dc2626',
            saveAsNativeAnnotation: true,
          });
        } else if (activeTool === 'sticky_note' || activeTool === 'comment') {
          addLayer({
            id: newId,
            name: activeTool === 'sticky_note' ? 'Sticky Note' : 'Comment',
            type: activeTool,
            pageIndex,
            x: clamped.x,
            y: clamped.y,
            width: Math.max(130, clamped.width),
            height: Math.max(85, clamped.height),
            rotation: 0,
            opacity: 1,
            visible: true,
            locked: false,
            text: 'Review note...',
            fillColor: '#fef08a',
            saveAsNativeAnnotation: true,
          });
          setInlineEditingId(newId);
        } else if (activeTool === 'measure') {
          addLayer({
            id: newId,
            name: 'Measurement',
            type: 'measurement',
            pageIndex,
            ...clamped,
            rotation: 0,
            opacity: 1,
            visible: true,
            locked: false,
            color: '#2563eb',
          });
        }
      } else if (drag.kind === 'freehand' && drag.points.length >= 2) {
        const xs = drag.points.map((p) => p[0]);
        const ys = drag.points.map((p) => p[1]);
        const minX = Math.min(...xs);
        const minY = Math.min(...ys);
        const maxX = Math.max(...xs);
        const maxY = Math.max(...ys);
        addLayer({
          id: `layer_${crypto.randomUUID().slice(0, 8)}`,
          name: 'Freehand Ink',
          type: 'freehand',
          pageIndex,
          x: minX,
          y: minY,
          width: Math.max(6, maxX - minX),
          height: Math.max(6, maxY - minY),
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          points: drag.points,
          strokeColor: '#ef4444',
          strokeWidth: 2.5,
          saveAsNativeAnnotation: true,
        });
      }
      setDrag(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [
    drag,
    zoom,
    gridSize,
    snapToGrid,
    showGuides,
    pageLayers,
    pageDim,
    activeTool,
    activeShapeKind,
    pageIndex,
    toPdfPoint,
    addLayer,
    addRedaction,
    updateLayer,
    updateTextEdit,
    updateRedaction,
  ]);

  const handleCanvasPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    setCurrentPage(pageIndex);
    setInlineEditingId(null);

    if (activeTool === 'select' || activeTool === 'hand') {
      selectOnly(null);
      return;
    }

    const [px, py] = toPdfPoint(e.clientX, e.clientY);
    if (activeTool === 'draw') {
      setDrag({ kind: 'freehand', points: [[px, py]] });
      return;
    }

    const creatable = [
      'add_text',
      'shape',
      'whiteout',
      'redact',
      'highlight',
      'underline',
      'strikethrough',
      'sticky_note',
      'comment',
      'measure',
    ];
    if (creatable.includes(activeTool)) {
      setDrag({ kind: 'create', startX: px, startY: py, currentX: px, currentY: py });
    }
  };

  const handleSelectTextBlock = (block: TextBlockInfo) => {
    const existing = textEdits.find((t) => t.blockId === block.id);
    if (existing) {
      selectOnly(existing.id);
      setInlineEditingId(existing.id);
      return;
    }
    const id = `te_${block.id}`;
    upsertTextEdit({
      id,
      blockId: block.id,
      name: `Text: ${block.text.slice(0, 22)}`,
      pageIndex,
      origBbox: block.bbox,
      origText: block.text,
      newText: block.text,
      fontFamily: block.font_family || 'Helvetica',
      fontSize: block.font_size || 12,
      colorHex: block.color_hex || '#000000',
      bold: block.is_bold,
      italic: block.is_italic,
      underline: false,
      strikethrough: false,
      align: 'left',
      lineHeight: block.line_height || 1.2,
      charSpacing: 0,
      opacity: 1,
      rotation: 0,
      mode: 'native',
      targetBbox: [...block.bbox] as [number, number, number, number],
      visible: true,
      locked: false,
    });
    setInlineEditingId(id);
  };

  const screenW = Math.floor(pageDim.w * zoom);
  const screenH = Math.floor(pageDim.h * zoom);

  const renderResizeHandles = (
    id: string,
    targetType: 'layer' | 'textEdit' | 'redaction',
    rect: Rect,
    maintainAspect?: boolean
  ) => {
    const handles: Array<{
      h: 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'e' | 'w';
      cls: string;
    }> = [
      { h: 'nw', cls: '-left-1.5 -top-1.5 cursor-nwse-resize' },
      { h: 'ne', cls: '-right-1.5 -top-1.5 cursor-nesw-resize' },
      { h: 'sw', cls: '-left-1.5 -bottom-1.5 cursor-nesw-resize' },
      { h: 'se', cls: '-right-1.5 -bottom-1.5 cursor-nwse-resize' },
      { h: 'n', cls: 'left-1/2 -top-1.5 -translate-x-1/2 cursor-ns-resize' },
      { h: 's', cls: 'left-1/2 -bottom-1.5 -translate-x-1/2 cursor-ns-resize' },
      { h: 'w', cls: '-left-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize' },
      { h: 'e', cls: '-right-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize' },
    ];
    return handles.map(({ h, cls }) => (
      <div
        key={h}
        onPointerDown={(e) => {
          e.stopPropagation();
          pushSnapshot();
          setDrag({
            kind: 'resize',
            id,
            targetType,
            handle: h,
            startClientX: e.clientX,
            startClientY: e.clientY,
            origRect: rect,
            maintainAspect,
          });
        }}
        className={`absolute z-30 h-3 w-3 rounded-sm border border-indigo-600 bg-white shadow ${cls}`}
      />
    ));
  };

  return (
    <div className="relative mx-auto my-3 select-none sm:my-6" style={{ width: screenW, height: screenH }}>
      {/* Optional Rulers */}
      {showRulers && (
        <>
          <div
            className="pointer-events-none absolute -top-5 left-0 flex h-4 items-end border-b border-slate-500/40 bg-slate-900/70 text-[9px] text-slate-400"
            style={{ width: screenW }}
          >
            {Array.from({ length: Math.floor(pageDim.w / 72) + 1 }).map((_, inch) => (
              <span
                key={inch}
                className="absolute border-l border-slate-400/50 pl-0.5"
                style={{ left: inch * 72 * zoom }}
              >
                {inch}"
              </span>
            ))}
          </div>
          <div
            className="pointer-events-none absolute -left-6 top-0 flex w-5 flex-col border-r border-slate-500/40 bg-slate-900/70 text-[9px] text-slate-400"
            style={{ height: screenH }}
          >
            {Array.from({ length: Math.floor(pageDim.h / 72) + 1 }).map((_, inch) => (
              <span
                key={inch}
                className="absolute w-full border-t border-slate-400/50 pl-0.5"
                style={{ top: inch * 72 * zoom }}
              >
                {inch}
              </span>
            ))}
          </div>
        </>
      )}

      {/* Main Page Container */}
      <div
        ref={containerRef}
        onPointerDown={handleCanvasPointerDown}
        className="relative h-full w-full overflow-hidden bg-white shadow-2xl ring-1 ring-slate-900/20"
        style={{
          touchAction: activeTool === 'hand' || activeTool === 'select' ? 'pan-x pan-y' : 'none',
          cursor:
            activeTool === 'hand'
              ? 'grab'
              : activeTool === 'select'
                ? 'default'
                : 'crosshair',
        }}
      >
        {/* LAYER 1: Original PDF Canvas */}
        <canvas
          ref={canvasRef}
          className="pointer-events-none absolute inset-0 block"
          style={{ opacity: showOriginalLayer ? 1 : 0.08 }}
        />

        {/* Optional Grid */}
        {showGrid && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundSize: `${gridSize * zoom}px ${gridSize * zoom}px`,
              backgroundImage:
                'linear-gradient(to right, rgba(99, 102, 241, 0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(99, 102, 241, 0.14) 1px, transparent 1px)',
            }}
          />
        )}

        {/* Optional Page Margins */}
        {showMargins && (
          <div
            className="pointer-events-none absolute border border-dashed border-sky-500/60"
            style={{
              left: marginPt * zoom,
              top: marginPt * zoom,
              right: marginPt * zoom,
              bottom: marginPt * zoom,
            }}
          />
        )}

        {/* Search Hit Highlights */}
        {pageHits.map((hit, idx) => {
          const r = pdfToScreenRect(bboxToRect(hit.bbox), zoom);
          return (
            <div
              key={`${idx}-${hit.bbox.join(',')}`}
              className="pointer-events-none absolute rounded-sm bg-amber-400/40 ring-1 ring-amber-500"
              style={{ left: r.x, top: r.y, width: r.width, height: r.height }}
            />
          );
        })}

        {/* Existing PDF Text Blocks (in Edit Text mode) */}
        {activeTool === 'edit_text' &&
          pageInfo?.text_blocks.map((block) => {
            const sr = pdfToScreenRect(bboxToRect(block.bbox), zoom);
            const alreadyEdited = pageTextEdits.some((t) => t.blockId === block.id);
            if (alreadyEdited) return null;
            return (
              <button
                key={block.id}
                type="button"
                onMouseDown={(e) => {
                  e.stopPropagation();
                  handleSelectTextBlock(block);
                }}
                title="Click to edit existing PDF text"
                className="absolute z-10 rounded-sm border border-dashed border-indigo-500/70 bg-indigo-500/10 text-left transition hover:bg-indigo-500/20"
                style={{ left: sr.x, top: sr.y, width: sr.width, height: sr.height }}
              />
            );
          })}

        {/* Existing PDF Embedded Images (in Image mode) */}
        {activeTool === 'image' &&
          pageInfo?.images.map((img) => {
            const sr = pdfToScreenRect(bboxToRect(img.bbox), zoom);
            return (
              <button
                key={img.id}
                type="button"
                onMouseDown={(e) => {
                  e.stopPropagation();
                  onSelectExistingImage(img);
                }}
                title={`Click to replace or remove image (${img.width}x${img.height})`}
                className="absolute z-10 rounded border-2 border-dashed border-emerald-500/80 bg-emerald-500/10 transition hover:bg-emerald-500/20"
                style={{ left: sr.x, top: sr.y, width: sr.width, height: sr.height }}
              />
            );
          })}

        {/* Existing Image Replacements Preview */}
        {pageImageEdits.map((im) => {
          const sr = pdfToScreenRect(bboxToRect(im.origBbox), zoom);
          return (
            <div
              key={im.id}
              onMouseDown={(e) => {
                e.stopPropagation();
                selectOnly(im.id);
              }}
              className="absolute z-10 overflow-hidden bg-white"
              style={{
                left: sr.x,
                top: sr.y,
                width: sr.width,
                height: sr.height,
                opacity: im.opacity,
                border:
                  im.borderColor && im.borderWidth > 0
                    ? `${im.borderWidth * zoom}px solid ${im.borderColor}`
                    : undefined,
              }}
            >
              {!im.removeOnly && im.imageDataUrl && (
                <img
                  src={im.imageDataUrl}
                  alt={im.name}
                  className="h-full w-full object-contain"
                  style={{
                    transform: `scale(${im.flipX ? -1 : 1}, ${im.flipY ? -1 : 1}) rotate(${im.rotation}deg)`,
                  }}
                />
              )}
            </div>
          );
        })}

        {/* LAYER 2A: Existing Text Edits Preview */}
        {pageTextEdits.map((te) => {
          const rect = bboxToRect(te.targetBbox);
          const origSr = pdfToScreenRect(bboxToRect(te.origBbox), zoom);
          const sr = pdfToScreenRect(rect, zoom);
          const isSelected = selectedIds.includes(te.id);
          const isInline = inlineEditingId === te.id;
          return (
            <React.Fragment key={te.id}>
              {/* Visual cover over orig bbox */}
              <div
                className="pointer-events-none absolute z-10"
                style={{
                  left: origSr.x,
                  top: origSr.y,
                  width: origSr.width,
                  height: origSr.height,
                  backgroundColor: te.backgroundColor || '#ffffff',
                }}
              />
              <div
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (e.shiftKey) toggleSelect(te.id);
                  else selectOnly(te.id);
                  if (!te.locked && !isInline) {
                    pushSnapshot();
                    setDrag({
                      kind: 'move',
                      id: te.id,
                      targetType: 'textEdit',
                      startClientX: e.clientX,
                      startClientY: e.clientY,
                      origRect: rect,
                    });
                  }
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (!te.locked) setInlineEditingId(te.id);
                }}
                onContextMenu={(e) => onContextMenuObject(e, te.id)}
                className={`absolute z-20 ${isSelected ? 'ring-2 ring-indigo-500' : 'ring-1 ring-indigo-400/50'}`}
                style={{
                  left: sr.x,
                  top: sr.y,
                  width: sr.width,
                  minHeight: sr.height,
                  opacity: te.opacity,
                  transform: `rotate(${te.rotation}deg)`,
                  backgroundColor: te.backgroundColor || '#ffffff',
                }}
              >
                {isInline ? (
                  <textarea
                    autoFocus
                    value={te.newText}
                    onChange={(e) => updateTextEdit(te.id, { newText: e.target.value })}
                    onMouseDown={(e) => e.stopPropagation()}
                    className="h-full w-full resize-none bg-transparent outline-none"
                    style={{
                      fontFamily: te.fontFamily,
                      fontSize: `${te.fontSize * zoom}px`,
                      color: te.colorHex,
                      fontWeight: te.bold ? 700 : 400,
                      fontStyle: te.italic ? 'italic' : 'normal',
                      textAlign: te.align,
                      lineHeight: te.lineHeight,
                    }}
                  />
                ) : (
                  <div
                    className="h-full w-full whitespace-pre-wrap"
                    style={{
                      fontFamily: te.fontFamily,
                      fontSize: `${te.fontSize * zoom}px`,
                      color: te.colorHex,
                      fontWeight: te.bold ? 700 : 400,
                      fontStyle: te.italic ? 'italic' : 'normal',
                      textDecoration: [
                        te.underline ? 'underline' : '',
                        te.strikethrough ? 'line-through' : '',
                      ]
                        .filter(Boolean)
                        .join(' '),
                      textAlign: te.align,
                      lineHeight: te.lineHeight,
                      letterSpacing: te.charSpacing ? `${te.charSpacing * zoom}px` : undefined,
                    }}
                  >
                    {te.newText}
                  </div>
                )}
                {isSelected && !te.locked && renderResizeHandles(te.id, 'textEdit', rect)}
              </div>
            </React.Fragment>
          );
        })}

        {/* LAYER 2B: Overlay Layers */}
        {pageLayers.map((layer: LayerItem) => {
          const sr = pdfToScreenRect(
            { x: layer.x, y: layer.y, width: layer.width, height: layer.height },
            zoom
          );
          const isSelected = selectedIds.includes(layer.id);
          const isInline = inlineEditingId === layer.id;

          return (
            <div
              key={layer.id}
              onPointerDown={(e) => {
                if (activeTool !== 'select' && activeTool !== 'edit_text') return;
                e.stopPropagation();
                if (e.shiftKey) toggleSelect(layer.id);
                else selectOnly(layer.id);

                if (!layer.locked && !isInline) {
                  pushSnapshot();
                  setDrag({
                    kind: 'move',
                    id: layer.id,
                    targetType: 'layer',
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    origRect: { x: layer.x, y: layer.y, width: layer.width, height: layer.height },
                  });
                }
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                if (
                  !layer.locked &&
                  (layer.type === 'text' || layer.type === 'sticky_note' || layer.type === 'comment')
                ) {
                  setInlineEditingId(layer.id);
                }
              }}
              onContextMenu={(e) => onContextMenuObject(e, layer.id)}
              className={`absolute z-20 ${isSelected ? 'ring-2 ring-indigo-500' : ''}`}
              style={{
                left: sr.x,
                top: sr.y,
                width: sr.width,
                height: sr.height,
                opacity: layer.opacity,
                transform: `rotate(${layer.rotation}deg)`,
                touchAction: layer.locked ? 'auto' : 'none',
                cursor: layer.locked ? 'not-allowed' : 'move',
              }}
            >
              {isInline &&
              (layer.type === 'text' || layer.type === 'sticky_note' || layer.type === 'comment') ? (
                <textarea
                  autoFocus
                  value={layer.text || ''}
                  onChange={(e) => updateLayer(layer.id, { text: e.target.value })}
                  onMouseDown={(e) => e.stopPropagation()}
                  className="h-full w-full resize-none rounded bg-white/85 p-1 text-slate-900 outline-none ring-1 ring-indigo-500"
                  style={{
                    fontFamily: layer.fontFamily || 'Helvetica',
                    fontSize: `${(layer.fontSize || 12) * zoom}px`,
                    color: layer.color || '#111827',
                    fontWeight: layer.bold ? 700 : 400,
                    fontStyle: layer.italic ? 'italic' : 'normal',
                    textAlign: layer.align || 'left',
                    lineHeight: layer.lineHeight || 1.25,
                  }}
                />
              ) : (
                <OverlayRenderer layer={layer} zoom={zoom} />
              )}

              {layer.locked && isSelected && (
                <div className="absolute -right-2 -top-2 rounded-full bg-slate-800 p-1 text-amber-400 shadow">
                  <Lock className="h-3 w-3" />
                </div>
              )}

              {/* LAYER 3: Selection Handles & Rotation Handle */}
              {isSelected && !layer.locked && (
                <>
                  {renderResizeHandles(
                    layer.id,
                    'layer',
                    { x: layer.x, y: layer.y, width: layer.width, height: layer.height },
                    layer.maintainAspectRatio
                  )}
                  <div
                    title="Drag to rotate"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const box = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
                      pushSnapshot();
                      setDrag({
                        kind: 'rotate',
                        id: layer.id,
                        centerX: box.left + box.width / 2,
                        centerY: box.top + box.height / 2,
                      });
                    }}
                    className="absolute -top-6 left-1/2 z-30 h-3.5 w-3.5 -translate-x-1/2 cursor-grab rounded-full border border-indigo-600 bg-white shadow"
                  />
                </>
              )}
            </div>
          );
        })}

        {/* Redaction Overlays */}
        {pageRedactions.map((red) => {
          const rect = bboxToRect(red.bbox);
          const sr = pdfToScreenRect(rect, zoom);
          const isSelected = selectedIds.includes(red.id);
          return (
            <div
              key={red.id}
              onPointerDown={(e) => {
                e.stopPropagation();
                selectOnly(red.id);
                if (!red.locked) {
                  pushSnapshot();
                  setDrag({
                    kind: 'move',
                    id: red.id,
                    targetType: 'redaction',
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    origRect: rect,
                  });
                }
              }}
              onContextMenu={(e) => onContextMenuObject(e, red.id)}
              className={`absolute z-20 flex items-center justify-center border-2 border-red-500 ${
                isSelected ? 'ring-2 ring-indigo-500' : ''
              }`}
              style={{
                left: sr.x,
                top: sr.y,
                width: sr.width,
                height: sr.height,
                backgroundColor: red.fillColor,
              }}
            >
              <span className="truncate px-1 text-[10px] font-bold tracking-wider text-red-400">
                {red.overlayText || 'REDACT'}
              </span>
              {isSelected && !red.locked && renderResizeHandles(red.id, 'redaction', rect)}
            </div>
          );
        })}

        {/* Drag-to-Create Preview */}
        {drag?.kind === 'create' && (
          <div
            className="pointer-events-none absolute z-30 border-2 border-dashed border-indigo-600 bg-indigo-500/15"
            style={{
              left: Math.min(drag.startX, drag.currentX) * zoom,
              top: Math.min(drag.startY, drag.currentY) * zoom,
              width: Math.abs(drag.currentX - drag.startX) * zoom,
              height: Math.abs(drag.currentY - drag.startY) * zoom,
            }}
          />
        )}

        {/* Freehand Live Preview */}
        {drag?.kind === 'freehand' && drag.points.length > 1 && (
          <svg className="pointer-events-none absolute inset-0 z-30 h-full w-full">
            <polyline
              points={drag.points.map(([x, y]) => `${x * zoom},${y * zoom}`).join(' ')}
              fill="none"
              stroke="#ef4444"
              strokeWidth={2.5 * zoom}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}

        {/* LAYER 4: Alignment Guides */}
        {guides.map((g, i) =>
          g.orientation === 'vertical' ? (
            <div
              key={`gv-${i}`}
              className="pointer-events-none absolute bottom-0 top-0 z-40 w-px bg-rose-500"
              style={{ left: g.position * zoom }}
            />
          ) : (
            <div
              key={`gh-${i}`}
              className="pointer-events-none absolute left-0 right-0 z-40 h-px bg-rose-500"
              style={{ top: g.position * zoom }}
            />
          )
        )}
      </div>
    </div>
  );
}
