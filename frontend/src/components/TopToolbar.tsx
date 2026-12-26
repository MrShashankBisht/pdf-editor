import React, { useState } from 'react';
import {
  Download,
  Eraser,
  FileUp,
  FolderOpen,
  Hand,
  Highlighter,
  Image as ImageIcon,
  Layers,
  Minus,
  MousePointer2,
  PenTool,
  Plus,
  Redo2,
  Save,
  ShieldAlert,
  ShieldCheck,
  Shapes,
  Sparkles,
  Sun,
  Moon,
  Type,
  TextCursorInput,
  Undo2,
  SlidersHorizontal,
} from 'lucide-react';
import { useEditorStore } from '../stores/editorStore';
import type { ToolType } from '../types/editor';
import { navigateToRoute } from '../utils/routing';

interface TopToolbarProps {
  onUploadFile: (file: File) => void;
  onSaveSession: (createVersion?: boolean) => void;
  onOpenExportModal: () => void;
  onOpenDocsModal: () => void;
  onRenameDocument: (title: string) => void;
}

const TOOL_BUTTONS: Array<{ id: ToolType; label: string; icon: React.ReactNode; shortcut: string }> = [
  { id: 'select', label: 'Select', icon: <MousePointer2 className="h-4 w-4" />, shortcut: 'V' },
  { id: 'hand', label: 'Pan', icon: <Hand className="h-4 w-4" />, shortcut: 'H' },
  { id: 'edit_text', label: 'Edit Text', icon: <TextCursorInput className="h-4 w-4" />, shortcut: 'E' },
  { id: 'add_text', label: 'Add Text', icon: <Type className="h-4 w-4" />, shortcut: 'T' },
  { id: 'image', label: 'Images', icon: <ImageIcon className="h-4 w-4" />, shortcut: 'I' },
  { id: 'shape', label: 'Shapes', icon: <Shapes className="h-4 w-4" />, shortcut: 'S' },
  { id: 'draw', label: 'Draw', icon: <PenTool className="h-4 w-4" />, shortcut: 'D' },
  { id: 'highlight', label: 'Highlight', icon: <Highlighter className="h-4 w-4" />, shortcut: 'M' },
  { id: 'whiteout', label: 'Whiteout', icon: <Eraser className="h-4 w-4" />, shortcut: 'W' },
  { id: 'redact', label: 'Redact', icon: <ShieldAlert className="h-4 w-4" />, shortcut: 'R' },
];

export function TopToolbar({
  onUploadFile,
  onSaveSession,
  onOpenExportModal,
  onOpenDocsModal,
  onRenameDocument,
}: TopToolbarProps) {
  const activeDocument = useEditorStore((s) => s.activeDocument);
  const activeTool = useEditorStore((s) => s.activeTool);
  const setActiveTool = useEditorStore((s) => s.setActiveTool);
  const zoom = useEditorStore((s) => s.zoom);
  const setZoom = useEditorStore((s) => s.setZoom);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const past = useEditorStore((s) => s.past);
  const future = useEditorStore((s) => s.future);
  const theme = useEditorStore((s) => s.theme);
  const setTheme = useEditorStore((s) => s.setTheme);
  const autosaveStatus = useEditorStore((s) => s.autosaveStatus);
  const setActiveLeftTab = useEditorStore((s) => s.setActiveLeftTab);
  const rightDrawerOpen = useEditorStore((s) => s.rightDrawerOpen);
  const setRightDrawerOpen = useEditorStore((s) => s.setRightDrawerOpen);
  const selectedIds = useEditorStore((s) => s.selectedIds);

  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');

  const isDark = theme === 'dark';

  const renderToolButtons = () =>
    TOOL_BUTTONS.map((btn) => {
      const active = activeTool === btn.id;
      return (
        <button
          key={btn.id}
          type="button"
          onClick={() => {
            setActiveTool(btn.id);
            if (btn.id === 'shape') setActiveLeftTab('shapes');
            if (btn.id === 'image') setActiveLeftTab('images');
            if (btn.id === 'edit_text' || btn.id === 'add_text') setActiveLeftTab('text');
          }}
          title={`${btn.label} (${btn.shortcut})`}
          className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-medium transition ${
            active
              ? btn.id === 'redact'
                ? 'bg-rose-600 text-white shadow'
                : 'bg-indigo-600 text-white shadow'
              : isDark
                ? 'text-slate-300 hover:bg-slate-800'
                : 'text-slate-700 hover:bg-white'
          }`}
        >
          {btn.icon}
          <span className="hidden xl:inline">{btn.label}</span>
        </button>
      );
    });

  return (
    <header
      className={`shrink-0 border-b ${
        isDark
          ? 'border-slate-800 bg-slate-950 text-slate-100'
          : 'border-slate-200 bg-white text-slate-900'
      }`}
    >
      <div className="flex h-12 items-center justify-between gap-1.5 px-2 sm:px-3">
        {/* Left: Brand + Document Title */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-gradient-to-tr from-indigo-600 to-violet-500 px-2 py-1.5 text-white shadow-sm sm:px-2.5">
            <Sparkles className="h-4 w-4 shrink-0" />
            <span className="hidden text-xs font-bold tracking-wide sm:inline">PDF Studio</span>
          </div>

          <button
            type="button"
            onClick={onOpenDocsModal}
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2 py-1.5 text-xs font-medium transition sm:px-2.5 ${
              isDark
                ? 'border-slate-800 bg-slate-900 hover:bg-slate-800'
                : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
            }`}
            title="Documents & Workspace Account"
          >
            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
            <span className="hidden md:inline">Library</span>
          </button>

          <label
            className={`flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-2 py-1.5 text-xs font-medium transition sm:px-2.5 ${
              isDark
                ? 'border-slate-800 bg-slate-900 hover:bg-slate-800'
                : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
            }`}
            title="Upload PDF"
          >
            <FileUp className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span className="hidden sm:inline">Open PDF</span>
            <input
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUploadFile(f);
                e.currentTarget.value = '';
              }}
            />
          </label>

          {activeDocument && (
            <div className="hidden min-w-0 items-center gap-1.5 lg:flex">
              {editingTitle ? (
                <input
                  autoFocus
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onBlur={() => {
                    setEditingTitle(false);
                    if (titleDraft.trim() && titleDraft.trim() !== activeDocument.title) {
                      onRenameDocument(titleDraft.trim());
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.currentTarget.blur();
                    }
                  }}
                  className="w-40 rounded border border-indigo-500 bg-transparent px-2 py-0.5 text-xs font-medium outline-none"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setTitleDraft(activeDocument.title);
                    setEditingTitle(true);
                  }}
                  className="max-w-[160px] truncate rounded px-1.5 py-0.5 text-xs font-semibold hover:bg-slate-800/40"
                  title="Click to rename document"
                >
                  {activeDocument.title}
                </button>
              )}
              <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-medium text-indigo-400">
                v{activeDocument.current_version}
              </span>
            </div>
          )}
        </div>

        {/* Center (Desktop & Tablet): Primary Editing Tools */}
        <div
          className={`hidden items-center gap-0.5 overflow-x-auto rounded-xl border p-1 md:flex ${
            isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-slate-100'
          }`}
        >
          {renderToolButtons()}
        </div>

        {/* Right: Undo/Redo, Zoom, Save, Export, Properties, Theme */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              disabled={past.length === 0}
              onClick={undo}
              title="Undo (Ctrl/Cmd+Z)"
              className="rounded-lg p-1.5 hover:bg-slate-800/60 disabled:opacity-30"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={future.length === 0}
              onClick={redo}
              title="Redo (Ctrl/Cmd+Shift+Z)"
              className="rounded-lg p-1.5 hover:bg-slate-800/60 disabled:opacity-30"
            >
              <Redo2 className="h-4 w-4" />
            </button>
          </div>

          {/* Zoom Controls (md+) */}
          <div
            className={`hidden items-center rounded-lg border px-1 py-0.5 md:flex ${
              isDark ? 'border-slate-800 bg-slate-900' : 'border-slate-200 bg-slate-50'
            }`}
          >
            <button
              type="button"
              onClick={() => setZoom(zoom - 0.15)}
              className="rounded p-1 hover:bg-slate-800/40"
              title="Zoom Out"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <select
              value={String(Math.round(zoom * 100))}
              onChange={(e) => setZoom(Number(e.target.value) / 100)}
              className="bg-transparent px-1 text-center text-xs font-medium outline-none"
            >
              {[50, 75, 100, 115, 125, 150, 200, 300].map((pct) => (
                <option key={pct} value={pct} className="bg-slate-900 text-slate-100">
                  {pct}%
                </option>
              ))}
              {![50, 75, 100, 115, 125, 150, 200, 300].includes(Math.round(zoom * 100)) && (
                <option value={Math.round(zoom * 100)} className="bg-slate-900 text-slate-100">
                  {Math.round(zoom * 100)}%
                </option>
              )}
            </select>
            <button
              type="button"
              onClick={() => setZoom(zoom + 0.15)}
              className="rounded p-1 hover:bg-slate-800/40"
              title="Zoom In"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            disabled={!activeDocument}
            onClick={() => onSaveSession(true)}
            title="Save Session & Create Version Snapshot"
            className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2 py-1.5 text-xs font-medium transition disabled:opacity-40 sm:px-2.5 ${
              isDark
                ? 'border-slate-800 bg-slate-900 hover:bg-slate-800'
                : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
            }`}
          >
            <Save className="h-3.5 w-3.5 text-sky-400" />
            <span className="hidden sm:inline">
              {autosaveStatus === 'saving' ? 'Saving...' : 'Save'}
            </span>
          </button>

          <button
            type="button"
            disabled={!activeDocument}
            onClick={onOpenExportModal}
            className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-500 disabled:opacity-40 sm:px-3"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Export</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveLeftTab('layers')}
            title="Layers Panel"
            className="rounded-lg p-1.5 hover:bg-slate-800/50 md:hidden"
          >
            <Layers className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setRightDrawerOpen(!rightDrawerOpen)}
            title="Toggle Properties Panel"
            className={`relative rounded-lg p-1.5 hover:bg-slate-800/50 lg:hidden ${
              rightDrawerOpen ? 'bg-indigo-600 text-white' : ''
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
            {selectedIds.length > 0 && !rightDrawerOpen && (
              <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-indigo-400" />
            )}
          </button>

          <button
            type="button"
            onClick={() => navigateToRoute('admin')}
            title="Open Admin Panel"
            className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-1.5 text-xs font-medium transition ${
              isDark
                ? 'border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5 text-indigo-400" />
            <span className="hidden xl:inline">Admin</span>
          </button>

          <button
            type="button"
            onClick={() => setTheme(isDark ? 'light' : 'dark')}
            title="Toggle Dark/Light Theme"
            className="rounded-lg p-1.5 hover:bg-slate-800/50"
          >
            {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Scrollable Tool Strip (<md) */}
      <div
        className={`flex items-center gap-1 overflow-x-auto border-t px-2 py-1 md:hidden ${
          isDark ? 'border-slate-800/80 bg-slate-900/90' : 'border-slate-200 bg-slate-100/90'
        }`}
      >
        {renderToolButtons()}
      </div>
    </header>
  );
}
