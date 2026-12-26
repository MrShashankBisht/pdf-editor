import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  FlipHorizontal,
  FlipVertical,
  Italic,
  Strikethrough,
  Trash2,
  Underline,
  X,
} from 'lucide-react';
import { useEditorStore } from '../stores/editorStore';
import { recolorSvg } from '../utils/iconsLibrary';

export function RightPropertiesPanel() {
  const theme = useEditorStore((s) => s.theme);
  const selectedIds = useEditorStore((s) => s.selectedIds);
  const layers = useEditorStore((s) => s.layers);
  const textEdits = useEditorStore((s) => s.textEdits);
  const imageEdits = useEditorStore((s) => s.imageEdits);
  const redactions = useEditorStore((s) => s.redactions);

  const updateLayer = useEditorStore((s) => s.updateLayer);
  const updateTextEdit = useEditorStore((s) => s.updateTextEdit);
  const updateImageEdit = useEditorStore((s) => s.updateImageEdit);
  const updateRedaction = useEditorStore((s) => s.updateRedaction);
  const deleteSelected = useEditorStore((s) => s.deleteSelected);

  const showGrid = useEditorStore((s) => s.showGrid);
  const snapToGrid = useEditorStore((s) => s.snapToGrid);
  const gridSize = useEditorStore((s) => s.gridSize);
  const showRulers = useEditorStore((s) => s.showRulers);
  const showMargins = useEditorStore((s) => s.showMargins);
  const marginPt = useEditorStore((s) => s.marginPt);
  const showGuides = useEditorStore((s) => s.showGuides);
  const setViewOption = useEditorStore((s) => s.setViewOption);
  const setGridSize = useEditorStore((s) => s.setGridSize);
  const setMarginPt = useEditorStore((s) => s.setMarginPt);
  const rightDrawerOpen = useEditorStore((s) => s.rightDrawerOpen);
  const setRightDrawerOpen = useEditorStore((s) => s.setRightDrawerOpen);

  const isDark = theme === 'dark';
  const primaryId = selectedIds[0];
  const selectedLayer = primaryId ? layers.find((l) => l.id === primaryId) : undefined;
  const selectedTextEdit = primaryId ? textEdits.find((t) => t.id === primaryId) : undefined;
  const selectedImageEdit = primaryId ? imageEdits.find((im) => im.id === primaryId) : undefined;
  const selectedRedaction = primaryId ? redactions.find((r) => r.id === primaryId) : undefined;

  const panelCls = `${
    rightDrawerOpen
      ? 'fixed inset-y-0 right-0 z-40 block w-80 max-w-[88vw] shadow-2xl'
      : 'hidden'
  } lg:static lg:block lg:w-72 shrink-0 overflow-y-auto border-l p-3.5 text-xs ${
    isDark
      ? 'border-slate-800 bg-slate-950 text-slate-200'
      : 'border-slate-200 bg-white text-slate-800'
  }`;

  const inputCls = `w-full rounded-lg border px-2 py-1.5 text-xs outline-none ${
    isDark
      ? 'border-slate-800 bg-slate-900 text-slate-100 focus:border-indigo-500'
      : 'border-slate-200 bg-slate-50 text-slate-900 focus:border-indigo-500'
  }`;

  if (!selectedLayer && !selectedTextEdit && !selectedImageEdit && !selectedRedaction) {
    return (
      <>
        {rightDrawerOpen && (
          <div
            onClick={() => setRightDrawerOpen(false)}
            className="fixed inset-0 z-30 bg-black/50 lg:hidden"
          />
        )}
        <aside className={panelCls}>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Workspace & Canvas
            </h3>
            <button
              type="button"
              onClick={() => setRightDrawerOpen(false)}
              className="rounded p-1 hover:bg-slate-800/50 lg:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        <div className="space-y-3">
          {[
            { key: 'showRulers' as const, label: 'Show Rulers', val: showRulers },
            { key: 'showGrid' as const, label: 'Show Grid', val: showGrid },
            { key: 'snapToGrid' as const, label: 'Snap to Grid', val: snapToGrid },
            { key: 'showGuides' as const, label: 'Alignment Guides', val: showGuides },
            { key: 'showMargins' as const, label: 'Show Page Margins', val: showMargins },
          ].map((opt) => (
            <label key={opt.key} className="flex items-center justify-between">
              <span>{opt.label}</span>
              <input
                type="checkbox"
                checked={opt.val}
                onChange={(e) => setViewOption(opt.key, e.target.checked)}
                className="h-4 w-4 rounded accent-indigo-600"
              />
            </label>
          ))}

          <div>
            <label className="mb-1 block text-slate-400">Grid Size ({gridSize} pt)</label>
            <input
              type="range"
              min={4}
              max={48}
              value={gridSize}
              onChange={(e) => setGridSize(Number(e.target.value))}
              className="w-full accent-indigo-600"
            />
          </div>

          <div>
            <label className="mb-1 block text-slate-400">Margin Guide ({marginPt} pt)</label>
            <input
              type="range"
              min={12}
              max={108}
              value={marginPt}
              onChange={(e) => setMarginPt(Number(e.target.value))}
              className="w-full accent-indigo-600"
            />
          </div>

          <div className="rounded-xl border border-slate-800/60 bg-indigo-500/5 p-3 text-[11px] text-slate-400">
            Select any object, text box, shape, or redaction on the page to inspect and edit its
            properties. Shift+Click selects multiple objects.
          </div>
        </div>
      </aside>
      </>
    );
  }

  return (
    <>
      {rightDrawerOpen && (
        <div
          onClick={() => setRightDrawerOpen(false)}
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
        />
      )}
      <aside className={panelCls}>
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          {selectedIds.length > 1
            ? `${selectedIds.length} Selected`
            : selectedTextEdit
              ? 'Existing PDF Text'
              : selectedImageEdit
                ? 'Embedded Image Edit'
                : selectedRedaction
                  ? 'Secure Redaction'
                  : `${selectedLayer?.type.toUpperCase()} Properties`}
        </h3>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={deleteSelected}
            title="Delete selected"
            className="rounded p-1 text-rose-400 hover:bg-rose-500/10"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setRightDrawerOpen(false)}
            className="rounded p-1 hover:bg-slate-800/50 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Existing Text Edit Inspector */}
      {selectedTextEdit && (
        <div className="space-y-3">
          <div className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 p-2 text-[11px]">
            <label className="mb-1 block font-semibold text-indigo-300">Editing Strategy</label>
            <select
              value={selectedTextEdit.mode}
              onChange={(e) =>
                updateTextEdit(
                  selectedTextEdit.id,
                  { mode: e.target.value as 'native' | 'overlay' },
                  true
                )
              }
              className={inputCls}
            >
              <option value="native">Native PDF Replacement (removes original glyphs)</option>
              <option value="overlay">Overlay Box (keeps original PDF underneath)</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-slate-400">Content</label>
            <textarea
              rows={3}
              value={selectedTextEdit.newText}
              onChange={(e) => updateTextEdit(selectedTextEdit.id, { newText: e.target.value })}
              className={inputCls}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-slate-400">Font Family</label>
              <select
                value={selectedTextEdit.fontFamily}
                onChange={(e) =>
                  updateTextEdit(selectedTextEdit.id, { fontFamily: e.target.value }, true)
                }
                className={inputCls}
              >
                <option value="Helvetica">Helvetica / Sans</option>
                <option value="Times New Roman">Times / Serif</option>
                <option value="Courier New">Courier / Mono</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-slate-400">Font Size</label>
              <input
                type="number"
                min={4}
                max={200}
                value={selectedTextEdit.fontSize}
                onChange={(e) =>
                  updateTextEdit(selectedTextEdit.id, { fontSize: Number(e.target.value) || 12 })
                }
                className={inputCls}
              />
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => updateTextEdit(selectedTextEdit.id, { bold: !selectedTextEdit.bold }, true)}
              className={`rounded p-1.5 ${selectedTextEdit.bold ? 'bg-indigo-600 text-white' : 'bg-slate-800/40'}`}
            >
              <Bold className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                updateTextEdit(selectedTextEdit.id, { italic: !selectedTextEdit.italic }, true)
              }
              className={`rounded p-1.5 ${selectedTextEdit.italic ? 'bg-indigo-600 text-white' : 'bg-slate-800/40'}`}
            >
              <Italic className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                updateTextEdit(selectedTextEdit.id, { underline: !selectedTextEdit.underline }, true)
              }
              className={`rounded p-1.5 ${selectedTextEdit.underline ? 'bg-indigo-600 text-white' : 'bg-slate-800/40'}`}
            >
              <Underline className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                updateTextEdit(
                  selectedTextEdit.id,
                  { strikethrough: !selectedTextEdit.strikethrough },
                  true
                )
              }
              className={`rounded p-1.5 ${selectedTextEdit.strikethrough ? 'bg-indigo-600 text-white' : 'bg-slate-800/40'}`}
            >
              <Strikethrough className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-slate-400">Text Color</label>
              <input
                type="color"
                value={selectedTextEdit.colorHex}
                onChange={(e) => updateTextEdit(selectedTextEdit.id, { colorHex: e.target.value })}
                className="h-8 w-full cursor-pointer rounded bg-transparent"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-400">Highlight / BG</label>
              <input
                type="color"
                value={selectedTextEdit.backgroundColor || '#ffffff'}
                onChange={(e) =>
                  updateTextEdit(selectedTextEdit.id, { backgroundColor: e.target.value })
                }
                className="h-8 w-full cursor-pointer rounded bg-transparent"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-slate-400">Line Spacing</label>
              <input
                type="number"
                step={0.1}
                min={0.8}
                max={3}
                value={selectedTextEdit.lineHeight}
                onChange={(e) =>
                  updateTextEdit(selectedTextEdit.id, { lineHeight: Number(e.target.value) || 1.2 })
                }
                className={inputCls}
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-400">Char Spacing</label>
              <input
                type="number"
                step={0.5}
                min={-5}
                max={20}
                value={selectedTextEdit.charSpacing}
                onChange={(e) =>
                  updateTextEdit(selectedTextEdit.id, { charSpacing: Number(e.target.value) || 0 })
                }
                className={inputCls}
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-slate-400">
              Opacity ({Math.round(selectedTextEdit.opacity * 100)}%)
            </label>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={selectedTextEdit.opacity}
              onChange={(e) =>
                updateTextEdit(selectedTextEdit.id, { opacity: Number(e.target.value) })
              }
              className="w-full accent-indigo-600"
            />
          </div>
        </div>
      )}

      {/* Redaction Inspector */}
      {selectedRedaction && (
        <div className="space-y-3">
          <p className="rounded-lg bg-rose-500/10 p-2 text-[11px] text-rose-300">
            Secure Redaction strips underlying text, image pixels, and overlapping graphics from the
            exported PDF content stream.
          </p>
          <div>
            <label className="mb-1 block text-slate-400">Fill Color</label>
            <input
              type="color"
              value={selectedRedaction.fillColor}
              onChange={(e) =>
                updateRedaction(selectedRedaction.id, { fillColor: e.target.value })
              }
              className="h-8 w-full cursor-pointer rounded bg-transparent"
            />
          </div>
          <div>
            <label className="mb-1 block text-slate-400">Redaction Label (optional)</label>
            <input
              type="text"
              value={selectedRedaction.overlayText || ''}
              onChange={(e) =>
                updateRedaction(selectedRedaction.id, { overlayText: e.target.value })
              }
              placeholder="REDACTED"
              className={inputCls}
            />
          </div>
        </div>
      )}

      {/* Existing Image Edit Inspector */}
      {selectedImageEdit && (
        <div className="space-y-3">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() =>
                updateImageEdit(selectedImageEdit.id, { flipX: !selectedImageEdit.flipX })
              }
              className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-700 py-1.5 hover:bg-slate-800"
            >
              <FlipHorizontal className="h-3.5 w-3.5" /> Flip H
            </button>
            <button
              type="button"
              onClick={() =>
                updateImageEdit(selectedImageEdit.id, { flipY: !selectedImageEdit.flipY })
              }
              className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-700 py-1.5 hover:bg-slate-800"
            >
              <FlipVertical className="h-3.5 w-3.5" /> Flip V
            </button>
          </div>
          <label className="flex items-center justify-between">
            <span>Remove original image only</span>
            <input
              type="checkbox"
              checked={selectedImageEdit.removeOnly}
              onChange={(e) =>
                updateImageEdit(selectedImageEdit.id, { removeOnly: e.target.checked })
              }
              className="h-4 w-4 accent-indigo-600"
            />
          </label>
          <div>
            <label className="mb-1 block text-slate-400">
              Opacity ({Math.round(selectedImageEdit.opacity * 100)}%)
            </label>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={selectedImageEdit.opacity}
              onChange={(e) =>
                updateImageEdit(selectedImageEdit.id, { opacity: Number(e.target.value) })
              }
              className="w-full accent-indigo-600"
            />
          </div>
        </div>
      )}

      {/* Overlay Layer Inspector */}
      {selectedLayer && (
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-slate-400">Layer Name</label>
            <input
              type="text"
              value={selectedLayer.name}
              onChange={(e) => updateLayer(selectedLayer.id, { name: e.target.value })}
              className={inputCls}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-slate-400">X (pt)</label>
              <input
                type="number"
                value={Math.round(selectedLayer.x)}
                onChange={(e) => updateLayer(selectedLayer.id, { x: Number(e.target.value) || 0 })}
                className={inputCls}
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-400">Y (pt)</label>
              <input
                type="number"
                value={Math.round(selectedLayer.y)}
                onChange={(e) => updateLayer(selectedLayer.id, { y: Number(e.target.value) || 0 })}
                className={inputCls}
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-400">Width</label>
              <input
                type="number"
                min={8}
                value={Math.round(selectedLayer.width)}
                onChange={(e) =>
                  updateLayer(selectedLayer.id, { width: Math.max(8, Number(e.target.value) || 8) })
                }
                className={inputCls}
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-400">Height</label>
              <input
                type="number"
                min={8}
                value={Math.round(selectedLayer.height)}
                onChange={(e) =>
                  updateLayer(selectedLayer.id, { height: Math.max(8, Number(e.target.value) || 8) })
                }
                className={inputCls}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-slate-400">Rotation ({selectedLayer.rotation}°)</label>
              <input
                type="range"
                min={-180}
                max={180}
                value={selectedLayer.rotation}
                onChange={(e) => updateLayer(selectedLayer.id, { rotation: Number(e.target.value) })}
                className="w-full accent-indigo-600"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-400">
                Opacity ({Math.round(selectedLayer.opacity * 100)}%)
              </label>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                value={selectedLayer.opacity}
                onChange={(e) => updateLayer(selectedLayer.id, { opacity: Number(e.target.value) })}
                className="w-full accent-indigo-600"
              />
            </div>
          </div>

          {/* Text Properties */}
          {(selectedLayer.type === 'text' ||
            selectedLayer.type === 'sticky_note' ||
            selectedLayer.type === 'comment' ||
            selectedLayer.type === 'stamp') && (
            <div className="space-y-2.5 border-t border-slate-800/60 pt-3">
              <div>
                <label className="mb-1 block text-slate-400">Text Content</label>
                <textarea
                  rows={3}
                  value={selectedLayer.text || ''}
                  onChange={(e) => updateLayer(selectedLayer.id, { text: e.target.value })}
                  className={inputCls}
                />
              </div>

              {selectedLayer.type === 'text' && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      value={selectedLayer.fontFamily || 'Helvetica'}
                      onChange={(e) => updateLayer(selectedLayer.id, { fontFamily: e.target.value }, true)}
                      className={inputCls}
                    >
                      <option value="Helvetica">Helvetica / Sans</option>
                      <option value="Times New Roman">Times / Serif</option>
                      <option value="Courier New">Courier / Mono</option>
                    </select>
                    <input
                      type="number"
                      min={6}
                      max={200}
                      value={selectedLayer.fontSize || 14}
                      onChange={(e) =>
                        updateLayer(selectedLayer.id, { fontSize: Number(e.target.value) || 14 })
                      }
                      className={inputCls}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-1">
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => updateLayer(selectedLayer.id, { bold: !selectedLayer.bold }, true)}
                        className={`rounded p-1.5 ${selectedLayer.bold ? 'bg-indigo-600 text-white' : 'bg-slate-800/40'}`}
                      >
                        <Bold className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateLayer(selectedLayer.id, { italic: !selectedLayer.italic }, true)}
                        className={`rounded p-1.5 ${selectedLayer.italic ? 'bg-indigo-600 text-white' : 'bg-slate-800/40'}`}
                      >
                        <Italic className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateLayer(selectedLayer.id, { underline: !selectedLayer.underline }, true)
                        }
                        className={`rounded p-1.5 ${selectedLayer.underline ? 'bg-indigo-600 text-white' : 'bg-slate-800/40'}`}
                      >
                        <Underline className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateLayer(
                            selectedLayer.id,
                            { strikethrough: !selectedLayer.strikethrough },
                            true
                          )
                        }
                        className={`rounded p-1.5 ${selectedLayer.strikethrough ? 'bg-indigo-600 text-white' : 'bg-slate-800/40'}`}
                      >
                        <Strikethrough className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="flex gap-0.5">
                      {(['left', 'center', 'right', 'justify'] as const).map((al) => (
                        <button
                          key={al}
                          type="button"
                          onClick={() => updateLayer(selectedLayer.id, { align: al }, true)}
                          className={`rounded p-1.5 ${
                            (selectedLayer.align || 'left') === al
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-800/40'
                          }`}
                        >
                          {al === 'left' && <AlignLeft className="h-3.5 w-3.5" />}
                          {al === 'center' && <AlignCenter className="h-3.5 w-3.5" />}
                          {al === 'right' && <AlignRight className="h-3.5 w-3.5" />}
                          {al === 'justify' && <AlignJustify className="h-3.5 w-3.5" />}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="mb-1 block text-slate-400">Text</label>
                      <input
                        type="color"
                        value={selectedLayer.color || '#111827'}
                        onChange={(e) => updateLayer(selectedLayer.id, { color: e.target.value })}
                        className="h-7 w-full cursor-pointer rounded bg-transparent"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-slate-400">BG Fill</label>
                      <input
                        type="color"
                        value={selectedLayer.backgroundColor || '#ffffff'}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, { backgroundColor: e.target.value })
                        }
                        className="h-7 w-full cursor-pointer rounded bg-transparent"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-slate-400">Border</label>
                      <input
                        type="color"
                        value={selectedLayer.borderColor || '#64748b'}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, { borderColor: e.target.value })
                        }
                        className="h-7 w-full cursor-pointer rounded bg-transparent"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="mb-1 block text-slate-400">Line Ht</label>
                      <input
                        type="number"
                        step={0.1}
                        min={0.8}
                        max={3}
                        value={selectedLayer.lineHeight ?? 1.25}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, { lineHeight: Number(e.target.value) || 1.25 })
                        }
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-slate-400">Tracking</label>
                      <input
                        type="number"
                        step={0.5}
                        min={-5}
                        max={20}
                        value={selectedLayer.charSpacing ?? 0}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, { charSpacing: Number(e.target.value) || 0 })
                        }
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-slate-400">Border W</label>
                      <input
                        type="number"
                        min={0}
                        max={12}
                        value={selectedLayer.borderWidth ?? 0}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, { borderWidth: Number(e.target.value) || 0 })
                        }
                        className={inputCls}
                      />
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Shape & Icon & Freehand Properties */}
          {(selectedLayer.type === 'shape' ||
            selectedLayer.type === 'freehand' ||
            selectedLayer.type === 'whiteout' ||
            selectedLayer.type === 'highlight' ||
            selectedLayer.type === 'icon') && (
            <div className="space-y-2.5 border-t border-slate-800/60 pt-3">
              {selectedLayer.type === 'icon' && selectedLayer.svgMarkup && (
                <div>
                  <label className="mb-1 block text-slate-400">Icon Color</label>
                  <input
                    type="color"
                    value={selectedLayer.color || '#4f46e5'}
                    onChange={(e) =>
                      updateLayer(selectedLayer.id, {
                        color: e.target.value,
                        svgMarkup: recolorSvg(selectedLayer.svgMarkup!, e.target.value),
                      })
                    }
                    className="h-8 w-full cursor-pointer rounded bg-transparent"
                  />
                </div>
              )}

              {selectedLayer.type !== 'icon' && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-slate-400">Fill Color</label>
                    <input
                      type="color"
                      value={
                        selectedLayer.fillColor && selectedLayer.fillColor.startsWith('#')
                          ? selectedLayer.fillColor
                          : '#6366f1'
                      }
                      onChange={(e) => updateLayer(selectedLayer.id, { fillColor: e.target.value })}
                      className="h-8 w-full cursor-pointer rounded bg-transparent"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-slate-400">Stroke Color</label>
                    <input
                      type="color"
                      value={selectedLayer.strokeColor || '#111827'}
                      onChange={(e) =>
                        updateLayer(selectedLayer.id, { strokeColor: e.target.value })
                      }
                      className="h-8 w-full cursor-pointer rounded bg-transparent"
                    />
                  </div>
                </div>
              )}

              {selectedLayer.type === 'shape' && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-slate-400">Border Width</label>
                    <input
                      type="number"
                      min={0}
                      max={20}
                      value={selectedLayer.strokeWidth ?? 2}
                      onChange={(e) =>
                        updateLayer(selectedLayer.id, { strokeWidth: Number(e.target.value) || 0 })
                      }
                      className={inputCls}
                    />
                  </div>
                  {selectedLayer.shapeKind === 'polygon' && (
                    <div>
                      <label className="mb-1 block text-slate-400">Polygon Sides</label>
                      <input
                        type="number"
                        min={3}
                        max={12}
                        value={selectedLayer.sides ?? 5}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, {
                            sides: Math.max(3, Number(e.target.value) || 5),
                          })
                        }
                        className={inputCls}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Image Crop, Flip, Aspect Ratio, Border */}
          {(selectedLayer.type === 'image' || selectedLayer.type === 'signature') && (
            <div className="space-y-2.5 border-t border-slate-800/60 pt-3">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => updateLayer(selectedLayer.id, { flipX: !selectedLayer.flipX }, true)}
                  className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-700 py-1.5 hover:bg-slate-800"
                >
                  <FlipHorizontal className="h-3.5 w-3.5" /> Flip H
                </button>
                <button
                  type="button"
                  onClick={() => updateLayer(selectedLayer.id, { flipY: !selectedLayer.flipY }, true)}
                  className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-700 py-1.5 hover:bg-slate-800"
                >
                  <FlipVertical className="h-3.5 w-3.5" /> Flip V
                </button>
              </div>

              <label className="flex items-center justify-between">
                <span>Lock Aspect Ratio</span>
                <input
                  type="checkbox"
                  checked={Boolean(selectedLayer.maintainAspectRatio)}
                  onChange={(e) =>
                    updateLayer(selectedLayer.id, { maintainAspectRatio: e.target.checked })
                  }
                  className="h-4 w-4 accent-indigo-600"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-slate-400">Border Color</label>
                  <input
                    type="color"
                    value={selectedLayer.borderColor || '#000000'}
                    onChange={(e) =>
                      updateLayer(selectedLayer.id, { borderColor: e.target.value })
                    }
                    className="h-7 w-full cursor-pointer rounded bg-transparent"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-slate-400">Border Width</label>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={selectedLayer.borderWidth ?? 0}
                    onChange={(e) =>
                      updateLayer(selectedLayer.id, { borderWidth: Number(e.target.value) || 0 })
                    }
                    className={inputCls}
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-slate-400">Crop Insets (%)</label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="number"
                    min={0}
                    max={45}
                    value={Math.round((selectedLayer.crop?.x || 0) * 100)}
                    onChange={(e) => {
                      const cx = Math.min(0.45, Math.max(0, Number(e.target.value) / 100));
                      const prev = selectedLayer.crop || { x: 0, y: 0, width: 1, height: 1 };
                      updateLayer(selectedLayer.id, {
                        crop: { ...prev, x: cx, width: Math.max(0.1, 1 - cx) },
                      });
                    }}
                    placeholder="Left %"
                    className={inputCls}
                  />
                  <input
                    type="number"
                    min={0}
                    max={45}
                    value={Math.round((selectedLayer.crop?.y || 0) * 100)}
                    onChange={(e) => {
                      const cy = Math.min(0.45, Math.max(0, Number(e.target.value) / 100));
                      const prev = selectedLayer.crop || { x: 0, y: 0, width: 1, height: 1 };
                      updateLayer(selectedLayer.id, {
                        crop: { ...prev, y: cy, height: Math.max(0.1, 1 - cy) },
                      });
                    }}
                    placeholder="Top %"
                    className={inputCls}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </aside>
    </>
  );
}
