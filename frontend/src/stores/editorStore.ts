import { create } from 'zustand';
import type {
  DocumentInspection,
  DocumentRecord,
  EditorSessionPayload,
  HeaderFooterConfig,
  ImageEditEntry,
  LayerItem,
  LeftSidebarTab,
  PageNumberConfig,
  RedactionEntry,
  SearchHit,
  SecurityExportConfig,
  ShapeKind,
  TextEditEntry,
  ToolType,
  UserProfile,
  VersionRecord,
  WatermarkConfig,
} from '../types/editor';

export interface HistorySnapshot {
  layers: LayerItem[];
  textEdits: TextEditEntry[];
  imageEdits: ImageEditEntry[];
  redactions: RedactionEntry[];
}

interface EditorState {
  // Auth & Document list
  user: UserProfile | null;
  documents: DocumentRecord[];
  activeDocument: DocumentRecord | null;
  pdfBytes: Uint8Array | null;
  inspection: DocumentInspection | null;
  versions: VersionRecord[];
  isLoadingDoc: boolean;
  statusMessage: string;
  errorBanner: string | null;

  // Interactive editable state
  layers: LayerItem[];
  textEdits: TextEditEntry[];
  imageEdits: ImageEditEntry[];
  redactions: RedactionEntry[];
  selectedIds: string[];
  clipboard: LayerItem[];

  // History
  past: HistorySnapshot[];
  future: HistorySnapshot[];
  isDirty: boolean;
  autosaveStatus: 'idle' | 'saving' | 'saved' | 'error';

  // UI & Canvas controls
  theme: 'dark' | 'light';
  activeTool: ToolType;
  activeShapeKind: ShapeKind;
  activeLeftTab: LeftSidebarTab;
  leftDrawerOpen: boolean;
  rightDrawerOpen: boolean;
  zoom: number;
  currentPage: number;
  showOriginalLayer: boolean;
  showGrid: boolean;
  snapToGrid: boolean;
  gridSize: number;
  showRulers: boolean;
  showMargins: boolean;
  marginPt: number;
  showGuides: boolean;

  // Search
  searchQuery: string;
  searchHits: SearchHit[];
  activeSearchHitIndex: number;

  // Document-wide export overlays & security
  watermark: WatermarkConfig;
  headerFooter: HeaderFooterConfig;
  pageNumbers: PageNumberConfig;
  security: SecurityExportConfig;

  // Actions
  setUser: (user: UserProfile | null) => void;
  setDocuments: (docs: DocumentRecord[]) => void;
  setDocumentLoaded: (
    doc: DocumentRecord,
    bytes: Uint8Array,
    inspection: DocumentInspection,
    versions: VersionRecord[]
  ) => void;
  updateDocumentMeta: (doc: DocumentRecord) => void;
  setPdfAndInspection: (bytes: Uint8Array, inspection: DocumentInspection) => void;
  setVersions: (versions: VersionRecord[]) => void;
  setLoadingDoc: (loading: boolean, msg?: string) => void;
  setErrorBanner: (err: string | null) => void;
  setAutosaveStatus: (status: 'idle' | 'saving' | 'saved' | 'error') => void;

  // Tool & View
  setTheme: (theme: 'dark' | 'light') => void;
  setActiveTool: (tool: ToolType) => void;
  setActiveShapeKind: (kind: ShapeKind) => void;
  setActiveLeftTab: (tab: LeftSidebarTab) => void;
  setLeftDrawerOpen: (open: boolean) => void;
  setRightDrawerOpen: (open: boolean) => void;
  setZoom: (zoom: number) => void;
  setCurrentPage: (page: number) => void;
  toggleOriginalLayer: () => void;
  setViewOption: (
    key: 'showGrid' | 'snapToGrid' | 'showRulers' | 'showMargins' | 'showGuides',
    val: boolean
  ) => void;
  setGridSize: (size: number) => void;
  setMarginPt: (pt: number) => void;

  // Search
  setSearchResults: (query: string, hits: SearchHit[]) => void;
  setActiveSearchHitIndex: (idx: number) => void;

  // Selection & Layers
  selectOnly: (id: string | null) => void;
  toggleSelect: (id: string) => void;
  selectMultiple: (ids: string[]) => void;
  selectAllOnPage: (pageIndex: number) => void;

  addLayer: (layer: Omit<LayerItem, 'zIndex'>) => void;
  updateLayer: (id: string, patch: Partial<LayerItem>, recordHistory?: boolean) => void;
  deleteSelected: () => void;
  duplicateLayer: (id: string) => void;
  reorderLayer: (id: string, direction: 'front' | 'back' | 'forward' | 'backward') => void;
  groupSelected: () => void;
  ungroupSelected: () => void;
  copySelected: () => void;
  pasteClipboard: () => void;

  // Existing Text & Image Edits & Redactions
  upsertTextEdit: (entry: TextEditEntry) => void;
  updateTextEdit: (id: string, patch: Partial<TextEditEntry>, recordHistory?: boolean) => void;
  removeTextEdit: (id: string) => void;

  upsertImageEdit: (entry: ImageEditEntry) => void;
  updateImageEdit: (id: string, patch: Partial<ImageEditEntry>) => void;
  removeImageEdit: (id: string) => void;

  addRedaction: (entry: RedactionEntry) => void;
  updateRedaction: (id: string, patch: Partial<RedactionEntry>) => void;
  removeRedaction: (id: string) => void;

  // History
  pushSnapshot: () => void;
  undo: () => void;
  redo: () => void;

  // Document-wide export options
  setWatermark: (patch: Partial<WatermarkConfig>) => void;
  setHeaderFooter: (patch: Partial<HeaderFooterConfig>) => void;
  setPageNumbers: (patch: Partial<PageNumberConfig>) => void;
  setSecurity: (patch: Partial<SecurityExportConfig>) => void;

  getSessionPayload: () => EditorSessionPayload;
}

const cloneSnapshot = (state: {
  layers: LayerItem[];
  textEdits: TextEditEntry[];
  imageEdits: ImageEditEntry[];
  redactions: RedactionEntry[];
}): HistorySnapshot => ({
  layers: structuredClone(state.layers),
  textEdits: structuredClone(state.textEdits),
  imageEdits: structuredClone(state.imageEdits),
  redactions: structuredClone(state.redactions),
});

export const useEditorStore = create<EditorState>((set, get) => ({
  user: null,
  documents: [],
  activeDocument: null,
  pdfBytes: null,
  inspection: null,
  versions: [],
  isLoadingDoc: false,
  statusMessage: 'Ready',
  errorBanner: null,

  layers: [],
  textEdits: [],
  imageEdits: [],
  redactions: [],
  selectedIds: [],
  clipboard: [],

  past: [],
  future: [],
  isDirty: false,
  autosaveStatus: 'idle',

  theme: 'dark',
  activeTool: 'select',
  activeShapeKind: 'rect',
  activeLeftTab: 'pages',
  leftDrawerOpen: typeof window !== 'undefined' ? window.innerWidth >= 768 : true,
  rightDrawerOpen: false,
  zoom: 1.15,
  currentPage: 0,
  showOriginalLayer: true,
  showGrid: false,
  snapToGrid: true,
  gridSize: 10,
  showRulers: typeof window !== 'undefined' ? window.innerWidth >= 640 : true,
  showMargins: false,
  marginPt: 36,
  showGuides: true,

  searchQuery: '',
  searchHits: [],
  activeSearchHitIndex: 0,

  watermark: {
    enabled: false,
    text: 'CONFIDENTIAL',
    fontSize: 48,
    color: '#94a3b8',
    opacity: 0.25,
    rotation: 45,
  },
  headerFooter: {
    enabled: false,
    headerLeft: '',
    headerCenter: '',
    headerRight: '',
    footerLeft: '',
    footerCenter: '',
    footerRight: '',
    fontSize: 10,
    color: '#334155',
  },
  pageNumbers: {
    enabled: false,
    position: 'bottom-center',
    formatTemplate: 'Page {page} of {total}',
    startNumber: 1,
    fontSize: 10,
    color: '#334155',
  },
  security: {
    encryptPassword: '',
    ownerPassword: '',
    flattenAnnotations: false,
    compress: false,
    scrubMetadata: false,
  },

  setUser: (user) => set({ user }),
  setDocuments: (documents) => set({ documents }),
  setDocumentLoaded: (doc, bytes, inspection, versions) => {
    const saved = doc.editor_state_json;
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    const firstPageW = inspection.pages[0]?.width || 595;
    const fitZoom =
      isMobile && typeof window !== 'undefined'
        ? Math.max(0.4, Math.min(1.15, Number(((window.innerWidth - 84) / firstPageW).toFixed(2))))
        : 1.15;
    set({
      activeDocument: doc,
      pdfBytes: bytes,
      inspection,
      versions,
      layers: saved?.layers || [],
      textEdits: saved?.textEdits || [],
      imageEdits: saved?.imageEdits || [],
      redactions: saved?.redactions || [],
      selectedIds: [],
      past: [],
      future: [],
      currentPage: 0,
      zoom: fitZoom,
      leftDrawerOpen: !isMobile,
      isDirty: false,
      autosaveStatus: 'saved',
      errorBanner: null,
      statusMessage: `Loaded ${doc.title} (${doc.page_count} pages)`,
    });
  },
  updateDocumentMeta: (doc) => set({ activeDocument: doc }),
  setPdfAndInspection: (bytes, inspection) => set({ pdfBytes: bytes, inspection }),
  setVersions: (versions) => set({ versions }),
  setLoadingDoc: (isLoadingDoc, msg) =>
    set((s) => ({ isLoadingDoc, statusMessage: msg ?? s.statusMessage })),
  setErrorBanner: (errorBanner) => set({ errorBanner }),
  setAutosaveStatus: (autosaveStatus) => set({ autosaveStatus }),

  setTheme: (theme) => set({ theme }),
  setActiveTool: (activeTool) => set({ activeTool }),
  setActiveShapeKind: (activeShapeKind) => set({ activeShapeKind }),
  setActiveLeftTab: (activeLeftTab) => set({ activeLeftTab, leftDrawerOpen: true }),
  setLeftDrawerOpen: (leftDrawerOpen) => set({ leftDrawerOpen }),
  setRightDrawerOpen: (rightDrawerOpen) => set({ rightDrawerOpen }),
  setZoom: (zoom) => set({ zoom: Math.min(4.0, Math.max(0.25, Number(zoom.toFixed(2)))) }),
  setCurrentPage: (currentPage) => set({ currentPage }),
  toggleOriginalLayer: () => set((s) => ({ showOriginalLayer: !s.showOriginalLayer })),
  setViewOption: (key, val) => set({ [key]: val } as Partial<EditorState>),
  setGridSize: (gridSize) => set({ gridSize: Math.max(4, Math.min(64, gridSize)) }),
  setMarginPt: (marginPt) => set({ marginPt: Math.max(8, Math.min(144, marginPt)) }),

  setSearchResults: (searchQuery, searchHits) =>
    set({ searchQuery, searchHits, activeSearchHitIndex: 0 }),
  setActiveSearchHitIndex: (activeSearchHitIndex) => set({ activeSearchHitIndex }),

  selectOnly: (id) => set({ selectedIds: id ? [id] : [] }),
  toggleSelect: (id) =>
    set((s) => ({
      selectedIds: s.selectedIds.includes(id)
        ? s.selectedIds.filter((x) => x !== id)
        : [...s.selectedIds, id],
    })),
  selectMultiple: (selectedIds) => set({ selectedIds }),
  selectAllOnPage: (pageIndex) =>
    set((s) => ({
      selectedIds: [
        ...s.layers.filter((l) => l.pageIndex === pageIndex && !l.locked).map((l) => l.id),
        ...s.textEdits.filter((t) => t.pageIndex === pageIndex && !t.locked).map((t) => t.id),
        ...s.redactions.filter((r) => r.pageIndex === pageIndex && !r.locked).map((r) => r.id),
      ],
    })),

  pushSnapshot: () =>
    set((s) => ({
      past: [...s.past.slice(-39), cloneSnapshot(s)],
      future: [],
      isDirty: true,
    })),

  addLayer: (layer) =>
    set((s) => {
      const maxZ = s.layers.reduce((m, l) => Math.max(m, l.zIndex), 0);
      const created: LayerItem = { ...layer, zIndex: maxZ + 1 };
      return {
        past: [...s.past.slice(-39), cloneSnapshot(s)],
        future: [],
        layers: [...s.layers, created],
        selectedIds: [created.id],
        isDirty: true,
      };
    }),

  updateLayer: (id, patch, recordHistory = false) =>
    set((s) => ({
      ...(recordHistory ? { past: [...s.past.slice(-39), cloneSnapshot(s)], future: [] } : {}),
      layers: s.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)),
      isDirty: true,
    })),

  deleteSelected: () =>
    set((s) => {
      if (s.selectedIds.length === 0) return s;
      const toDelete = new Set(s.selectedIds);
      return {
        past: [...s.past.slice(-39), cloneSnapshot(s)],
        future: [],
        layers: s.layers.filter((l) => !toDelete.has(l.id) || l.locked),
        textEdits: s.textEdits.filter((t) => !toDelete.has(t.id) || t.locked),
        imageEdits: s.imageEdits.filter((im) => !toDelete.has(im.id) || im.locked),
        redactions: s.redactions.filter((r) => !toDelete.has(r.id) || r.locked),
        selectedIds: [],
        isDirty: true,
      };
    }),

  duplicateLayer: (id) =>
    set((s) => {
      const src = s.layers.find((l) => l.id === id);
      if (!src) return s;
      const maxZ = s.layers.reduce((m, l) => Math.max(m, l.zIndex), 0);
      const copy: LayerItem = {
        ...structuredClone(src),
        id: `layer_${crypto.randomUUID().slice(0, 8)}`,
        name: `${src.name} Copy`,
        x: src.x + 14,
        y: src.y + 14,
        zIndex: maxZ + 1,
        locked: false,
      };
      return {
        past: [...s.past.slice(-39), cloneSnapshot(s)],
        future: [],
        layers: [...s.layers, copy],
        selectedIds: [copy.id],
        isDirty: true,
      };
    }),

  reorderLayer: (id, direction) =>
    set((s) => {
      const sorted = [...s.layers].sort((a, b) => a.zIndex - b.zIndex);
      const idx = sorted.findIndex((l) => l.id === id);
      if (idx < 0) return s;
      const [item] = sorted.splice(idx, 1);
      if (direction === 'front') sorted.push(item);
      else if (direction === 'back') sorted.unshift(item);
      else if (direction === 'forward') sorted.splice(Math.min(sorted.length, idx + 1), 0, item);
      else if (direction === 'backward') sorted.splice(Math.max(0, idx - 1), 0, item);
      const reindexed = sorted.map((l, i) => ({ ...l, zIndex: i + 1 }));
      return {
        past: [...s.past.slice(-39), cloneSnapshot(s)],
        future: [],
        layers: reindexed,
        isDirty: true,
      };
    }),

  groupSelected: () =>
    set((s) => {
      const selectedLayers = s.layers.filter((l) => s.selectedIds.includes(l.id));
      if (selectedLayers.length < 2) return s;
      const gid = `grp_${crypto.randomUUID().slice(0, 6)}`;
      return {
        past: [...s.past.slice(-39), cloneSnapshot(s)],
        future: [],
        layers: s.layers.map((l) => (s.selectedIds.includes(l.id) ? { ...l, groupId: gid } : l)),
        isDirty: true,
      };
    }),

  ungroupSelected: () =>
    set((s) => {
      const gids = new Set(
        s.layers
          .filter((l) => s.selectedIds.includes(l.id) && l.groupId)
          .map((l) => l.groupId as string)
      );
      if (gids.size === 0) return s;
      return {
        past: [...s.past.slice(-39), cloneSnapshot(s)],
        future: [],
        layers: s.layers.map((l) =>
          l.groupId && gids.has(l.groupId) ? { ...l, groupId: undefined } : l
        ),
        isDirty: true,
      };
    }),

  copySelected: () =>
    set((s) => ({
      clipboard: structuredClone(s.layers.filter((l) => s.selectedIds.includes(l.id))),
    })),

  pasteClipboard: () =>
    set((s) => {
      if (s.clipboard.length === 0) return s;
      let maxZ = s.layers.reduce((m, l) => Math.max(m, l.zIndex), 0);
      const pasted = s.clipboard.map((item) => {
        maxZ += 1;
        return {
          ...structuredClone(item),
          id: `layer_${crypto.randomUUID().slice(0, 8)}`,
          pageIndex: s.currentPage,
          x: item.x + 16,
          y: item.y + 16,
          zIndex: maxZ,
        };
      });
      return {
        past: [...s.past.slice(-39), cloneSnapshot(s)],
        future: [],
        layers: [...s.layers, ...pasted],
        selectedIds: pasted.map((p) => p.id),
        isDirty: true,
      };
    }),

  upsertTextEdit: (entry) =>
    set((s) => {
      const exists = s.textEdits.some((t) => t.id === entry.id || t.blockId === entry.blockId);
      return {
        past: [...s.past.slice(-39), cloneSnapshot(s)],
        future: [],
        textEdits: exists
          ? s.textEdits.map((t) =>
              t.id === entry.id || t.blockId === entry.blockId ? entry : t
            )
          : [...s.textEdits, entry],
        selectedIds: [entry.id],
        isDirty: true,
      };
    }),

  updateTextEdit: (id, patch, recordHistory = false) =>
    set((s) => ({
      ...(recordHistory ? { past: [...s.past.slice(-39), cloneSnapshot(s)], future: [] } : {}),
      textEdits: s.textEdits.map((t) => (t.id === id ? { ...t, ...patch } : t)),
      isDirty: true,
    })),

  removeTextEdit: (id) =>
    set((s) => ({
      past: [...s.past.slice(-39), cloneSnapshot(s)],
      future: [],
      textEdits: s.textEdits.filter((t) => t.id !== id),
      selectedIds: s.selectedIds.filter((x) => x !== id),
      isDirty: true,
    })),

  upsertImageEdit: (entry) =>
    set((s) => {
      const exists = s.imageEdits.some((im) => im.id === entry.id || im.imageId === entry.imageId);
      return {
        past: [...s.past.slice(-39), cloneSnapshot(s)],
        future: [],
        imageEdits: exists
          ? s.imageEdits.map((im) =>
              im.id === entry.id || im.imageId === entry.imageId ? entry : im
            )
          : [...s.imageEdits, entry],
        selectedIds: [entry.id],
        isDirty: true,
      };
    }),

  updateImageEdit: (id, patch) =>
    set((s) => ({
      imageEdits: s.imageEdits.map((im) => (im.id === id ? { ...im, ...patch } : im)),
      isDirty: true,
    })),

  removeImageEdit: (id) =>
    set((s) => ({
      past: [...s.past.slice(-39), cloneSnapshot(s)],
      future: [],
      imageEdits: s.imageEdits.filter((im) => im.id !== id),
      selectedIds: s.selectedIds.filter((x) => x !== id),
      isDirty: true,
    })),

  addRedaction: (entry) =>
    set((s) => ({
      past: [...s.past.slice(-39), cloneSnapshot(s)],
      future: [],
      redactions: [...s.redactions, entry],
      selectedIds: [entry.id],
      isDirty: true,
    })),

  updateRedaction: (id, patch) =>
    set((s) => ({
      redactions: s.redactions.map((r) => (r.id === id ? { ...r, ...patch } : r)),
      isDirty: true,
    })),

  removeRedaction: (id) =>
    set((s) => ({
      past: [...s.past.slice(-39), cloneSnapshot(s)],
      future: [],
      redactions: s.redactions.filter((r) => r.id !== id),
      selectedIds: s.selectedIds.filter((x) => x !== id),
      isDirty: true,
    })),

  undo: () =>
    set((s) => {
      if (s.past.length === 0) return s;
      const previous = s.past[s.past.length - 1];
      return {
        past: s.past.slice(0, -1),
        future: [cloneSnapshot(s), ...s.future.slice(0, 39)],
        ...previous,
        selectedIds: [],
        isDirty: true,
      };
    }),

  redo: () =>
    set((s) => {
      if (s.future.length === 0) return s;
      const next = s.future[0];
      return {
        past: [...s.past, cloneSnapshot(s)],
        future: s.future.slice(1),
        ...next,
        selectedIds: [],
        isDirty: true,
      };
    }),

  setWatermark: (patch) => set((s) => ({ watermark: { ...s.watermark, ...patch } })),
  setHeaderFooter: (patch) => set((s) => ({ headerFooter: { ...s.headerFooter, ...patch } })),
  setPageNumbers: (patch) => set((s) => ({ pageNumbers: { ...s.pageNumbers, ...patch } })),
  setSecurity: (patch) => set((s) => ({ security: { ...s.security, ...patch } })),

  getSessionPayload: () => {
    const s = get();
    return {
      layers: s.layers,
      textEdits: s.textEdits,
      imageEdits: s.imageEdits,
      redactions: s.redactions,
    };
  },
}));
