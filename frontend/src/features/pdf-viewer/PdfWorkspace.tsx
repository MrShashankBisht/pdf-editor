import React, { useEffect, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Copy, ArrowUpToLine, ArrowDownToLine, Lock, Trash2, UploadCloud, FileText } from 'lucide-react';
import { useEditorStore } from '../../stores/editorStore';
import type { ImageInfo } from '../../types/editor';
import { PdfPageView } from './PdfPageView';

interface PdfWorkspaceProps {
  pdfDoc: PDFDocumentProxy | null;
  pdfError: string | null;
  onUploadFile: (file: File) => void;
  onSelectExistingImage: (img: ImageInfo) => void;
}

export function PdfWorkspace({
  pdfDoc,
  pdfError: error,
  onUploadFile,
  onSelectExistingImage,
}: PdfWorkspaceProps) {
  const activeDocument = useEditorStore((s) => s.activeDocument);
  const inspection = useEditorStore((s) => s.inspection);
  const isLoadingDoc = useEditorStore((s) => s.isLoadingDoc);
  const theme = useEditorStore((s) => s.theme);

  const selectOnly = useEditorStore((s) => s.selectOnly);
  const duplicateLayer = useEditorStore((s) => s.duplicateLayer);
  const reorderLayer = useEditorStore((s) => s.reorderLayer);
  const updateLayer = useEditorStore((s) => s.updateLayer);
  const deleteSelected = useEditorStore((s) => s.deleteSelected);
  const layers = useEditorStore((s) => s.layers);

  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; id: string } | null>(null);

  useEffect(() => {
    const close = () => setContextMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onUploadFile(file);
  };

  if (!activeDocument || !pdfDoc) {
    return (
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingOver(true);
        }}
        onDragLeave={() => setIsDraggingOver(false)}
        onDrop={handleDrop}
        className={`flex flex-1 flex-col items-center justify-center p-4 sm:p-8 transition ${
          theme === 'dark' ? 'bg-slate-950 text-slate-200' : 'bg-slate-100 text-slate-800'
        }`}
      >
        <div
          className={`flex max-w-xl flex-col items-center rounded-2xl border-2 border-dashed p-6 sm:p-12 text-center transition ${
            isDraggingOver
              ? 'border-indigo-500 bg-indigo-500/10'
              : theme === 'dark'
                ? 'border-slate-700 bg-slate-900/60'
                : 'border-slate-300 bg-white'
          }`}
        >
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-600/20 text-indigo-400">
            {isLoadingDoc ? <FileText className="h-8 w-8 animate-pulse" /> : <UploadCloud className="h-8 w-8" />}
          </div>
          <h2 className="text-2xl font-bold tracking-tight">
            {isLoadingDoc ? 'Loading PDF Document...' : 'Open a PDF to Start Editing'}
          </h2>
          <p className="mt-2 text-sm text-slate-400">
            Drag and drop any PDF here, or select a file from your computer. Supports native text
            editing, image replacement, vector shapes, secure redaction, layers, and lossless export.
          </p>
          {error && <p className="mt-3 text-sm text-rose-400">{error}</p>}
          <label className="mt-6 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition hover:bg-indigo-500">
            <UploadCloud className="h-4 w-4" />
            Choose PDF File
            <input
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUploadFile(f);
              }}
            />
          </label>
          <div className="mt-6 flex flex-wrap justify-center gap-3 text-xs text-slate-400">
            <span className="rounded-full border border-slate-700/60 px-2.5 py-1">Preserves Layout & Vectors</span>
            <span className="rounded-full border border-slate-700/60 px-2.5 py-1">Verified Secure Redaction</span>
            <span className="rounded-full border border-slate-700/60 px-2.5 py-1">Version History</span>
          </div>
        </div>
      </div>
    );
  }

  const targetLayer = contextMenu ? layers.find((l) => l.id === contextMenu.id) : null;

  return (
    <div
      id="pdf-workspace-scroll"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingOver(true);
      }}
      onDragLeave={() => setIsDraggingOver(false)}
      onDrop={handleDrop}
      className={`relative flex-1 overflow-auto p-2 sm:p-6 ${
        theme === 'dark' ? 'bg-slate-900/90' : 'bg-slate-200/80'
      }`}
    >
      {Array.from({ length: pdfDoc.numPages }).map((_, idx) => (
        <div key={idx} id={`pdf-page-${idx}`}>
          <PdfPageView
            pdfDoc={pdfDoc}
            pageIndex={idx}
            pageInfo={inspection?.pages[idx]}
            onSelectExistingImage={onSelectExistingImage}
            onContextMenuObject={(e, id) => {
              e.preventDefault();
              e.stopPropagation();
              selectOnly(id);
              setContextMenu({ x: e.clientX, y: e.clientY, id });
            }}
          />
        </div>
      ))}

      {contextMenu && (
        <div
          style={{ left: contextMenu.x, top: contextMenu.y }}
          className="fixed z-50 w-48 rounded-xl border border-slate-700 bg-slate-900 p-1.5 text-xs text-slate-200 shadow-2xl"
        >
          {targetLayer && (
            <>
              <button
                type="button"
                onClick={() => duplicateLayer(targetLayer.id)}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-slate-800"
              >
                <Copy className="h-3.5 w-3.5" /> Duplicate
              </button>
              <button
                type="button"
                onClick={() => reorderLayer(targetLayer.id, 'front')}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-slate-800"
              >
                <ArrowUpToLine className="h-3.5 w-3.5" /> Bring to Front
              </button>
              <button
                type="button"
                onClick={() => reorderLayer(targetLayer.id, 'back')}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-slate-800"
              >
                <ArrowDownToLine className="h-3.5 w-3.5" /> Send to Back
              </button>
              <button
                type="button"
                onClick={() => updateLayer(targetLayer.id, { locked: !targetLayer.locked }, true)}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-slate-800"
              >
                <Lock className="h-3.5 w-3.5" /> {targetLayer.locked ? 'Unlock' : 'Lock Layer'}
              </button>
              <div className="my-1 border-t border-slate-800" />
            </>
          )}
          <button
            type="button"
            onClick={() => deleteSelected()}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-rose-400 hover:bg-rose-500/10"
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete
          </button>
        </div>
      )}
    </div>
  );
}
