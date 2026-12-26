import { ApiError } from './api';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/pdfeditor/api/v1';
const ADMIN_TOKEN_KEY = 'pdf_studio_admin_token';

export interface AdminOverview {
  total_users: number;
  registered_users: number;
  guest_users: number;
  total_documents: number;
  active_documents: number;
  deleted_documents: number;
  total_versions: number;
  total_audit_logs: number;
  total_document_bytes: number;
  storage_backend: string;
  storage_location: string;
  storage_object_count: number;
  storage_total_bytes: number;
  orphaned_object_count: number;
  database_dialect: string;
  max_upload_size_mb: number;
}

export interface AdminUserRecord {
  id: string;
  email: string | null;
  display_name: string;
  is_guest: boolean;
  document_count: number;
  total_file_size: number;
  created_at: string;
}

export interface AdminDocumentRecord {
  id: string;
  owner_id: string;
  owner_email: string | null;
  owner_display_name: string;
  title: string;
  original_filename: string;
  original_storage_key: string;
  working_storage_key: string;
  file_size: number;
  page_count: number;
  is_encrypted: boolean;
  is_deleted: boolean;
  current_version: number;
  metadata_json: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface AdminVersionRecord {
  id: string;
  document_id: string;
  version_number: number;
  label: string;
  storage_key: string;
  file_size: number;
  created_by: string;
  created_at: string;
}

export interface AdminDocumentDetail extends AdminDocumentRecord {
  editor_state_json: Record<string, unknown>;
  versions: AdminVersionRecord[];
}

export interface AdminStorageObject {
  key: string;
  namespace: string;
  size_bytes: number;
  modified_at: string | null;
  orphaned: boolean;
}

export interface AdminStorageSummary {
  backend: string;
  location: string;
  total_objects: number;
  total_bytes: number;
  orphaned_count: number;
  objects: AdminStorageObject[];
}

export interface AdminAuditLog {
  id: string;
  user_id: string | null;
  document_id: string | null;
  action: string;
  details_json: Record<string, unknown>;
  ip_address: string | null;
  created_at: string;
}

export interface AdminDatabaseTable {
  name: string;
  row_count: number;
  columns: string[];
}

export interface AdminTableRows {
  table: string;
  total_rows: number;
  columns: string[];
  rows: Array<Record<string, unknown>>;
}

export function getAdminToken(): string | null {
  return localStorage.getItem(ADMIN_TOKEN_KEY);
}

export function setAdminToken(token: string | null): void {
  if (token) {
    localStorage.setItem(ADMIN_TOKEN_KEY, token);
  } else {
    localStorage.removeItem(ADMIN_TOKEN_KEY);
  }
}

async function adminFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getAdminToken();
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
    try {
      const data = await res.json();
      if (typeof data?.detail === 'string') {
        msg = data.detail;
      } else if (data?.detail?.message) {
        msg = data.detail.message;
      }
    } catch {
      // ignore json parse failure
    }
    if (res.status === 401 || res.status === 403) {
      if (path !== '/admin/login') {
        setAdminToken(null);
      }
    }
    throw new ApiError(msg, res.status);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export async function adminLogin(
  username: string,
  password: string
): Promise<{ access_token: string; username: string }> {
  const res = await adminFetch<{ access_token: string; token_type: string; username: string }>(
    '/admin/login',
    {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }
  );
  setAdminToken(res.access_token);
  return res;
}

export async function adminCheckSession(): Promise<{ username: string; role: string }> {
  return adminFetch('/admin/me');
}

export async function fetchAdminOverview(): Promise<AdminOverview> {
  return adminFetch('/admin/overview');
}

export async function fetchAdminUsers(query = ''): Promise<AdminUserRecord[]> {
  const params = new URLSearchParams({ limit: '250' });
  if (query.trim()) params.set('q', query.trim());
  return adminFetch(`/admin/users?${params.toString()}`);
}

export async function deleteAdminUser(userId: string): Promise<void> {
  return adminFetch(`/admin/users/${encodeURIComponent(userId)}`, { method: 'DELETE' });
}

export async function fetchAdminDocuments(opts: {
  query?: string;
  ownerId?: string | null;
  includeDeleted?: boolean;
}): Promise<AdminDocumentRecord[]> {
  const params = new URLSearchParams({
    limit: '250',
    include_deleted: String(opts.includeDeleted ?? true),
  });
  if (opts.query?.trim()) params.set('q', opts.query.trim());
  if (opts.ownerId) params.set('owner_id', opts.ownerId);
  return adminFetch(`/admin/documents?${params.toString()}`);
}

export async function fetchAdminDocumentDetail(docId: string): Promise<AdminDocumentDetail> {
  return adminFetch(`/admin/documents/${encodeURIComponent(docId)}`);
}

export async function fetchAdminDocumentFileBlob(
  docId: string,
  opts: { source?: 'working' | 'original'; versionId?: string } = {}
): Promise<Blob> {
  const token = getAdminToken();
  const params = new URLSearchParams();
  if (opts.versionId) {
    params.set('version_id', opts.versionId);
  } else {
    params.set('source', opts.source || 'working');
  }
  const res = await fetch(
    `${API_BASE}/admin/documents/${encodeURIComponent(docId)}/file?${params.toString()}`,
    {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }
  );
  if (!res.ok) {
    throw new ApiError(`Failed to load PDF (${res.status})`, res.status);
  }
  return res.blob();
}

export async function restoreAdminDocument(docId: string): Promise<AdminDocumentRecord> {
  return adminFetch(`/admin/documents/${encodeURIComponent(docId)}/restore`, { method: 'POST' });
}

export async function deleteAdminDocument(docId: string, hard = false): Promise<void> {
  return adminFetch(`/admin/documents/${encodeURIComponent(docId)}?hard=${hard}`, {
    method: 'DELETE',
  });
}

export async function fetchAdminStorage(): Promise<AdminStorageSummary> {
  return adminFetch('/admin/storage');
}

export async function cleanupAdminTempFiles(ttlHours = 24): Promise<{ removed_files: number }> {
  return adminFetch(`/admin/storage/cleanup-temp?ttl_hours=${ttlHours}`, { method: 'POST' });
}

export async function deleteAdminStorageObject(key: string): Promise<void> {
  return adminFetch(`/admin/storage/object?key=${encodeURIComponent(key)}`, {
    method: 'DELETE',
  });
}

export async function fetchAdminAuditLogs(opts: {
  action?: string;
  userId?: string;
  documentId?: string;
}): Promise<AdminAuditLog[]> {
  const params = new URLSearchParams({ limit: '200' });
  if (opts.action?.trim()) params.set('action', opts.action.trim());
  if (opts.userId?.trim()) params.set('user_id', opts.userId.trim());
  if (opts.documentId?.trim()) params.set('document_id', opts.documentId.trim());
  return adminFetch(`/admin/audit-logs?${params.toString()}`);
}

export async function fetchAdminDatabaseTables(): Promise<AdminDatabaseTable[]> {
  return adminFetch('/admin/database/tables');
}

export async function fetchAdminTableRows(
  table: string,
  limit = 50,
  offset = 0
): Promise<AdminTableRows> {
  return adminFetch(
    `/admin/database/tables/${encodeURIComponent(table)}?limit=${limit}&offset=${offset}`
  );
}
