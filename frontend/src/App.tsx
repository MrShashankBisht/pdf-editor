import { useCallback, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  ApiError,
  buildExportPayload,
  compressDocument,
  deleteDocument,
  deletePages,
  duplicatePage,
  ensureAuthSession,
  exportEditedPdf,
  fetchDocumentPdfBytes,
  findAndReplace,
  getDocument,
  importPdfPages,
  insertBlankPage,
  inspectDocument,
  listDocuments,
  listVersions,
  loginAccount,
  mergePdfFiles,
  registerAccount,
  renameDocument,
  reorderPages,
  restoreOriginalDocument,
  restoreVersion,
  rotatePages,
  sanitizeUploadedSvg,
  saveEditingSession,
  searchDocument,
  setPageLabels,
  splitPdfPages,
  uploadPdfFile,
  validateAndUploadImage,
  verifyRedactions,
} from './services/api';
import { useEditorStore } from './stores/editorStore';
import type { ImageInfo } from './types/editor';
import { TopToolbar } from './components/TopToolbar';
import { LeftSidebar } from './components/LeftSidebar';
import { RightPropertiesPanel } from './components/RightPropertiesPanel';
import { StatusBar } from './components/StatusBar';
import { PdfWorkspace } from './features/pdf-viewer/PdfWorkspace';
import { usePdfDocument } from './features/pdf-viewer/usePdfDocument';
import { DocsAuthModal, ExportModal, PasswordModal, SignatureModal } from './components/Modals';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function App() {
  const activeDocument = useEditorStore((s) => s.activeDocument);
  const pdfBytes = useEditorStore((s) => s.pdfBytes);
  const user = useEditorStore((s) => s.user);
  const currentPage = useEditorStore((s) => s.currentPage);
  const isDirty = useEditorStore((s) => s.isDirty);
  const errorBanner = useEditorStore((s) => s.errorBanner);
  const watermark = useEditorStore((s) => s.watermark);
  const headerFooter = useEditorStore((s) => s.headerFooter);
  const pageNumbers = useEditorStore((s) => s.pageNumbers);
  const security = useEditorStore((s) => s.security);

  const setUser = useEditorStore((s) => s.setUser);
  const setDocuments = useEditorStore((s) => s.setDocuments);
  const setDocumentLoaded = useEditorStore((s) => s.setDocumentLoaded);
  const updateDocumentMeta = useEditorStore((s) => s.updateDocumentMeta);
  const setPdfAndInspection = useEditorStore((s) => s.setPdfAndInspection);
  const setVersions = useEditorStore((s) => s.setVersions);
  const setLoadingDoc = useEditorStore((s) => s.setLoadingDoc);
  const setErrorBanner = useEditorStore((s) => s.setErrorBanner);
  const setAutosaveStatus = useEditorStore((s) => s.setAutosaveStatus);
  const setCurrentPage = useEditorStore((s) => s.setCurrentPage);
  const setActiveTool = useEditorStore((s) => s.setActiveTool);
  const setSearchResults = useEditorStore((s) => s.setSearchResults);
  const addLayer = useEditorStore((s) => s.addLayer);
  const upsertImageEdit = useEditorStore((s) => s.upsertImageEdit);
  const getSessionPayload = useEditorStore((s) => s.getSessionPayload);

  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const copySelected = useEditorStore((s) => s.copySelected);
  const pasteClipboard = useEditorStore((s) => s.pasteClipboard);
  const deleteSelected = useEditorStore((s) => s.deleteSelected);
  const selectAllOnPage = useEditorStore((s) => s.selectAllOnPage);

  const { pdfDoc, error: pdfError } = usePdfDocument(pdfBytes);

  const [pendingLockedFile, setPendingLockedFile] = useState<{ file: File; error?: string } | null>(
    null
  );
  const [signatureModalOpen, setSignatureModalOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [docsModalOpen, setDocsModalOpen] = useState(false);
  const [replacingImage, setReplacingImage] = useState<ImageInfo | null>(null);

  const openDocumentById = useCallback(
    async (docId: string) => {
      setLoadingDoc(true, 'Loading PDF and inspecting content...');
      try {
        const [doc, bytes, inspection, versions] = await Promise.all([
          getDocument(docId),
          fetchDocumentPdfBytes(docId, 'working'),
          inspectDocument(docId),
          listVersions(docId),
        ]);
        setDocumentLoaded(doc, bytes, inspection, versions);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Failed to open document');
      } finally {
        setLoadingDoc(false);
      }
    },
    [setDocumentLoaded, setErrorBanner, setLoadingDoc]
  );

  // Initialize workspace session & document library on startup
  useEffect(() => {
    async function init() {
      try {
        const profile = await ensureAuthSession();
        setUser(profile);
        const docs = await listDocuments();
        setDocuments(docs);
        if (docs.length > 0) {
          await openDocumentById(docs[0].id);
        }
      } catch (err) {
        setErrorBanner(
          err instanceof Error ? err.message : 'Failed to initialize editor session'
        );
      }
    }
    void init();
  }, [openDocumentById, setDocuments, setErrorBanner, setUser]);

  // Autosave session changes every 5s when dirty
  useEffect(() => {
    if (!activeDocument || !isDirty) return;
    const timer = window.setTimeout(async () => {
      setAutosaveStatus('saving');
      try {
        const updated = await saveEditingSession(activeDocument.id, getSessionPayload(), false);
        updateDocumentMeta(updated);
        useEditorStore.setState({ isDirty: false });
        setAutosaveStatus('saved');
      } catch {
        setAutosaveStatus('error');
      }
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [activeDocument, isDirty, getSessionPayload, setAutosaveStatus, updateDocumentMeta]);

  // Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }

      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        copySelected();
        return;
      }
      if (mod && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        pasteClipboard();
        return;
      }
      if (mod && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        selectAllOnPage(currentPage);
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteSelected();
        return;
      }
      if (!mod && e.key.toLowerCase() === 'v') setActiveTool('select');
      if (!mod && e.key.toLowerCase() === 'h') setActiveTool('hand');
      if (!mod && e.key.toLowerCase() === 'e') setActiveTool('edit_text');
      if (!mod && e.key.toLowerCase() === 't') setActiveTool('add_text');
      if (!mod && e.key.toLowerCase() === 's') setActiveTool('shape');
      if (!mod && e.key.toLowerCase() === 'd') setActiveTool('draw');
      if (!mod && e.key.toLowerCase() === 'r') setActiveTool('redact');
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [undo, redo, copySelected, pasteClipboard, deleteSelected, selectAllOnPage, currentPage, setActiveTool]);

  const handleUploadFile = async (file: File, password?: string) => {
    setErrorBanner(null);
    setLoadingDoc(true, `Uploading ${file.name}...`);
    try {
      const created = await uploadPdfFile(file, password);
      setPendingLockedFile(null);
      const docs = await listDocuments();
      setDocuments(docs);
      await openDocumentById(created.id);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'PASSWORD_REQUIRED') {
        setPendingLockedFile({ file, error: password ? 'Incorrect password.' : undefined });
      } else {
        setErrorBanner(err instanceof Error ? err.message : 'PDF upload failed');
      }
    } finally {
      setLoadingDoc(false);
    }
  };

  const refreshWorkingPdf = async (docId: string) => {
    const [doc, bytes, inspection, versions] = await Promise.all([
      getDocument(docId),
      fetchDocumentPdfBytes(docId, 'working'),
      inspectDocument(docId),
      listVersions(docId),
    ]);
    updateDocumentMeta(doc);
    setPdfAndInspection(bytes, inspection);
    setVersions(versions);
  };

  const jumpToPage = (idx: number) => {
    setCurrentPage(idx);
    const el = document.getElementById(`pdf-page-${idx}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-slate-950">
      <TopToolbar
        onUploadFile={(f) => void handleUploadFile(f)}
        onSaveSession={async (createVersion) => {
          if (!activeDocument) return;
          setAutosaveStatus('saving');
          try {
            const updated = await saveEditingSession(
              activeDocument.id,
              getSessionPayload(),
              createVersion,
              createVersion ? `Manual save v${activeDocument.current_version + 1}` : undefined
            );
            updateDocumentMeta(updated);
            useEditorStore.setState({ isDirty: false });
            setVersions(await listVersions(activeDocument.id));
            setAutosaveStatus('saved');
          } catch (err) {
            setAutosaveStatus('error');
            setErrorBanner(err instanceof Error ? err.message : 'Save failed');
          }
        }}
        onOpenExportModal={() => setExportModalOpen(true)}
        onOpenDocsModal={() => setDocsModalOpen(true)}
        onRenameDocument={async (title) => {
          if (!activeDocument) return;
          const updated = await renameDocument(activeDocument.id, title);
          updateDocumentMeta(updated);
          setDocuments(await listDocuments());
        }}
      />

      {errorBanner && (
        <div className="flex items-center justify-between bg-rose-600 px-4 py-1.5 text-xs font-medium text-white">
          <span>{errorBanner}</span>
          <button type="button" onClick={() => setErrorBanner(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <LeftSidebar
          pdfDoc={pdfDoc}
          onJumpToPage={jumpToPage}
          onReorderPages={async (order) => {
            if (!activeDocument) return;
            await reorderPages(activeDocument.id, order);
            await refreshWorkingPdf(activeDocument.id);
          }}
          onRotatePage={async (pageIndex, angle) => {
            if (!activeDocument) return;
            await rotatePages(activeDocument.id, [pageIndex], angle);
            await refreshWorkingPdf(activeDocument.id);
          }}
          onDuplicatePage={async (pageIndex) => {
            if (!activeDocument) return;
            await duplicatePage(activeDocument.id, pageIndex);
            await refreshWorkingPdf(activeDocument.id);
          }}
          onDeletePage={async (pageIndex) => {
            if (!activeDocument) return;
            await deletePages(activeDocument.id, [pageIndex]);
            await refreshWorkingPdf(activeDocument.id);
          }}
          onInsertBlankPage={async (afterIdx) => {
            if (!activeDocument) return;
            await insertBlankPage(activeDocument.id, afterIdx);
            await refreshWorkingPdf(activeDocument.id);
          }}
          onImportPdfPages={async (file) => {
            if (!activeDocument) return;
            await importPdfPages(activeDocument.id, file);
            await refreshWorkingPdf(activeDocument.id);
          }}
          onUploadImageLayer={async (file) => {
            try {
              const res = await validateAndUploadImage(file);
              const aspect = res.width / Math.max(1, res.height);
              const w = Math.min(240, Math.max(60, res.width * 0.4));
              addLayer({
                id: `layer_${crypto.randomUUID().slice(0, 8)}`,
                name: file.name,
                type: 'image',
                pageIndex: currentPage,
                x: 80,
                y: 100,
                width: w,
                height: w / aspect,
                rotation: 0,
                opacity: 1,
                visible: true,
                locked: false,
                imageDataUrl: res.data_url,
                aspectRatio: aspect,
                maintainAspectRatio: true,
              });
              setActiveTool('select');
            } catch (err) {
              setErrorBanner(err instanceof Error ? err.message : 'Image upload failed');
            }
          }}
          onReplaceExistingImage={async (img, file) => {
            try {
              const res = await validateAndUploadImage(file);
              upsertImageEdit({
                id: `ie_${img.id}`,
                imageId: img.id,
                name: `Replaced Image #${img.xref}`,
                pageIndex: img.page_index,
                origBbox: img.bbox,
                imageDataUrl: res.data_url,
                removeOnly: false,
                keepAspectRatio: true,
                opacity: 1,
                rotation: 0,
                flipX: false,
                flipY: false,
                borderWidth: 0,
                visible: true,
                locked: false,
              });
              setActiveTool('select');
            } catch (err) {
              setErrorBanner(err instanceof Error ? err.message : 'Image replacement failed');
            }
          }}
          onUploadSvgIcon={async (file) => {
            try {
              const { svg_markup } = await sanitizeUploadedSvg(file);
              addLayer({
                id: `layer_${crypto.randomUUID().slice(0, 8)}`,
                name: file.name,
                type: 'icon',
                pageIndex: currentPage,
                x: 120,
                y: 120,
                width: 56,
                height: 56,
                rotation: 0,
                opacity: 1,
                visible: true,
                locked: false,
                svgMarkup: svg_markup,
              });
            } catch (err) {
              setErrorBanner(err instanceof Error ? err.message : 'SVG upload rejected');
            }
          }}
          onOpenSignatureModal={() => setSignatureModalOpen(true)}
          onSearchPdf={async (q) => {
            if (!activeDocument || !q.trim()) return;
            const hits = await searchDocument(activeDocument.id, q);
            setSearchResults(q, hits);
            if (hits.length > 0) jumpToPage(hits[0].page_index);
          }}
          onFindReplace={async (findText, replaceText, cs) => {
            if (!activeDocument) return;
            const res = await findAndReplace(activeDocument.id, findText, replaceText, cs);
            await refreshWorkingPdf(activeDocument.id);
            useEditorStore.setState({
              statusMessage: `Replaced ${res.replacements_made} occurrence(s)`,
            });
          }}
          onCompressPdf={async () => {
            if (!activeDocument) return;
            const res = await compressDocument(activeDocument.id);
            await refreshWorkingPdf(activeDocument.id);
            useEditorStore.setState({
              statusMessage: `Compressed: saved ${(res.saved_bytes / 1024).toFixed(1)} KB`,
            });
          }}
          onSplitPages={async (pages) => {
            if (!activeDocument) return;
            const blob = await splitPdfPages(activeDocument.id, pages);
            triggerDownload(blob, `${activeDocument.title}-split.pdf`);
          }}
          onMergePdfs={async (files) => {
            const blob = await mergePdfFiles(files);
            triggerDownload(blob, 'merged-document.pdf');
          }}
          onSetPageLabels={async (style, prefix, start) => {
            if (!activeDocument) return;
            await setPageLabels(activeDocument.id, style, prefix, start);
            await refreshWorkingPdf(activeDocument.id);
          }}
          onRestoreVersion={async (verId) => {
            if (!activeDocument) return;
            await restoreVersion(activeDocument.id, verId);
            await openDocumentById(activeDocument.id);
          }}
          onRestoreOriginal={async () => {
            if (!activeDocument) return;
            await restoreOriginalDocument(activeDocument.id);
            await openDocumentById(activeDocument.id);
          }}
        />

        <PdfWorkspace
          pdfDoc={pdfDoc}
          pdfError={pdfError}
          onUploadFile={(f) => void handleUploadFile(f)}
          onSelectExistingImage={(img) => setReplacingImage(img)}
        />

        <RightPropertiesPanel />
      </div>

      <StatusBar onJumpToPage={jumpToPage} />

      {/* Password Unlock Modal */}
      <PasswordModal
        open={Boolean(pendingLockedFile)}
        filename={pendingLockedFile?.file.name || ''}
        error={pendingLockedFile?.error}
        onSubmit={(pw) => {
          if (pendingLockedFile) {
            void handleUploadFile(pendingLockedFile.file, pw);
          }
        }}
        onClose={() => setPendingLockedFile(null)}
      />

      {/* Signature Pad Modal */}
      <SignatureModal
        open={signatureModalOpen}
        onClose={() => setSignatureModalOpen(false)}
        onSave={(dataUrl) => {
          addLayer({
            id: `layer_${crypto.randomUUID().slice(0, 8)}`,
            name: 'Signature',
            type: 'signature',
            pageIndex: currentPage,
            x: 120,
            y: 500,
            width: 180,
            height: 74,
            rotation: 0,
            opacity: 1,
            visible: true,
            locked: false,
            imageDataUrl: dataUrl,
            maintainAspectRatio: true,
          });
          setSignatureModalOpen(false);
          setActiveTool('select');
        }}
      />

      {/* Quick Replace/Remove Existing Image Prompt */}
      {replacingImage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-800 bg-slate-900 p-5 text-xs text-slate-100 shadow-2xl">
            <h3 className="mb-2 text-sm font-bold">Edit Existing Embedded Image</h3>
            <p className="mb-4 text-slate-400">
              Image #{replacingImage.xref} ({replacingImage.width}×{replacingImage.height}) on Page{' '}
              {replacingImage.page_index + 1}
            </p>
            <div className="flex flex-col gap-2">
              <label className="cursor-pointer rounded-xl bg-indigo-600 py-2 text-center font-semibold text-white hover:bg-indigo-500">
                Choose Replacement Image
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      const res = await validateAndUploadImage(f);
                      upsertImageEdit({
                        id: `ie_${replacingImage.id}`,
                        imageId: replacingImage.id,
                        name: `Replaced Image #${replacingImage.xref}`,
                        pageIndex: replacingImage.page_index,
                        origBbox: replacingImage.bbox,
                        imageDataUrl: res.data_url,
                        removeOnly: false,
                        keepAspectRatio: true,
                        opacity: 1,
                        rotation: 0,
                        flipX: false,
                        flipY: false,
                        borderWidth: 0,
                        visible: true,
                        locked: false,
                      });
                      setReplacingImage(null);
                      setActiveTool('select');
                    }
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  upsertImageEdit({
                    id: `ie_${replacingImage.id}`,
                    imageId: replacingImage.id,
                    name: `Removed Image #${replacingImage.xref}`,
                    pageIndex: replacingImage.page_index,
                    origBbox: replacingImage.bbox,
                    removeOnly: true,
                    keepAspectRatio: true,
                    opacity: 1,
                    rotation: 0,
                    flipX: false,
                    flipY: false,
                    borderWidth: 0,
                    visible: true,
                    locked: false,
                  });
                  setReplacingImage(null);
                  setActiveTool('select');
                }}
                className="rounded-xl border border-rose-500/40 py-2 font-semibold text-rose-400 hover:bg-rose-500/10"
              >
                Remove Existing Image
              </button>
              <button
                type="button"
                onClick={() => setReplacingImage(null)}
                className="rounded-xl border border-slate-700 py-2 hover:bg-slate-800"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Export & Redaction Verification Modal */}
      <ExportModal
        open={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        onVerifyRedactions={async () => {
          if (!activeDocument) return { verified: false, redacted_regions_count: 0 };
          const payload = buildExportPayload({
            session: getSessionPayload(),
            watermark,
            headerFooter,
            pageNumbers,
            security,
            commitToWorking: false,
          });
          return verifyRedactions(activeDocument.id, payload);
        }}
        onExport={async (commitToWorking) => {
          if (!activeDocument) return;
          const payload = buildExportPayload({
            session: getSessionPayload(),
            watermark,
            headerFooter,
            pageNumbers,
            security,
            commitToWorking,
            versionLabel: commitToWorking ? 'Committed export' : undefined,
          });
          const { blob, redactionVerified } = await exportEditedPdf(activeDocument.id, payload);
          triggerDownload(blob, `${activeDocument.title}-edited.pdf`);
          if (commitToWorking) {
            await refreshWorkingPdf(activeDocument.id);
          }
          useEditorStore.setState({
            statusMessage:
              redactionVerified === 'true'
                ? 'Exported & verified redactions removed'
                : 'Exported edited PDF successfully',
          });
        }}
      />

      {/* Document Library & Auth Modal */}
      <DocsAuthModal
        open={docsModalOpen}
        onClose={() => setDocsModalOpen(false)}
        onOpenDocument={(id) => void openDocumentById(id)}
        onDeleteDocument={async (id) => {
          await deleteDocument(id);
          const docs = await listDocuments();
          setDocuments(docs);
        }}
        onRegister={async (email, pw, name) => {
          const res = await registerAccount(
            email,
            pw,
            name,
            user?.is_guest ? user.id : undefined
          );
          setUser(res.user);
          setDocuments(await listDocuments());
        }}
        onLogin={async (email, pw) => {
          const res = await loginAccount(email, pw);
          setUser(res.user);
          const docs = await listDocuments();
          setDocuments(docs);
          if (docs.length > 0) await openDocumentById(docs[0].id);
        }}
      />
    </div>
  );
}

export default App;
