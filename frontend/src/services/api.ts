import type {
  DocumentInspection,
  DocumentRecord,
  EditorSessionPayload,
  ExportRequestPayload,
  HeaderFooterConfig,
  PageNumberConfig,
  SearchHit,
  SecurityExportConfig,
  UserProfile,
  VersionRecord,
  WatermarkConfig,
} from '../types/editor';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/pdfeditor/api/v1';
const TOKEN_STORAGE_KEY = 'pdf_studio_auth_token';

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers || {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    let code: string | undefined;
    try {
      const data = await res.json();
      if (typeof data?.detail === 'string') {
        msg = data.detail;
      } else if (data?.detail?.message) {
        msg = data.detail.message;
        code = data.detail.code;
      }
    } catch {
      // ignore json parse failure
    }
    throw new ApiError(msg, res.status, code);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: UserProfile;
}

export async function ensureAuthSession(): Promise<UserProfile> {
  const token = getStoredToken();
  if (token) {
    try {
      return await apiFetch<UserProfile>('/auth/me');
    } catch {
      setStoredToken(null);
    }
  }
  const guest = await apiFetch<AuthResponse>('/auth/guest', { method: 'POST' });
  setStoredToken(guest.access_token);
  return guest.user;
}

export async function registerAccount(
  email: string,
  password: string,
  displayName: string,
  guestUserId?: string
): Promise<AuthResponse> {
  const query = guestUserId ? `?guest_user_id=${encodeURIComponent(guestUserId)}` : '';
  const res = await apiFetch<AuthResponse>(`/auth/register${query}`, {
    method: 'POST',
    body: JSON.stringify({ email, password, display_name: displayName }),
  });
  setStoredToken(res.access_token);
  return res;
}

export async function loginAccount(email: string, password: string): Promise<AuthResponse> {
  const res = await apiFetch<AuthResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  setStoredToken(res.access_token);
  return res;
}

export async function uploadPdfFile(
  file: File,
  password?: string,
  title?: string
): Promise<DocumentRecord> {
  const form = new FormData();
  form.append('file', file);
  if (password) form.append('password', password);
  if (title) form.append('title', title);
  return apiFetch<DocumentRecord>('/documents/upload', { method: 'POST', body: form });
}

export async function listDocuments(): Promise<DocumentRecord[]> {
  return apiFetch<DocumentRecord[]>('/documents');
}

export async function getDocument(docId: string): Promise<DocumentRecord> {
  return apiFetch<DocumentRecord>(`/documents/${docId}`);
}

export async function renameDocument(docId: string, title: string): Promise<DocumentRecord> {
  return apiFetch<DocumentRecord>(`/documents/${docId}/rename`, {
    method: 'PATCH',
    body: JSON.stringify({ title }),
  });
}

export async function deleteDocument(docId: string): Promise<void> {
  return apiFetch<void>(`/documents/${docId}`, { method: 'DELETE' });
}

export async function fetchDocumentPdfBytes(
  docId: string,
  source: 'working' | 'original' = 'working'
): Promise<Uint8Array> {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE}/documents/${docId}/file?source=${source}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new ApiError(`Failed to load PDF (${res.status})`, res.status);
  }
  const buf = await res.arrayBuffer();
  return new Uint8Array(buf);
}

export async function inspectDocument(docId: string): Promise<DocumentInspection> {
  return apiFetch<DocumentInspection>(`/documents/${docId}/inspect`);
}

export async function searchDocument(docId: string, query: string): Promise<SearchHit[]> {
  const res = await apiFetch<{ query: string; total_hits: number; hits: SearchHit[] }>(
    `/documents/${docId}/search?q=${encodeURIComponent(query)}`
  );
  return res.hits;
}

export async function saveEditingSession(
  docId: string,
  session: EditorSessionPayload,
  createVersion = false,
  versionLabel?: string
): Promise<DocumentRecord> {
  return apiFetch<DocumentRecord>(`/documents/${docId}/session`, {
    method: 'PUT',
    body: JSON.stringify({
      editor_state_json: session,
      create_version: createVersion,
      version_label: versionLabel,
    }),
  });
}

export async function listVersions(docId: string): Promise<VersionRecord[]> {
  return apiFetch<VersionRecord[]>(`/documents/${docId}/versions`);
}

export async function restoreVersion(docId: string, versionId: string): Promise<DocumentRecord> {
  return apiFetch<DocumentRecord>(`/documents/${docId}/versions/${versionId}/restore`, {
    method: 'POST',
  });
}

export async function restoreOriginalDocument(docId: string): Promise<DocumentRecord> {
  return apiFetch<DocumentRecord>(`/documents/${docId}/restore-original`, { method: 'POST' });
}

export async function exportEditedPdf(
  docId: string,
  payload: ExportRequestPayload
): Promise<{ blob: Blob; redactionVerified: string }> {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE}/documents/${docId}/export`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    let msg = `Export failed (${res.status})`;
    try {
      const err = await res.json();
      msg = err?.detail || msg;
    } catch {
      // ignore
    }
    throw new ApiError(msg, res.status);
  }
  const redactionVerified = res.headers.get('X-Redaction-Verified') || 'n/a';
  const blob = await res.blob();
  return { blob, redactionVerified };
}

export async function verifyRedactions(
  docId: string,
  payload: ExportRequestPayload
): Promise<{ verified: boolean; redacted_regions_count: number; leaked_text_hits: unknown[]; metadata_scrubbed: boolean }> {
  return apiFetch(`/documents/${docId}/verify-redaction`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function reorderPages(docId: string, pageOrder: number[]): Promise<DocumentRecord> {
  return apiFetch<DocumentRecord>(`/documents/${docId}/pages/reorder`, {
    method: 'POST',
    body: JSON.stringify({ page_order: pageOrder }),
  });
}

export async function rotatePages(
  docId: string,
  pageIndices: number[],
  angle: 90 | 180 | 270 | -90
): Promise<DocumentRecord> {
  return apiFetch<DocumentRecord>(`/documents/${docId}/pages/rotate`, {
    method: 'POST',
    body: JSON.stringify({ page_indices: pageIndices, angle }),
  });
}

export async function duplicatePage(docId: string, pageIndex: number): Promise<DocumentRecord> {
  return apiFetch<DocumentRecord>(`/documents/${docId}/pages/duplicate`, {
    method: 'POST',
    body: JSON.stringify({ page_index: pageIndex }),
  });
}

export async function deletePages(docId: string, pageIndices: number[]): Promise<DocumentRecord> {
  return apiFetch<DocumentRecord>(`/documents/${docId}/pages/delete`, {
    method: 'POST',
    body: JSON.stringify({ page_indices: pageIndices }),
  });
}

export async function insertBlankPage(
  docId: string,
  afterPageIndex: number,
  width = 595.276,
  height = 841.89
): Promise<DocumentRecord> {
  return apiFetch<DocumentRecord>(`/documents/${docId}/pages/insert-blank`, {
    method: 'POST',
    body: JSON.stringify({ after_page_index: afterPageIndex, width, height }),
  });
}

export async function importPdfPages(
  docId: string,
  file: File,
  insertAt = -1,
  fromPage = 0,
  toPage = -1
): Promise<DocumentRecord> {
  const form = new FormData();
  form.append('file', file);
  form.append('insert_at', String(insertAt));
  form.append('from_page', String(fromPage));
  form.append('to_page', String(toPage));
  return apiFetch<DocumentRecord>(`/documents/${docId}/pages/import`, {
    method: 'POST',
    body: form,
  });
}

export async function findAndReplace(
  docId: string,
  findText: string,
  replaceText: string,
  caseSensitive = false
): Promise<{ replacements_made: number; pages_affected: number[] }> {
  return apiFetch(`/documents/${docId}/find-replace`, {
    method: 'POST',
    body: JSON.stringify({
      find_text: findText,
      replace_text: replaceText,
      case_sensitive: caseSensitive,
    }),
  });
}

export async function setPageLabels(
  docId: string,
  style: 'D' | 'r' | 'R' | 'a' | 'A',
  prefix: string,
  startNumber: number
): Promise<DocumentRecord> {
  return apiFetch<DocumentRecord>(`/documents/${docId}/pages/labels`, {
    method: 'POST',
    body: JSON.stringify({ start_page: 0, style, prefix, start_number: startNumber }),
  });
}

export async function splitPdfPages(docId: string, pageIndices: number[]): Promise<Blob> {
  const token = getStoredToken();
  const res = await fetch(`${API_BASE}/documents/${docId}/split`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ page_indices: pageIndices }),
  });
  if (!res.ok) throw new ApiError('Split failed', res.status);
  return res.blob();
}

export async function compressDocument(
  docId: string
): Promise<{ before_bytes: number; after_bytes: number; saved_bytes: number }> {
  return apiFetch(`/documents/${docId}/compress`, { method: 'POST' });
}

export async function mergePdfFiles(files: File[]): Promise<Blob> {
  const token = getStoredToken();
  const form = new FormData();
  for (const f of files) form.append('files', f);
  const res = await fetch(`${API_BASE}/tools/merge`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  });
  if (!res.ok) throw new ApiError('Merge failed', res.status);
  return res.blob();
}

export async function validateAndUploadImage(
  file: File
): Promise<{ format: string; width: number; height: number; data_url: string }> {
  const form = new FormData();
  form.append('file', file);
  return apiFetch('/tools/validate-image', { method: 'POST', body: form });
}

export async function sanitizeUploadedSvg(file: File): Promise<{ svg_markup: string }> {
  const form = new FormData();
  form.append('file', file);
  return apiFetch('/tools/sanitize-svg', { method: 'POST', body: form });
}

export function buildExportPayload(params: {
  session: EditorSessionPayload;
  watermark: WatermarkConfig;
  headerFooter: HeaderFooterConfig;
  pageNumbers: PageNumberConfig;
  security: SecurityExportConfig;
  commitToWorking: boolean;
  versionLabel?: string;
}): ExportRequestPayload {
  const { session, watermark, headerFooter, pageNumbers, security, commitToWorking, versionLabel } =
    params;
  return {
    text_replacements: session.textEdits
      .filter((t) => t.visible)
      .map((t) => ({
        page_index: t.pageIndex,
        orig_bbox: t.origBbox,
        new_text: t.newText,
        font_family: t.fontFamily,
        font_size: t.fontSize,
        color_hex: t.colorHex,
        background_color: t.backgroundColor || null,
        bold: t.bold,
        italic: t.italic,
        underline: t.underline,
        strikethrough: t.strikethrough,
        align: t.align,
        line_height: t.lineHeight,
        char_spacing: t.charSpacing,
        opacity: t.opacity,
        rotation: t.rotation,
        mode: t.mode,
        target_bbox: t.targetBbox,
      })),
    image_replacements: session.imageEdits
      .filter((im) => im.visible)
      .map((im) => ({
        page_index: im.pageIndex,
        orig_bbox: im.origBbox,
        image_data_url: im.imageDataUrl || null,
        remove_only: im.removeOnly,
        keep_aspect_ratio: im.keepAspectRatio,
        opacity: im.opacity,
        rotation: im.rotation,
        flip_x: im.flipX,
        flip_y: im.flipY,
        border_color: im.borderColor || null,
        border_width: im.borderWidth,
      })),
    overlays: session.layers
      .filter((l) => l.visible)
      .map((l) => ({
        id: l.id,
        type: l.type,
        page_index: l.pageIndex,
        x: l.x,
        y: l.y,
        width: l.width,
        height: l.height,
        rotation: l.rotation,
        opacity: l.opacity,
        visible: l.visible,
        z_index: l.zIndex,
        text: l.text,
        font_family: l.fontFamily || 'Helvetica',
        font_size: l.fontSize || 14,
        color: l.color || '#111827',
        background_color: l.backgroundColor || null,
        border_color: l.borderColor || null,
        border_width: l.borderWidth || 0,
        padding: l.padding ?? 4,
        bold: Boolean(l.bold),
        italic: Boolean(l.italic),
        underline: Boolean(l.underline),
        strikethrough: Boolean(l.strikethrough),
        align: l.align || 'left',
        line_height: l.lineHeight || 1.25,
        char_spacing: l.charSpacing || 0,
        shape_kind: l.shapeKind || null,
        fill_color: l.fillColor || null,
        stroke_color: l.strokeColor || '#111827',
        stroke_width: l.strokeWidth ?? 2,
        corner_radius: l.cornerRadius ?? 8,
        sides: l.sides ?? 5,
        points: l.points || null,
        svg_markup: l.svgMarkup || null,
        image_data_url: l.imageDataUrl || null,
        flip_x: Boolean(l.flipX),
        flip_y: Boolean(l.flipY),
        crop: l.crop || null,
        stamp_label: l.stampLabel || null,
        author: l.author || null,
        save_as_native_annotation: l.saveAsNativeAnnotation ?? true,
      })),
    redactions: session.redactions
      .filter((r) => r.visible)
      .map((r) => ({
        page_index: r.pageIndex,
        bbox: r.bbox,
        fill_color: r.fillColor,
        overlay_text: r.overlayText || null,
      })),
    watermark: watermark.enabled
      ? {
          text: watermark.text,
          font_size: watermark.fontSize,
          color: watermark.color,
          opacity: watermark.opacity,
          rotation: watermark.rotation,
        }
      : null,
    header_footer: headerFooter.enabled
      ? {
          header_left: headerFooter.headerLeft || null,
          header_center: headerFooter.headerCenter || null,
          header_right: headerFooter.headerRight || null,
          footer_left: headerFooter.footerLeft || null,
          footer_center: headerFooter.footerCenter || null,
          footer_right: headerFooter.footerRight || null,
          font_size: headerFooter.fontSize,
          color: headerFooter.color,
        }
      : null,
    page_numbers: pageNumbers.enabled
      ? {
          position: pageNumbers.position,
          format_template: pageNumbers.formatTemplate,
          start_number: pageNumbers.startNumber,
          font_size: pageNumbers.fontSize,
          color: pageNumbers.color,
        }
      : null,
    security: {
      encrypt_password: security.encryptPassword || null,
      owner_password: security.ownerPassword || null,
      flatten_annotations: security.flattenAnnotations,
      compress: security.compress,
      scrub_metadata: security.scrubMetadata,
    },
    commit_to_working: commitToWorking,
    version_label: versionLabel || null,
  };
}
