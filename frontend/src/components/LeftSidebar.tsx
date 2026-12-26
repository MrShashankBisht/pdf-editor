import React, { useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  FilePlus2,
  FileSpreadsheet,
  FolderPlus,
  Group,
  History,
  Image as ImageIcon,
  Layers,
  Lock,
  MessageSquare,
  Minimize2,
  PenTool,
  RotateCcw,
  RotateCw,
  Scissors,
  Search,
  Shapes,
  Smile,
  Sparkles,
  Stamp,
  Trash2,
  Type,
  Unlock,
  Ungroup,
  Wrench,
  X,
} from 'lucide-react';
import { useEditorStore } from '../stores/editorStore';
import type { ImageInfo, LeftSidebarTab, ShapeKind } from '../types/editor';
import { BUILTIN_ICONS } from '../utils/iconsLibrary';
import { PageThumbnail } from '../features/page-manager/PageThumbnail';

interface LeftSidebarProps {
  pdfDoc: PDFDocumentProxy | null;
  onJumpToPage: (pageIndex: number) => void;
  onReorderPages: (order: number[]) => void;
  onRotatePage: (pageIndex: number, angle: 90 | -90) => void;
  onDuplicatePage: (pageIndex: number) => void;
  onDeletePage: (pageIndex: number) => void;
  onInsertBlankPage: (afterIndex: number) => void;
  onImportPdfPages: (file: File) => void;
  onUploadImageLayer: (file: File) => void;
  onReplaceExistingImage: (img: ImageInfo, file: File) => void;
  onUploadSvgIcon: (file: File) => void;
  onOpenSignatureModal: () => void;
  onSearchPdf: (query: string) => void;
  onFindReplace: (findText: string, replaceText: string, caseSensitive: boolean) => Promise<void>;
  onCompressPdf: () => Promise<void>;
  onSplitPages: (pages: number[]) => Promise<void>;
  onMergePdfs: (files: File[]) => Promise<void>;
  onSetPageLabels: (style: 'D' | 'r' | 'R' | 'a' | 'A', prefix: string, start: number) => Promise<void>;
  onRestoreVersion: (versionId: string) => Promise<void>;
  onRestoreOriginal: () => Promise<void>;
}

const TABS: Array<{ id: LeftSidebarTab; label: string; icon: React.ReactNode }> = [
  { id: 'pages', label: 'Pages', icon: <FileSpreadsheet className="h-4 w-4" /> },
  { id: 'text', label: 'Text', icon: <Type className="h-4 w-4" /> },
  { id: 'images', label: 'Images', icon: <ImageIcon className="h-4 w-4" /> },
  { id: 'shapes', label: 'Shapes', icon: <Shapes className="h-4 w-4" /> },
  { id: 'icons', label: 'Icons', icon: <Smile className="h-4 w-4" /> },
  { id: 'annotations', label: 'Annotate', icon: <MessageSquare className="h-4 w-4" /> },
  { id: 'layers', label: 'Layers', icon: <Layers className="h-4 w-4" /> },
  { id: 'tools', label: 'Tools', icon: <Wrench className="h-4 w-4" /> },
];

const SHAPES_LIST: Array<{ kind: ShapeKind; label: string }> = [
  { kind: 'rect', label: 'Rectangle' },
  { kind: 'rounded_rect', label: 'Rounded Box' },
  { kind: 'circle', label: 'Circle' },
  { kind: 'ellipse', label: 'Ellipse' },
  { kind: 'line', label: 'Line' },
  { kind: 'arrow', label: 'Arrow' },
  { kind: 'triangle', label: 'Triangle' },
  { kind: 'polygon', label: 'Polygon' },
  { kind: 'star', label: 'Star' },
];

const STAMPS = ['APPROVED', 'CONFIDENTIAL', 'DRAFT', 'REVIEWED', 'FINAL', 'VOID'];

export function LeftSidebar(props: LeftSidebarProps) {
  const {
    pdfDoc,
    onJumpToPage,
    onReorderPages,
    onRotatePage,
    onDuplicatePage,
    onDeletePage,
    onInsertBlankPage,
    onImportPdfPages,
    onUploadImageLayer,
    onReplaceExistingImage,
    onUploadSvgIcon,
    onOpenSignatureModal,
    onSearchPdf,
    onFindReplace,
    onCompressPdf,
    onSplitPages,
    onMergePdfs,
    onSetPageLabels,
    onRestoreVersion,
    onRestoreOriginal,
  } = props;

  const theme = useEditorStore((s) => s.theme);
  const activeLeftTab = useEditorStore((s) => s.activeLeftTab);
  const setActiveLeftTab = useEditorStore((s) => s.setActiveLeftTab);
  const leftDrawerOpen = useEditorStore((s) => s.leftDrawerOpen);
  const setLeftDrawerOpen = useEditorStore((s) => s.setLeftDrawerOpen);
  const activeDocument = useEditorStore((s) => s.activeDocument);
  const inspection = useEditorStore((s) => s.inspection);
  const currentPage = useEditorStore((s) => s.currentPage);
  const layers = useEditorStore((s) => s.layers);
  const textEdits = useEditorStore((s) => s.textEdits);
  const redactions = useEditorStore((s) => s.redactions);
  const selectedIds = useEditorStore((s) => s.selectedIds);
  const versions = useEditorStore((s) => s.versions);
  const showOriginalLayer = useEditorStore((s) => s.showOriginalLayer);
  const toggleOriginalLayer = useEditorStore((s) => s.toggleOriginalLayer);

  const setActiveTool = useEditorStore((s) => s.setActiveTool);
  const setActiveShapeKind = useEditorStore((s) => s.setActiveShapeKind);
  const activeShapeKind = useEditorStore((s) => s.activeShapeKind);
  const addLayer = useEditorStore((s) => s.addLayer);
  const updateLayer = useEditorStore((s) => s.updateLayer);
  const reorderLayer = useEditorStore((s) => s.reorderLayer);
  const duplicateLayer = useEditorStore((s) => s.duplicateLayer);
  const selectOnly = useEditorStore((s) => s.selectOnly);
  const toggleSelect = useEditorStore((s) => s.toggleSelect);
  const groupSelected = useEditorStore((s) => s.groupSelected);
  const ungroupSelected = useEditorStore((s) => s.ungroupSelected);
  const upsertTextEdit = useEditorStore((s) => s.upsertTextEdit);
  const updateTextEdit = useEditorStore((s) => s.updateTextEdit);
  const updateRedaction = useEditorStore((s) => s.updateRedaction);

  const searchHits = useEditorStore((s) => s.searchHits);
  const watermark = useEditorStore((s) => s.watermark);
  const setWatermark = useEditorStore((s) => s.setWatermark);
  const headerFooter = useEditorStore((s) => s.headerFooter);
  const setHeaderFooter = useEditorStore((s) => s.setHeaderFooter);
  const pageNumbers = useEditorStore((s) => s.pageNumbers);
  const setPageNumbers = useEditorStore((s) => s.setPageNumbers);

  const [dragPageIdx, setDragPageIdx] = useState<number | null>(null);
  const [iconColor, setIconColor] = useState('#4f46e5');
  const [searchInput, setSearchInput] = useState('');
  const [findText, setFindText] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [splitRange, setSplitRange] = useState('1');
  const [labelPrefix, setLabelPrefix] = useState('');
  const [labelStyle, setLabelStyle] = useState<'D' | 'r' | 'R' | 'a' | 'A'>('D');

  const isDark = theme === 'dark';
  const currentPageInfo = inspection?.pages[currentPage];
  const pageCount = activeDocument?.page_count || 0;

  const insertTextPreset = (label: string, text: string, fontSize: number, bold = false) => {
    addLayer({
      id: `layer_${crypto.randomUUID().slice(0, 8)}`,
      name: label,
      type: 'text',
      pageIndex: currentPage,
      x: 72,
      y: 96,
      width: 260,
      height: Math.max(36, fontSize * 2.2),
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      text,
      fontFamily: 'Helvetica',
      fontSize,
      color: '#111827',
      bold,
      align: 'left',
      lineHeight: 1.25,
      padding: 4,
    });
    setActiveTool('select');
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setLeftDrawerOpen(false);
    }
  };

  const insertShapePreset = (kind: ShapeKind) => {
    setActiveShapeKind(kind);
    addLayer({
      id: `layer_${crypto.randomUUID().slice(0, 8)}`,
      name: `Shape (${kind})`,
      type: 'shape',
      pageIndex: currentPage,
      x: 120,
      y: 140,
      width: kind === 'line' || kind === 'arrow' ? 160 : 110,
      height: kind === 'line' || kind === 'arrow' ? 28 : 90,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      shapeKind: kind,
      strokeColor: '#4f46e5',
      fillColor: kind === 'line' || kind === 'arrow' ? undefined : 'rgba(99, 102, 241, 0.15)',
      strokeWidth: 2,
      cornerRadius: 8,
      sides: 5,
    });
    setActiveTool('select');
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setLeftDrawerOpen(false);
    }
  };

  return (
    <div className="relative flex shrink-0">
      {/* Vertical Icon Rail */}
      <nav
        className={`z-30 flex w-12 flex-col items-center gap-1 border-r py-2 sm:w-14 md:w-16 ${
          isDark
            ? 'border-slate-800 bg-slate-950 text-slate-400'
            : 'border-slate-200 bg-slate-50 text-slate-600'
        }`}
      >
        {TABS.map((t) => {
          const active = activeLeftTab === t.id && leftDrawerOpen;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                if (activeLeftTab === t.id && leftDrawerOpen) {
                  setLeftDrawerOpen(false);
                } else {
                  setActiveLeftTab(t.id);
                }
              }}
              className={`flex w-10 flex-col items-center gap-0.5 rounded-xl px-1 py-1.5 text-[9px] font-medium transition sm:w-12 sm:text-[10px] md:w-13 md:gap-1 md:px-2 md:py-2 ${
                active
                  ? 'bg-indigo-600 text-white shadow'
                  : isDark
                    ? 'hover:bg-slate-900 hover:text-slate-100'
                    : 'hover:bg-white hover:text-slate-900'
              }`}
            >
              {t.icon}
              <span className="truncate">{t.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Backdrop */}
      {leftDrawerOpen && (
        <div
          onClick={() => setLeftDrawerOpen(false)}
          className="fixed inset-0 z-30 bg-black/50 md:hidden"
        />
      )}

      {/* Expandable Sidebar Drawer */}
      {leftDrawerOpen && (
      <aside
        className={`fixed inset-y-0 left-12 z-40 w-72 max-w-[calc(100vw-3.25rem)] overflow-y-auto border-r p-3 text-xs shadow-2xl sm:left-14 md:static md:z-auto md:w-68 md:shadow-none ${
          isDark
            ? 'border-slate-800 bg-slate-950/95 text-slate-200'
            : 'border-slate-200 bg-white text-slate-800'
        }`}
      >
        <div className="mb-2 flex items-center justify-between border-b border-slate-800/50 pb-2 md:hidden">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            {TABS.find((t) => t.id === activeLeftTab)?.label}
          </span>
          <button
            type="button"
            onClick={() => setLeftDrawerOpen(false)}
            className="rounded p-1 hover:bg-slate-800/50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {/* PAGES TAB */}
        {activeLeftTab === 'pages' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Pages ({pageCount})
              </h3>
              <div className="flex gap-1">
                <button
                  type="button"
                  disabled={!activeDocument}
                  onClick={() => onInsertBlankPage(currentPage)}
                  title="Insert Blank Page"
                  className="rounded-lg border border-slate-700/60 p-1.5 hover:bg-slate-800/60 disabled:opacity-30"
                >
                  <FilePlus2 className="h-3.5 w-3.5" />
                </button>
                <label
                  title="Import Pages from Another PDF"
                  className="cursor-pointer rounded-lg border border-slate-700/60 p-1.5 hover:bg-slate-800/60"
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                  <input
                    type="file"
                    accept="application/pdf,.pdf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) onImportPdfPages(f);
                      e.currentTarget.value = '';
                    }}
                  />
                </label>
              </div>
            </div>

            {!activeDocument ? (
              <p className="py-6 text-center text-slate-400">Upload a PDF to manage pages.</p>
            ) : (
              <div className="space-y-2.5">
                {Array.from({ length: pageCount }).map((_, idx) => (
                  <div
                    key={idx}
                    draggable
                    onDragStart={() => setDragPageIdx(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragPageIdx === null || dragPageIdx === idx) return;
                      const order = Array.from({ length: pageCount }, (_, i) => i);
                      const [moved] = order.splice(dragPageIdx, 1);
                      order.splice(idx, 0, moved);
                      setDragPageIdx(null);
                      onReorderPages(order);
                    }}
                    onClick={() => onJumpToPage(idx)}
                    className={`cursor-pointer rounded-xl border p-2 transition ${
                      currentPage === idx
                        ? 'border-indigo-500 bg-indigo-500/10'
                        : 'border-slate-800/70 hover:border-slate-600'
                    }`}
                  >
                    <PageThumbnail pdfDoc={pdfDoc} pageIndex={idx} width={140} />
                    <div className="mt-2 flex items-center justify-between">
                      <span className="font-semibold text-slate-400">
                        Page {idx + 1}
                        {inspection?.pages[idx]?.label ? ` (${inspection.pages[idx].label})` : ''}
                      </span>
                      <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => onRotatePage(idx, -90)}
                          title="Rotate Left"
                          className="rounded p-1 hover:bg-slate-800/60"
                        >
                          <RotateCcw className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRotatePage(idx, 90)}
                          title="Rotate Right"
                          className="rounded p-1 hover:bg-slate-800/60"
                        >
                          <RotateCw className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicatePage(idx)}
                          title="Duplicate Page"
                          className="rounded p-1 hover:bg-slate-800/60"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                        {pageCount > 1 && (
                          <button
                            type="button"
                            onClick={() => onDeletePage(idx)}
                            title="Delete Page"
                            className="rounded p-1 text-rose-400 hover:bg-rose-500/10"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TEXT TAB */}
        {activeLeftTab === 'text' && (
          <div className="space-y-4">
            <div>
              <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Add New Text
              </h3>
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={!activeDocument}
                  onClick={() => insertTextPreset('Heading', 'Add a heading', 24, true)}
                  className="w-full rounded-xl border border-slate-700/60 px-3 py-2 text-left text-base font-bold hover:border-indigo-500 disabled:opacity-40"
                >
                  + Add Heading
                </button>
                <button
                  type="button"
                  disabled={!activeDocument}
                  onClick={() => insertTextPreset('Subheading', 'Add a subheading', 16, true)}
                  className="w-full rounded-xl border border-slate-700/60 px-3 py-2 text-left text-sm font-semibold hover:border-indigo-500 disabled:opacity-40"
                >
                  + Add Subheading
                </button>
                <button
                  type="button"
                  disabled={!activeDocument}
                  onClick={() => insertTextPreset('Body Text', 'Add paragraph text here...', 12, false)}
                  className="w-full rounded-xl border border-slate-700/60 px-3 py-2 text-left text-xs hover:border-indigo-500 disabled:opacity-40"
                >
                  + Add Body Text Box
                </button>
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Existing PDF Text (Page {currentPage + 1})
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveTool('edit_text')}
                  className="text-[11px] font-semibold text-indigo-400 hover:underline"
                >
                  Pick on Page
                </button>
              </div>
              <div className="max-h-[420px] space-y-1.5 overflow-y-auto pr-1">
                {currentPageInfo?.text_blocks.length ? (
                  currentPageInfo.text_blocks.map((block) => (
                    <button
                      key={block.id}
                      type="button"
                      onClick={() => {
                        const existing = textEdits.find((t) => t.blockId === block.id);
                        if (existing) {
                          selectOnly(existing.id);
                          return;
                        }
                        upsertTextEdit({
                          id: `te_${block.id}`,
                          blockId: block.id,
                          name: `Text: ${block.text.slice(0, 20)}`,
                          pageIndex: currentPage,
                          origBbox: block.bbox,
                          origText: block.text,
                          newText: block.text,
                          fontFamily: block.font_family,
                          fontSize: block.font_size,
                          colorHex: block.color_hex,
                          bold: block.is_bold,
                          italic: block.is_italic,
                          underline: false,
                          strikethrough: false,
                          align: 'left',
                          lineHeight: block.line_height,
                          charSpacing: 0,
                          opacity: 1,
                          rotation: 0,
                          mode: 'native',
                          targetBbox: [...block.bbox] as [number, number, number, number],
                          visible: true,
                          locked: false,
                        });
                      }}
                      className="w-full rounded-lg border border-slate-800/80 p-2 text-left transition hover:border-indigo-500"
                    >
                      <div className="truncate font-medium">{block.text}</div>
                      <div className="mt-0.5 text-[10px] text-slate-400">
                        {block.font_family} · {block.font_size}pt
                      </div>
                    </button>
                  ))
                ) : (
                  <p className="text-slate-500">
                    No selectable text blocks detected on this page (may be scanned). Use Add Text
                    or Overlay mode.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* IMAGES TAB */}
        {activeLeftTab === 'images' && (
          <div className="space-y-4">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Insert New Image
            </h3>
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-700 p-4 text-center transition hover:border-indigo-500">
              <ImageIcon className="mb-1.5 h-6 w-6 text-indigo-400" />
              <span className="font-semibold">Upload PNG, JPG, or WebP</span>
              <span className="mt-0.5 text-[10px] text-slate-400">Preserves original quality</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f && activeDocument) onUploadImageLayer(f);
                  e.currentTarget.value = '';
                }}
              />
            </label>

            <div>
              <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Existing Images (Page {currentPage + 1})
              </h3>
              {currentPageInfo?.images.length ? (
                <div className="space-y-2">
                  {currentPageInfo.images.map((img) => (
                    <div
                      key={img.id}
                      className="rounded-xl border border-slate-800 p-2.5"
                    >
                      <div className="font-semibold">
                        Image #{img.xref} ({img.width}×{img.height})
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-400">{img.colorspace}</div>
                      <label className="mt-2 inline-block cursor-pointer rounded-lg bg-emerald-600/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-400 hover:bg-emerald-600/30">
                        Replace Image
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) onReplaceExistingImage(img, f);
                            e.currentTarget.value = '';
                          }}
                        />
                      </label>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-slate-500">No embedded images detected on this page.</p>
              )}
            </div>
          </div>
        )}

        {/* SHAPES TAB */}
        {activeLeftTab === 'shapes' && (
          <div className="space-y-3">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Vector Shapes
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {SHAPES_LIST.map((s) => (
                <button
                  key={s.kind}
                  type="button"
                  disabled={!activeDocument}
                  onClick={() => insertShapePreset(s.kind)}
                  className={`rounded-xl border px-2.5 py-2.5 text-center font-medium transition disabled:opacity-40 ${
                    activeShapeKind === s.kind
                      ? 'border-indigo-500 bg-indigo-500/10'
                      : 'border-slate-800 hover:border-slate-600'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={!activeDocument}
              onClick={() => setActiveTool('draw')}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-indigo-500/40 bg-indigo-500/10 py-2.5 font-semibold text-indigo-300 hover:bg-indigo-500/20"
            >
              <PenTool className="h-4 w-4" /> Freehand Shape / Ink
            </button>
          </div>
        )}

        {/* ICONS TAB */}
        {activeLeftTab === 'icons' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                SVG Icons
              </h3>
              <input
                type="color"
                value={iconColor}
                onChange={(e) => setIconColor(e.target.value)}
                title="Icon Color"
                className="h-6 w-8 cursor-pointer rounded bg-transparent"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              {BUILTIN_ICONS.map((ic) => (
                <button
                  key={ic.id}
                  type="button"
                  disabled={!activeDocument}
                  onClick={() =>
                    addLayer({
                      id: `layer_${crypto.randomUUID().slice(0, 8)}`,
                      name: ic.label,
                      type: 'icon',
                      pageIndex: currentPage,
                      x: 150,
                      y: 150,
                      width: 48,
                      height: 48,
                      rotation: 0,
                      opacity: 1,
                      visible: true,
                      locked: false,
                      color: iconColor,
                      svgMarkup: ic.svg(iconColor),
                    })
                  }
                  className="flex flex-col items-center gap-1 rounded-xl border border-slate-800 p-2 hover:border-indigo-500 disabled:opacity-40"
                >
                  <div
                    className="h-6 w-6 [&>svg]:h-full [&>svg]:w-full"
                    dangerouslySetInnerHTML={{ __html: ic.svg(iconColor) }}
                  />
                  <span className="truncate text-[10px]">{ic.label}</span>
                </button>
              ))}
            </div>
            <label className="block cursor-pointer rounded-xl border border-dashed border-slate-700 p-3 text-center font-medium hover:border-indigo-500">
              + Upload Custom SVG Icon
              <input
                type="file"
                accept="image/svg+xml,.svg"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f && activeDocument) onUploadSvgIcon(f);
                  e.currentTarget.value = '';
                }}
              />
            </label>
          </div>
        )}

        {/* ANNOTATIONS TAB */}
        {activeLeftTab === 'annotations' && (
          <div className="space-y-4">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Annotations & Markup
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['highlight', 'Highlight'],
                  ['underline', 'Underline'],
                  ['strikethrough', 'Strikeout'],
                  ['sticky_note', 'Sticky Note'],
                  ['comment', 'Comment'],
                  ['measure', 'Measure'],
                  ['whiteout', 'Whiteout'],
                  ['redact', 'Redact'],
                ] as const
              ).map(([tool, label]) => (
                <button
                  key={tool}
                  type="button"
                  disabled={!activeDocument}
                  onClick={() => setActiveTool(tool)}
                  className="rounded-xl border border-slate-800 px-2.5 py-2 font-medium hover:border-indigo-500 disabled:opacity-40"
                >
                  {label}
                </button>
              ))}
            </div>

            <div>
              <h4 className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <Stamp className="h-3.5 w-3.5" /> Stamps
              </h4>
              <div className="grid grid-cols-2 gap-1.5">
                {STAMPS.map((st) => (
                  <button
                    key={st}
                    type="button"
                    disabled={!activeDocument}
                    onClick={() =>
                      addLayer({
                        id: `layer_${crypto.randomUUID().slice(0, 8)}`,
                        name: `Stamp: ${st}`,
                        type: 'stamp',
                        pageIndex: currentPage,
                        x: 160,
                        y: 160,
                        width: 140,
                        height: 44,
                        rotation: -12,
                        opacity: 0.9,
                        visible: true,
                        locked: false,
                        stampLabel: st,
                        color: st === 'APPROVED' ? '#16a34a' : '#dc2626',
                      })
                    }
                    className="rounded-lg border border-rose-500/40 py-1.5 text-[10px] font-bold tracking-wider text-rose-400 hover:bg-rose-500/10"
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Signatures
              </h4>
              <button
                type="button"
                disabled={!activeDocument}
                onClick={onOpenSignatureModal}
                className="w-full rounded-xl bg-indigo-600 py-2 font-semibold text-white hover:bg-indigo-500 disabled:opacity-40"
              >
                + Draw Signature
              </button>
            </div>
          </div>
        )}

        {/* LAYERS TAB */}
        {activeLeftTab === 'layers' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Layers
              </h3>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={groupSelected}
                  title="Group Selected"
                  className="rounded p-1 hover:bg-slate-800/60"
                >
                  <Group className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={ungroupSelected}
                  title="Ungroup Selected"
                  className="rounded p-1 hover:bg-slate-800/60"
                >
                  <Ungroup className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Overlay Layers (top-most first) */}
            <div className="space-y-1.5">
              {[...layers]
                .sort((a, b) => b.zIndex - a.zIndex)
                .map((layer) => {
                  const selected = selectedIds.includes(layer.id);
                  return (
                    <div
                      key={layer.id}
                      onClick={(e) => {
                        if (e.shiftKey || e.metaKey || e.ctrlKey) toggleSelect(layer.id);
                        else selectOnly(layer.id);
                        onJumpToPage(layer.pageIndex);
                      }}
                      className={`flex cursor-pointer items-center justify-between rounded-lg border px-2 py-1.5 ${
                        selected
                          ? 'border-indigo-500 bg-indigo-500/15'
                          : 'border-slate-800/80 hover:border-slate-700'
                      }`}
                    >
                      <div className="min-w-0 flex-1 pr-1">
                        <div className="truncate font-medium">
                          {layer.name}
                          {layer.groupId && (
                            <span className="ml-1 text-[9px] text-indigo-400">[{layer.groupId}]</span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {layer.type} · P{layer.pageIndex + 1}
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => reorderLayer(layer.id, 'forward')}
                          title="Move Up"
                          className="rounded p-1 hover:bg-slate-800"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => reorderLayer(layer.id, 'backward')}
                          title="Move Down"
                          className="rounded p-1 hover:bg-slate-800"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => duplicateLayer(layer.id)}
                          title="Duplicate"
                          className="rounded p-1 hover:bg-slate-800"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => updateLayer(layer.id, { visible: !layer.visible })}
                          title="Toggle Visibility"
                          className="rounded p-1 hover:bg-slate-800"
                        >
                          {layer.visible ? (
                            <Eye className="h-3 w-3" />
                          ) : (
                            <EyeOff className="h-3 w-3 text-slate-500" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => updateLayer(layer.id, { locked: !layer.locked })}
                          title="Toggle Lock"
                          className="rounded p-1 hover:bg-slate-800"
                        >
                          {layer.locked ? (
                            <Lock className="h-3 w-3 text-amber-400" />
                          ) : (
                            <Unlock className="h-3 w-3 text-slate-400" />
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}

              {/* Text Edits as Layers */}
              {textEdits.map((te) => (
                <div
                  key={te.id}
                  onClick={() => selectOnly(te.id)}
                  className={`flex cursor-pointer items-center justify-between rounded-lg border px-2 py-1.5 ${
                    selectedIds.includes(te.id)
                      ? 'border-indigo-500 bg-indigo-500/15'
                      : 'border-slate-800/80'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{te.name}</div>
                    <div className="text-[10px] text-indigo-400">
                      Text Edit ({te.mode}) · P{te.pageIndex + 1}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateTextEdit(te.id, { visible: !te.visible });
                    }}
                    className="rounded p-1 hover:bg-slate-800"
                  >
                    {te.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                  </button>
                </div>
              ))}

              {/* Redactions as Layers */}
              {redactions.map((red) => (
                <div
                  key={red.id}
                  onClick={() => selectOnly(red.id)}
                  className={`flex cursor-pointer items-center justify-between rounded-lg border px-2 py-1.5 ${
                    selectedIds.includes(red.id)
                      ? 'border-rose-500 bg-rose-500/15'
                      : 'border-slate-800/80'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-rose-300">{red.name}</div>
                    <div className="text-[10px] text-slate-400">Redaction · P{red.pageIndex + 1}</div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateRedaction(red.id, { visible: !red.visible });
                    }}
                    className="rounded p-1 hover:bg-slate-800"
                  >
                    {red.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                  </button>
                </div>
              ))}

              {/* Base Original PDF Layer */}
              <div className="flex items-center justify-between rounded-lg border border-slate-700/60 bg-slate-900/40 px-2.5 py-2">
                <div>
                  <div className="font-semibold">Original PDF Content</div>
                  <div className="text-[10px] text-slate-400">Recoverable base layer</div>
                </div>
                <button
                  type="button"
                  onClick={toggleOriginalLayer}
                  className="rounded p-1 hover:bg-slate-800"
                >
                  {showOriginalLayer ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ADVANCED TOOLS TAB */}
        {activeLeftTab === 'tools' && (
          <div className="space-y-4">
            {/* Search & Find/Replace */}
            <div className="space-y-2 rounded-xl border border-slate-800 p-2.5">
              <h4 className="flex items-center gap-1.5 font-bold text-slate-300">
                <Search className="h-3.5 w-3.5 text-indigo-400" /> Search & Replace
              </h4>
              <div className="flex gap-1">
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search PDF text..."
                  className="w-full rounded-lg border border-slate-700 bg-transparent px-2 py-1 outline-none"
                />
                <button
                  type="button"
                  disabled={!activeDocument}
                  onClick={() => onSearchPdf(searchInput)}
                  className="rounded-lg bg-indigo-600 px-2.5 py-1 font-semibold text-white"
                >
                  Find
                </button>
              </div>
              {searchHits.length > 0 && (
                <div className="max-h-24 space-y-1 overflow-y-auto text-[10px]">
                  {searchHits.map((h, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => onJumpToPage(h.page_index)}
                      className="block w-full truncate rounded bg-slate-900 px-1.5 py-1 text-left hover:bg-slate-800"
                    >
                      P{h.page_index + 1}: {h.snippet}
                    </button>
                  ))}
                </div>
              )}

              <div className="border-t border-slate-800 pt-2">
                <input
                  type="text"
                  value={findText}
                  onChange={(e) => setFindText(e.target.value)}
                  placeholder="Find text..."
                  className="mb-1.5 w-full rounded-lg border border-slate-700 bg-transparent px-2 py-1 outline-none"
                />
                <input
                  type="text"
                  value={replaceText}
                  onChange={(e) => setReplaceText(e.target.value)}
                  placeholder="Replace with..."
                  className="mb-1.5 w-full rounded-lg border border-slate-700 bg-transparent px-2 py-1 outline-none"
                />
                <label className="mb-1.5 flex items-center gap-2 text-[11px]">
                  <input
                    type="checkbox"
                    checked={caseSensitive}
                    onChange={(e) => setCaseSensitive(e.target.checked)}
                  />
                  Case sensitive
                </label>
                <button
                  type="button"
                  disabled={!activeDocument || !findText}
                  onClick={() => onFindReplace(findText, replaceText, caseSensitive)}
                  className="w-full rounded-lg border border-indigo-500/50 bg-indigo-500/15 py-1.5 font-semibold text-indigo-300 hover:bg-indigo-500/25"
                >
                  Replace All in Document
                </button>
              </div>
            </div>

            {/* Watermark */}
            <div className="space-y-2 rounded-xl border border-slate-800 p-2.5">
              <label className="flex items-center justify-between font-bold text-slate-300">
                <span className="flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-amber-400" /> Watermark
                </span>
                <input
                  type="checkbox"
                  checked={watermark.enabled}
                  onChange={(e) => setWatermark({ enabled: e.target.checked })}
                />
              </label>
              {watermark.enabled && (
                <div className="space-y-1.5">
                  <input
                    type="text"
                    value={watermark.text}
                    onChange={(e) => setWatermark({ text: e.target.value })}
                    className="w-full rounded-lg border border-slate-700 bg-transparent px-2 py-1"
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="number"
                      value={watermark.fontSize}
                      onChange={(e) => setWatermark({ fontSize: Number(e.target.value) || 48 })}
                      className="rounded-lg border border-slate-700 bg-transparent px-2 py-1"
                    />
                    <input
                      type="color"
                      value={watermark.color}
                      onChange={(e) => setWatermark({ color: e.target.value })}
                      className="h-7 w-full rounded bg-transparent"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Header / Footer & Page Numbers */}
            <div className="space-y-2 rounded-xl border border-slate-800 p-2.5">
              <label className="flex items-center justify-between font-bold text-slate-300">
                <span>Headers & Footers</span>
                <input
                  type="checkbox"
                  checked={headerFooter.enabled}
                  onChange={(e) => setHeaderFooter({ enabled: e.target.checked })}
                />
              </label>
              {headerFooter.enabled && (
                <div className="space-y-1.5">
                  <input
                    type="text"
                    placeholder="Header Center"
                    value={headerFooter.headerCenter}
                    onChange={(e) => setHeaderFooter({ headerCenter: e.target.value })}
                    className="w-full rounded-lg border border-slate-700 bg-transparent px-2 py-1"
                  />
                  <input
                    type="text"
                    placeholder="Footer Center"
                    value={headerFooter.footerCenter}
                    onChange={(e) => setHeaderFooter({ footerCenter: e.target.value })}
                    className="w-full rounded-lg border border-slate-700 bg-transparent px-2 py-1"
                  />
                </div>
              )}

              <label className="flex items-center justify-between border-t border-slate-800 pt-2 font-bold text-slate-300">
                <span>Page Numbers</span>
                <input
                  type="checkbox"
                  checked={pageNumbers.enabled}
                  onChange={(e) => setPageNumbers({ enabled: e.target.checked })}
                />
              </label>
              {pageNumbers.enabled && (
                <select
                  value={pageNumbers.position}
                  onChange={(e) =>
                    setPageNumbers({
                      position: e.target.value as typeof pageNumbers.position,
                    })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1"
                >
                  <option value="bottom-center">Bottom Center</option>
                  <option value="bottom-right">Bottom Right</option>
                  <option value="bottom-left">Bottom Left</option>
                  <option value="top-center">Top Center</option>
                  <option value="top-right">Top Right</option>
                </select>
              )}
            </div>

            {/* Page Labels, Compress, Split, Merge */}
            <div className="space-y-2 rounded-xl border border-slate-800 p-2.5">
              <h4 className="font-bold text-slate-300">Document Utilities</h4>
              <button
                type="button"
                disabled={!activeDocument}
                onClick={onCompressPdf}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-700 py-1.5 hover:bg-slate-800 disabled:opacity-40"
              >
                <Minimize2 className="h-3.5 w-3.5" /> Compress Working PDF
              </button>

              <div className="flex gap-1">
                <input
                  type="text"
                  value={splitRange}
                  onChange={(e) => setSplitRange(e.target.value)}
                  placeholder="Pages e.g. 1,2"
                  className="w-full rounded-lg border border-slate-700 bg-transparent px-2 py-1"
                />
                <button
                  type="button"
                  disabled={!activeDocument}
                  onClick={() => {
                    const idxs = splitRange
                      .split(',')
                      .map((n) => parseInt(n.trim(), 10) - 1)
                      .filter((n) => !Number.isNaN(n) && n >= 0 && n < pageCount);
                    if (idxs.length > 0) void onSplitPages(idxs);
                  }}
                  className="flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 hover:bg-slate-800"
                >
                  <Scissors className="h-3.5 w-3.5" /> Split
                </button>
              </div>

              <label className="block cursor-pointer rounded-lg border border-slate-700 py-1.5 text-center hover:bg-slate-800">
                Merge Multiple PDFs
                <input
                  type="file"
                  multiple
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    const list = Array.from(e.target.files || []);
                    if (list.length >= 2) void onMergePdfs(list);
                    e.currentTarget.value = '';
                  }}
                />
              </label>

              <div className="flex gap-1 border-t border-slate-800 pt-2">
                <select
                  value={labelStyle}
                  onChange={(e) => setLabelStyle(e.target.value as typeof labelStyle)}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-1.5 py-1"
                >
                  <option value="D">1,2,3</option>
                  <option value="r">i,ii,iii</option>
                  <option value="R">I,II,III</option>
                  <option value="a">a,b,c</option>
                </select>
                <input
                  type="text"
                  value={labelPrefix}
                  onChange={(e) => setLabelPrefix(e.target.value)}
                  placeholder="Prefix"
                  className="w-full rounded-lg border border-slate-700 bg-transparent px-2 py-1"
                />
                <button
                  type="button"
                  disabled={!activeDocument}
                  onClick={() => onSetPageLabels(labelStyle, labelPrefix, 1)}
                  className="rounded-lg bg-slate-800 px-2 py-1 font-medium"
                >
                  Label
                </button>
              </div>
            </div>

            {/* Version History */}
            <div className="space-y-2 rounded-xl border border-slate-800 p-2.5">
              <div className="flex items-center justify-between">
                <h4 className="flex items-center gap-1.5 font-bold text-slate-300">
                  <History className="h-3.5 w-3.5 text-sky-400" /> History ({versions.length})
                </h4>
                <button
                  type="button"
                  disabled={!activeDocument}
                  onClick={onRestoreOriginal}
                  className="text-[10px] text-amber-400 hover:underline disabled:opacity-40"
                >
                  Restore Original
                </button>
              </div>
              <div className="max-h-40 space-y-1 overflow-y-auto">
                {versions.map((v) => (
                  <div
                    key={v.id}
                    className="flex items-center justify-between rounded-lg border border-slate-800/80 px-2 py-1"
                  >
                    <div className="min-w-0 pr-1">
                      <div className="truncate font-medium">
                        v{v.version_number} · {v.label}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {(v.file_size / 1024).toFixed(1)} KB
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRestoreVersion(v.id)}
                      className="rounded bg-slate-800 px-2 py-0.5 text-[10px] hover:bg-indigo-600 hover:text-white"
                    >
                      Restore
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </aside>
      )}
    </div>
  );
}
