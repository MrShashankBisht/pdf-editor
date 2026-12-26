import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Database,
  Download,
  Eye,
  FileText,
  HardDrive,
  Lock,
  LogOut,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  adminCheckSession,
  adminLogin,
  cleanupAdminTempFiles,
  deleteAdminDocument,
  deleteAdminStorageObject,
  deleteAdminUser,
  fetchAdminAuditLogs,
  fetchAdminDatabaseTables,
  fetchAdminDocumentDetail,
  fetchAdminDocumentFileBlob,
  fetchAdminDocuments,
  fetchAdminOverview,
  fetchAdminStorage,
  fetchAdminTableRows,
  fetchAdminUsers,
  getAdminToken,
  restoreAdminDocument,
  setAdminToken,
  type AdminAuditLog,
  type AdminDatabaseTable,
  type AdminDocumentDetail,
  type AdminDocumentRecord,
  type AdminOverview,
  type AdminStorageSummary,
  type AdminTableRows,
  type AdminUserRecord,
} from '../../services/adminApi';

type AdminTab = 'overview' | 'documents' | 'users' | 'storage' | 'database' | 'audit';

interface AdminPanelProps {
  onBackToEditor: () => void;
}

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString();
}

export function AdminPanel({ onBackToEditor }: AdminPanelProps) {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [adminUsername, setAdminUsername] = useState<string | null>(null);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState<{ type: 'error' | 'info'; text: string } | null>(null);

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [documents, setDocuments] = useState<AdminDocumentRecord[]>([]);
  const [docSearch, setDocSearch] = useState('');
  const [includeDeleted, setIncludeDeleted] = useState(true);
  const [ownerFilter, setOwnerFilter] = useState<string | null>(null);

  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [userSearch, setUserSearch] = useState('');

  const [storage, setStorage] = useState<AdminStorageSummary | null>(null);
  const [storageNsFilter, setStorageNsFilter] = useState<string>('all');
  const [onlyOrphaned, setOnlyOrphaned] = useState(false);

  const [tables, setTables] = useState<AdminDatabaseTable[]>([]);
  const [selectedTable, setSelectedTable] = useState<string>('documents');
  const [tableRows, setTableRows] = useState<AdminTableRows | null>(null);
  const [tableOffset, setTableOffset] = useState(0);
  const tableLimit = 50;

  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [auditActionFilter, setAuditActionFilter] = useState('');

  const [inspectedDoc, setInspectedDoc] = useState<AdminDocumentDetail | null>(null);
  const [previewPdf, setPreviewPdf] = useState<{ title: string; url: string } | null>(null);
  const [inspectedJson, setInspectedJson] = useState<{ title: string; data: unknown } | null>(null);

  useEffect(() => {
    async function verifyExisting() {
      const token = getAdminToken();
      if (!token) {
        setCheckingAuth(false);
        return;
      }
      try {
        const me = await adminCheckSession();
        setAdminUsername(me.username);
      } catch {
        setAdminToken(null);
        setAdminUsername(null);
      } finally {
        setCheckingAuth(false);
      }
    }
    void verifyExisting();
  }, []);

  useEffect(() => {
    return () => {
      if (previewPdf?.url) {
        URL.revokeObjectURL(previewPdf.url);
      }
    };
  }, [previewPdf]);

  const loadTabData = useCallback(async () => {
    if (!adminUsername) return;
    setLoading(true);
    setBanner(null);
    try {
      if (activeTab === 'overview') {
        setOverview(await fetchAdminOverview());
      } else if (activeTab === 'documents') {
        setDocuments(
          await fetchAdminDocuments({
            query: docSearch,
            ownerId: ownerFilter,
            includeDeleted,
          })
        );
      } else if (activeTab === 'users') {
        setUsers(await fetchAdminUsers(userSearch));
      } else if (activeTab === 'storage') {
        setStorage(await fetchAdminStorage());
      } else if (activeTab === 'database') {
        const tbls = await fetchAdminDatabaseTables();
        setTables(tbls);
        const target = tbls.some((t) => t.name === selectedTable)
          ? selectedTable
          : tbls[0]?.name || 'documents';
        if (target !== selectedTable) setSelectedTable(target);
        setTableRows(await fetchAdminTableRows(target, tableLimit, tableOffset));
      } else if (activeTab === 'audit') {
        setAuditLogs(await fetchAdminAuditLogs({ action: auditActionFilter }));
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load admin data';
      setBanner({ type: 'error', text: message });
      if (!getAdminToken()) {
        setAdminUsername(null);
      }
    } finally {
      setLoading(false);
    }
  }, [
    adminUsername,
    activeTab,
    docSearch,
    ownerFilter,
    includeDeleted,
    userSearch,
    selectedTable,
    tableOffset,
    auditActionFilter,
  ]);

  useEffect(() => {
    void loadTabData();
  }, [loadTabData]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoggingIn(true);
    try {
      const res = await adminLogin(loginUsername.trim(), loginPassword);
      setAdminUsername(res.username);
      setLoginPassword('');
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = () => {
    setAdminToken(null);
    setAdminUsername(null);
    setOverview(null);
    setDocuments([]);
    setUsers([]);
    setStorage(null);
    setTableRows(null);
    setAuditLogs([]);
  };

  const openPdfPreview = async (
    docId: string,
    title: string,
    opts: { source?: 'working' | 'original'; versionId?: string } = {}
  ) => {
    try {
      const blob = await fetchAdminDocumentFileBlob(docId, opts);
      const url = URL.createObjectURL(blob);
      setPreviewPdf((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return { title, url };
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to open PDF',
      });
    }
  };

  const downloadPdf = async (
    docId: string,
    filename: string,
    opts: { source?: 'working' | 'original'; versionId?: string } = {}
  ) => {
    try {
      const blob = await fetchAdminDocumentFileBlob(docId, opts);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Download failed',
      });
    }
  };

  const filteredStorageObjects = useMemo(() => {
    if (!storage) return [];
    return storage.objects.filter((obj) => {
      if (storageNsFilter !== 'all' && obj.namespace !== storageNsFilter) return false;
      if (onlyOrphaned && !obj.orphaned) return false;
      return true;
    });
  }, [storage, storageNsFilter, onlyOrphaned]);

  if (checkingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-300">
        <RefreshCw className="mr-2 h-4 w-4 animate-spin text-indigo-400" />
        <span className="text-sm">Verifying admin session...</span>
      </div>
    );
  }

  if (!adminUsername) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-950 p-4 text-slate-100">
        <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-7 shadow-2xl">
          <div className="mb-6 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-500 text-white shadow">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-base font-bold">PDF Studio Admin</h1>
                <p className="text-xs text-slate-400">Remote database, storage & audit console</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onBackToEditor}
              className="flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Editor
            </button>
          </div>

          {loginError && (
            <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {loginError}
            </div>
          )}

          <form onSubmit={(e) => void handleLogin(e)} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Admin Username
              </label>
              <input
                type="text"
                autoFocus
                required
                value={loginUsername}
                onChange={(e) => setLoginUsername(e.target.value)}
                placeholder="Enter username"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Admin Password
              </label>
              <input
                type="password"
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500"
              />
            </div>

            <button
              type="submit"
              disabled={loggingIn}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white shadow transition hover:bg-indigo-500 disabled:opacity-50"
            >
              <Lock className="h-4 w-4" />
              {loggingIn ? 'Signing in...' : 'Sign In to Admin Panel'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const tabs: Array<{ id: AdminTab; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Overview', icon: <Sparkles className="h-4 w-4" /> },
    { id: 'documents', label: 'Documents', icon: <FileText className="h-4 w-4" /> },
    { id: 'users', label: 'Users', icon: <Users className="h-4 w-4" /> },
    { id: 'storage', label: 'Storage', icon: <HardDrive className="h-4 w-4" /> },
    { id: 'database', label: 'Database', icon: <Database className="h-4 w-4" /> },
    { id: 'audit', label: 'Audit Logs', icon: <Activity className="h-4 w-4" /> },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 border-b border-slate-800 bg-slate-950/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 rounded-lg bg-gradient-to-tr from-indigo-600 to-violet-500 px-2.5 py-1.5 text-xs font-bold text-white shadow-sm">
              <ShieldCheck className="h-4 w-4" />
              <span>PDF Studio Admin</span>
            </div>
            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
              {adminUsername}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadTabData()}
              disabled={loading}
              className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={onBackToEditor}
              className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-medium hover:bg-slate-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Editor
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 pb-2">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'bg-indigo-600 text-white shadow'
                    : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
        {banner && (
          <div
            className={`mb-4 flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs ${
              banner.type === 'error'
                ? 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
            }`}
          >
            <span>{banner.text}</span>
            <button type="button" onClick={() => setBanner(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* OVERVIEW TAB */}
        {activeTab === 'overview' && overview && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                label="Documents"
                value={String(overview.total_documents)}
                sub={`${overview.active_documents} active · ${overview.deleted_documents} deleted`}
              />
              <StatCard
                label="Users"
                value={String(overview.total_users)}
                sub={`${overview.registered_users} registered · ${overview.guest_users} guest`}
              />
              <StatCard
                label="Stored Files"
                value={String(overview.storage_object_count)}
                sub={`${formatBytes(overview.storage_total_bytes)} · ${overview.orphaned_object_count} orphaned`}
              />
              <StatCard
                label="Versions & Audit"
                value={String(overview.total_versions)}
                sub={`${overview.total_audit_logs} audit events`}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
                <h2 className="mb-3 text-sm font-bold text-slate-200">Environment & Storage</h2>
                <dl className="space-y-2 text-xs">
                  <InfoRow label="Storage Backend" value={overview.storage_backend} />
                  <InfoRow label="Storage Location" value={overview.storage_location} mono />
                  <InfoRow label="Database Engine" value={overview.database_dialect} />
                  <InfoRow label="Max Upload Size" value={`${overview.max_upload_size_mb} MB`} />
                  <InfoRow
                    label="Tracked Document Bytes"
                    value={formatBytes(overview.total_document_bytes)}
                  />
                </dl>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
                <h2 className="mb-3 text-sm font-bold text-slate-200">Quick Maintenance</h2>
                <p className="mb-4 text-xs text-slate-400">
                  Run safe cleanup tasks or jump directly into storage and database inspection.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await cleanupAdminTempFiles(24);
                      setBanner({
                        type: 'info',
                        text: `Cleaned up ${res.removed_files} expired temp file(s).`,
                      });
                      void loadTabData();
                    }}
                    className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-medium hover:bg-slate-800"
                  >
                    Clean Expired Temp Files (&gt;24h)
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('documents')}
                    className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
                  >
                    Browse All Documents
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('database')}
                    className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-medium hover:bg-slate-800"
                  >
                    Open Database Browser
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* DOCUMENTS TAB */}
        {activeTab === 'documents' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500" />
                  <input
                    value={docSearch}
                    onChange={(e) => setDocSearch(e.target.value)}
                    placeholder="Search title, filename, doc ID, owner..."
                    className="w-72 rounded-xl border border-slate-800 bg-slate-900 py-2 pl-9 pr-3 text-xs outline-none focus:border-indigo-500"
                  />
                </div>
                <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={includeDeleted}
                    onChange={(e) => setIncludeDeleted(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-950"
                  />
                  Include soft-deleted
                </label>
                {ownerFilter && (
                  <button
                    type="button"
                    onClick={() => setOwnerFilter(null)}
                    className="flex items-center gap-1 rounded-xl border border-indigo-500/40 bg-indigo-500/10 px-2.5 py-1.5 text-xs text-indigo-300"
                  >
                    Owner: {ownerFilter.slice(0, 8)}…
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
              <span className="text-xs text-slate-400">{documents.length} document(s)</span>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Document</th>
                    <th className="px-4 py-3 font-medium">Owner</th>
                    <th className="px-4 py-3 font-medium">Pages / Size</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Updated</th>
                    <th className="px-4 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {documents.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                        No documents found.
                      </td>
                    </tr>
                  ) : (
                    documents.map((doc) => (
                      <tr key={doc.id} className="hover:bg-slate-800/40">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-100">{doc.title}</div>
                          <div className="font-mono text-[11px] text-slate-400">
                            {doc.original_filename} · {doc.id.slice(0, 8)}…
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div>{doc.owner_email || doc.owner_display_name}</div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {doc.owner_id.slice(0, 8)}…
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div>
                            {doc.page_count}p · {formatBytes(doc.file_size)}
                          </div>
                          <div className="text-[11px] text-slate-400">v{doc.current_version}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {doc.is_deleted ? (
                              <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[11px] text-rose-300">
                                Deleted
                              </span>
                            ) : (
                              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[11px] text-emerald-300">
                                Active
                              </span>
                            )}
                            {doc.is_encrypted && (
                              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] text-amber-300">
                                Encrypted
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-400">{formatDate(doc.updated_at)}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              title="Preview Working PDF"
                              onClick={() =>
                                void openPdfPreview(doc.id, `${doc.title} (Working)`, {
                                  source: 'working',
                                })
                              }
                              className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Download Original PDF"
                              onClick={() =>
                                void downloadPdf(doc.id, `${doc.title}-original.pdf`, {
                                  source: 'original',
                                })
                              }
                              className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                setInspectedDoc(await fetchAdminDocumentDetail(doc.id));
                              }}
                              className="rounded-lg border border-slate-700 px-2 py-1 text-[11px] font-medium hover:bg-slate-800"
                            >
                              Inspect
                            </button>
                            {doc.is_deleted ? (
                              <button
                                type="button"
                                title="Restore Document"
                                onClick={async () => {
                                  await restoreAdminDocument(doc.id);
                                  void loadTabData();
                                }}
                                className="rounded-lg p-1.5 text-emerald-400 hover:bg-emerald-500/10"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                title="Soft Delete"
                                onClick={async () => {
                                  await deleteAdminDocument(doc.id, false);
                                  void loadTabData();
                                }}
                                className="rounded-lg p-1.5 text-amber-400 hover:bg-amber-500/10"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              title="Purge Permanently"
                              onClick={async () => {
                                if (
                                  !window.confirm(
                                    `Permanently purge "${doc.title}" and all stored PDF versions?`
                                  )
                                ) {
                                  return;
                                }
                                await deleteAdminDocument(doc.id, true);
                                void loadTabData();
                              }}
                              className="rounded-lg border border-rose-500/30 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-500/15"
                            >
                              Purge
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* USERS TAB */}
        {activeTab === 'users' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500" />
                <input
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search user ID, email, name..."
                  className="w-72 rounded-xl border border-slate-800 bg-slate-900 py-2 pl-9 pr-3 text-xs outline-none focus:border-indigo-500"
                />
              </div>
              <span className="text-xs text-slate-400">{users.length} user(s)</span>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">User</th>
                    <th className="px-4 py-3 font-medium">Type</th>
                    <th className="px-4 py-3 font-medium">Documents</th>
                    <th className="px-4 py-3 font-medium">Total Size</th>
                    <th className="px-4 py-3 font-medium">Created</th>
                    <th className="px-4 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {users.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                        No users found.
                      </td>
                    </tr>
                  ) : (
                    users.map((u) => (
                      <tr key={u.id} className="hover:bg-slate-800/40">
                        <td className="px-4 py-3">
                          <div className="font-semibold">{u.email || u.display_name}</div>
                          <div className="font-mono text-[11px] text-slate-500">{u.id}</div>
                        </td>
                        <td className="px-4 py-3">
                          {u.is_guest ? (
                            <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                              Guest
                            </span>
                          ) : (
                            <span className="rounded bg-indigo-500/15 px-2 py-0.5 text-[11px] text-indigo-300">
                              Registered
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">{u.document_count}</td>
                        <td className="px-4 py-3">{formatBytes(u.total_file_size)}</td>
                        <td className="px-4 py-3 text-slate-400">{formatDate(u.created_at)}</td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setOwnerFilter(u.id);
                                setActiveTab('documents');
                              }}
                              className="rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] hover:bg-slate-800"
                            >
                              View Docs
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                if (
                                  !window.confirm(
                                    `Delete user "${u.email || u.display_name}" and ALL their documents?`
                                  )
                                ) {
                                  return;
                                }
                                await deleteAdminUser(u.id);
                                void loadTabData();
                              }}
                              className="rounded-lg border border-rose-500/30 px-2.5 py-1 text-[11px] text-rose-300 hover:bg-rose-500/15"
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* STORAGE TAB */}
        {activeTab === 'storage' && storage && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-4 text-xs">
              <div>
                <div className="font-semibold text-slate-200">
                  Backend: <span className="text-indigo-400">{storage.backend}</span> ·{' '}
                  {storage.total_objects} files ({formatBytes(storage.total_bytes)})
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-slate-400">{storage.location}</div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={storageNsFilter}
                  onChange={(e) => setStorageNsFilter(e.target.value)}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs outline-none"
                >
                  <option value="all">All folders</option>
                  <option value="originals">originals/</option>
                  <option value="working">working/</option>
                  <option value="versions">versions/</option>
                  <option value="temp">temp/</option>
                </select>
                <label className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5">
                  <input
                    type="checkbox"
                    checked={onlyOrphaned}
                    onChange={(e) => setOnlyOrphaned(e.target.checked)}
                  />
                  Only orphaned ({storage.orphaned_count})
                </label>
              </div>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Storage Key</th>
                    <th className="px-4 py-3 font-medium">Folder</th>
                    <th className="px-4 py-3 font-medium">Size</th>
                    <th className="px-4 py-3 font-medium">DB Link</th>
                    <th className="px-4 py-3 font-medium">Modified</th>
                    <th className="px-4 py-3 text-right font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredStorageObjects.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                        No storage objects match the current filter.
                      </td>
                    </tr>
                  ) : (
                    filteredStorageObjects.map((obj) => (
                      <tr key={obj.key} className="hover:bg-slate-800/40">
                        <td className="px-4 py-2.5 font-mono text-[11px]">{obj.key}</td>
                        <td className="px-4 py-2.5">{obj.namespace}</td>
                        <td className="px-4 py-2.5">{formatBytes(obj.size_bytes)}</td>
                        <td className="px-4 py-2.5">
                          {obj.orphaned ? (
                            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] text-amber-300">
                              Orphaned
                            </span>
                          ) : (
                            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[11px] text-emerald-300">
                              Referenced
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-slate-400">{formatDate(obj.modified_at)}</td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              if (!window.confirm(`Delete storage object "${obj.key}"?`)) return;
                              await deleteAdminStorageObject(obj.key);
                              void loadTabData();
                            }}
                            className="rounded-lg border border-rose-500/30 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-500/15"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* DATABASE TAB */}
        {activeTab === 'database' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {tables.map((t) => (
                  <button
                    key={t.name}
                    type="button"
                    onClick={() => {
                      setSelectedTable(t.name);
                      setTableOffset(0);
                    }}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                      selectedTable === t.name
                        ? 'border-indigo-500 bg-indigo-600 text-white'
                        : 'border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {t.name} ({t.row_count})
                  </button>
                ))}
              </div>

              {tableRows && (
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <button
                    type="button"
                    disabled={tableOffset === 0}
                    onClick={() => setTableOffset(Math.max(0, tableOffset - tableLimit))}
                    className="rounded-lg border border-slate-800 px-2.5 py-1 hover:bg-slate-900 disabled:opacity-40"
                  >
                    Prev
                  </button>
                  <span>
                    {tableRows.total_rows === 0
                      ? '0 rows'
                      : `${tableOffset + 1}–${Math.min(
                          tableOffset + tableRows.rows.length,
                          tableRows.total_rows
                        )} of ${tableRows.total_rows}`}
                  </span>
                  <button
                    type="button"
                    disabled={tableOffset + tableLimit >= tableRows.total_rows}
                    onClick={() => setTableOffset(tableOffset + tableLimit)}
                    className="rounded-lg border border-slate-800 px-2.5 py-1 hover:bg-slate-900 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              )}
            </div>

            {tableRows && (
              <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                    <tr>
                      {tableRows.columns.map((col) => (
                        <th key={col} className="whitespace-nowrap px-3 py-2.5 font-medium">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {tableRows.rows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={Math.max(1, tableRows.columns.length)}
                          className="px-4 py-10 text-center text-slate-500"
                        >
                          Table is empty.
                        </td>
                      </tr>
                    ) : (
                      tableRows.rows.map((row, idx) => (
                        <tr key={idx} className="hover:bg-slate-800/40">
                          {tableRows.columns.map((col) => {
                            const val = row[col];
                            const isObj = val !== null && typeof val === 'object';
                            const display = isObj
                              ? JSON.stringify(val)
                              : val === null || val === undefined
                                ? 'null'
                                : String(val);
                            return (
                              <td
                                key={col}
                                className="max-w-[220px] truncate px-3 py-2 font-mono text-[11px]"
                              >
                                {isObj || display.length > 48 ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setInspectedJson({
                                        title: `${tableRows.table}.${col}`,
                                        data: val,
                                      })
                                    }
                                    className="text-left text-indigo-300 underline decoration-dotted hover:text-indigo-200"
                                  >
                                    {display}
                                  </button>
                                ) : (
                                  <span>{display}</span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* AUDIT LOGS TAB */}
        {activeTab === 'audit' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500" />
                <input
                  value={auditActionFilter}
                  onChange={(e) => setAuditActionFilter(e.target.value)}
                  placeholder="Filter by action (e.g. document.uploaded)..."
                  className="w-80 rounded-xl border border-slate-800 bg-slate-900 py-2 pl-9 pr-3 text-xs outline-none focus:border-indigo-500"
                />
              </div>
              <span className="text-xs text-slate-400">{auditLogs.length} log(s)</span>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-slate-950/60 text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Time</th>
                    <th className="px-4 py-3 font-medium">Action</th>
                    <th className="px-4 py-3 font-medium">User ID</th>
                    <th className="px-4 py-3 font-medium">Document ID</th>
                    <th className="px-4 py-3 font-medium">IP</th>
                    <th className="px-4 py-3 font-medium">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                        No audit entries found.
                      </td>
                    </tr>
                  ) : (
                    auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-800/40">
                        <td className="whitespace-nowrap px-4 py-2.5 text-slate-400">
                          {formatDate(log.created_at)}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] font-semibold text-indigo-300">
                          {log.action}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-slate-400">
                          {log.user_id || '—'}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-slate-400">
                          {log.document_id || '—'}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-slate-400">
                          {log.ip_address || '—'}
                        </td>
                        <td className="max-w-[260px] truncate px-4 py-2.5 font-mono text-[11px]">
                          <button
                            type="button"
                            onClick={() =>
                              setInspectedJson({ title: log.action, data: log.details_json })
                            }
                            className="text-slate-300 underline decoration-dotted hover:text-white"
                          >
                            {JSON.stringify(log.details_json)}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* Document Inspector Modal */}
      {inspectedDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="flex max-h-[88vh] w-full max-w-3xl flex-col rounded-2xl border border-slate-800 bg-slate-900 text-xs shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
              <div>
                <h3 className="text-sm font-bold">{inspectedDoc.title}</h3>
                <p className="font-mono text-[11px] text-slate-400">{inspectedDoc.id}</p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedDoc(null)}
                className="rounded-lg p-1 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <InfoRow label="Original Filename" value={inspectedDoc.original_filename} />
                <InfoRow
                  label="Owner"
                  value={inspectedDoc.owner_email || inspectedDoc.owner_display_name}
                />
                <InfoRow label="Original Key" value={inspectedDoc.original_storage_key} mono />
                <InfoRow label="Working Key" value={inspectedDoc.working_storage_key} mono />
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void openPdfPreview(inspectedDoc.id, `${inspectedDoc.title} (Working)`, {
                      source: 'working',
                    })
                  }
                  className="rounded-xl bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-500"
                >
                  Preview Working PDF
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void openPdfPreview(inspectedDoc.id, `${inspectedDoc.title} (Original)`, {
                      source: 'original',
                    })
                  }
                  className="rounded-xl border border-slate-700 px-3 py-1.5 hover:bg-slate-800"
                >
                  Preview Original PDF
                </button>
              </div>

              <div>
                <h4 className="mb-2 font-bold text-slate-300">
                  Versions ({inspectedDoc.versions.length})
                </h4>
                <div className="space-y-2">
                  {inspectedDoc.versions.map((v) => (
                    <div
                      key={v.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950 px-3 py-2"
                    >
                      <div>
                        <span className="font-semibold text-indigo-300">v{v.version_number}</span> ·{' '}
                        <span>{v.label}</span>
                        <div className="font-mono text-[10px] text-slate-500">{v.storage_key}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-slate-400">{formatBytes(v.file_size)}</span>
                        <button
                          type="button"
                          onClick={() =>
                            void openPdfPreview(
                              inspectedDoc.id,
                              `${inspectedDoc.title} v${v.version_number}`,
                              { versionId: v.id }
                            )
                          }
                          className="rounded-lg border border-slate-700 px-2 py-1 hover:bg-slate-800"
                        >
                          Preview
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void downloadPdf(
                              inspectedDoc.id,
                              `${inspectedDoc.title}-v${v.version_number}.pdf`,
                              { versionId: v.id }
                            )
                          }
                          className="rounded-lg border border-slate-700 px-2 py-1 hover:bg-slate-800"
                        >
                          Download
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="mb-1.5 font-bold text-slate-300">Metadata JSON</h4>
                <pre className="max-h-40 overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-slate-300">
                  {JSON.stringify(inspectedDoc.metadata_json, null, 2)}
                </pre>
              </div>

              <div>
                <h4 className="mb-1.5 font-bold text-slate-300">Editor State JSON</h4>
                <pre className="max-h-56 overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] text-slate-300">
                  {JSON.stringify(inspectedDoc.editor_state_json, null, 2)}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PDF Inline Preview Modal */}
      {previewPdf && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="flex h-[88vh] w-full max-w-5xl flex-col rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
              <span className="text-xs font-bold text-slate-200">{previewPdf.title}</span>
              <button
                type="button"
                onClick={() => setPreviewPdf(null)}
                className="rounded-lg p-1 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <iframe
              title={previewPdf.title}
              src={previewPdf.url}
              className="h-full w-full flex-1 rounded-b-2xl bg-slate-950"
            />
          </div>
        </div>
      )}

      {/* JSON Cell Inspector Modal */}
      {inspectedJson && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="flex max-h-[80vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
              <span className="font-mono text-xs font-bold text-slate-200">
                {inspectedJson.title}
              </span>
              <button
                type="button"
                onClick={() => setInspectedJson(null)}
                className="rounded-lg p-1 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <pre className="flex-1 overflow-auto p-4 font-mono text-[11px] text-slate-300">
              {typeof inspectedJson.data === 'string'
                ? inspectedJson.data
                : JSON.stringify(inspectedJson.data, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
      <div className="text-xs font-medium text-slate-400">{label}</div>
      <div className="mt-1 text-2xl font-bold text-slate-100">{value}</div>
      <div className="mt-1 text-[11px] text-slate-400">{sub}</div>
    </div>
  );
}

function InfoRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-xl border border-slate-800 bg-slate-950 px-3 py-2">
      <dt className="text-[11px] text-slate-400">{label}</dt>
      <dd className={`break-all text-xs text-slate-200 ${mono ? 'font-mono' : ''}`}>{value}</dd>
    </div>
  );
}
