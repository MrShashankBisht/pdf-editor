import { ChevronLeft, ChevronRight, Minus, Plus, ShieldCheck } from 'lucide-react';
import { useEditorStore } from '../stores/editorStore';

interface StatusBarProps {
  onJumpToPage: (pageIndex: number) => void;
}

export function StatusBar({ onJumpToPage }: StatusBarProps) {
  const activeDocument = useEditorStore((s) => s.activeDocument);
  const currentPage = useEditorStore((s) => s.currentPage);
  const zoom = useEditorStore((s) => s.zoom);
  const setZoom = useEditorStore((s) => s.setZoom);
  const statusMessage = useEditorStore((s) => s.statusMessage);
  const autosaveStatus = useEditorStore((s) => s.autosaveStatus);
  const isDirty = useEditorStore((s) => s.isDirty);
  const redactions = useEditorStore((s) => s.redactions);
  const theme = useEditorStore((s) => s.theme);

  const totalPages = activeDocument?.page_count || 0;
  const isDark = theme === 'dark';

  return (
    <footer
      className={`flex h-8 shrink-0 items-center justify-between gap-2 border-t px-2.5 text-[11px] sm:px-4 ${
        isDark
          ? 'border-slate-800 bg-slate-950 text-slate-400'
          : 'border-slate-200 bg-white text-slate-600'
      }`}
    >
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <span className="flex min-w-0 items-center gap-1.5 truncate">
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              autosaveStatus === 'saving'
                ? 'animate-pulse bg-amber-400'
                : autosaveStatus === 'error'
                  ? 'bg-rose-500'
                  : isDirty
                    ? 'bg-sky-400'
                    : 'bg-emerald-500'
            }`}
          />
          <span className="truncate">
            {autosaveStatus === 'saving'
              ? 'Autosaving...'
              : isDirty
                ? 'Unsaved edits'
                : statusMessage}
          </span>
        </span>

        {redactions.length > 0 && (
          <span className="hidden items-center gap-1 rounded bg-rose-500/15 px-2 py-0.5 text-rose-400 sm:inline-flex">
            <ShieldCheck className="h-3 w-3" />
            {redactions.length} redaction region(s) queued
          </span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-4">
        {totalPages > 0 && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={currentPage <= 0}
              onClick={() => onJumpToPage(currentPage - 1)}
              className="rounded p-0.5 hover:bg-slate-800/40 disabled:opacity-30"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="whitespace-nowrap">
              <span className="hidden sm:inline">Page </span>
              <strong>{currentPage + 1}</strong> / <strong>{totalPages}</strong>
            </span>
            <button
              type="button"
              disabled={currentPage >= totalPages - 1}
              onClick={() => onJumpToPage(currentPage + 1)}
              className="rounded p-0.5 hover:bg-slate-800/40 disabled:opacity-30"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom(zoom - 0.15)}
            className="rounded p-0.5 hover:bg-slate-800/40 md:hidden"
            title="Zoom Out"
          >
            <Minus className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1.0)}
            className="whitespace-nowrap hover:underline"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setZoom(zoom + 0.15)}
            className="rounded p-0.5 hover:bg-slate-800/40 md:hidden"
            title="Zoom In"
          >
            <Plus className="h-3 w-3" />
          </button>
        </div>
      </div>
    </footer>
  );
}
