import React, { useRef, useState } from 'react';
import { Download, Lock, ShieldCheck, Trash2, UserCheck, X } from 'lucide-react';
import { useEditorStore } from '../stores/editorStore';

interface PasswordModalProps {
  open: boolean;
  filename: string;
  error?: string | null;
  onSubmit: (password: string) => void;
  onClose: () => void;
}

export function PasswordModal({ open, filename, error, onSubmit, onClose }: PasswordModalProps) {
  const [pw, setPw] = useState('');
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 text-slate-100 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2 text-amber-400">
            <Lock className="h-5 w-5" />
            <h3 className="text-base font-bold">Password-Protected PDF</h3>
          </div>
          <button type="button" onClick={onClose} className="rounded p-1 hover:bg-slate-800">
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mb-3 text-xs text-slate-400">
          Enter the password to decrypt and open <strong>{filename}</strong>.
        </p>
        {error && <p className="mb-3 rounded-lg bg-rose-500/10 p-2 text-xs text-rose-400">{error}</p>}
        <input
          type="password"
          autoFocus
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && pw) onSubmit(pw);
          }}
          placeholder="PDF Password"
          className="mb-4 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm outline-none focus:border-indigo-500"
        />
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-medium hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onSubmit(pw)}
            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            Unlock PDF
          </button>
        </div>
      </div>
    </div>
  );
}

interface SignatureModalProps {
  open: boolean;
  onSave: (dataUrl: string) => void;
  onClose: () => void;
}

export function SignatureModal({ open, onSave, onClose }: SignatureModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [drawing, setDrawing] = useState(false);

  if (!open) return null;

  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top);
    setDrawing(true);
  };

  const moveDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const rect = canvasRef.current.getBoundingClientRect();
    ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
    ctx.stroke();
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-6 text-slate-100 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-base font-bold">Draw Signature</h3>
          <button type="button" onClick={onClose} className="rounded p-1 hover:bg-slate-800">
            <X className="h-4 w-4" />
          </button>
        </div>
        <canvas
          ref={canvasRef}
          width={440}
          height={180}
          onPointerDown={startDraw}
          onPointerMove={moveDraw}
          onPointerUp={() => setDrawing(false)}
          onPointerLeave={() => setDrawing(false)}
          className="w-full touch-none cursor-crosshair rounded-xl border border-slate-700 bg-white"
        />
        <div className="mt-4 flex justify-between">
          <button
            type="button"
            onClick={clearCanvas}
            className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs hover:bg-slate-800"
          >
            Clear
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-4 py-1.5 text-xs hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                if (canvasRef.current) {
                  onSave(canvasRef.current.toDataURL('image/png'));
                }
              }}
              className="rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              Insert Signature
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  onVerifyRedactions: () => Promise<{ verified: boolean; redacted_regions_count: number }>;
  onExport: (commitToWorking: boolean) => Promise<void>;
}

export function ExportModal({
  open,
  onClose,
  onVerifyRedactions,
  onExport,
}: ExportModalProps) {
  const security = useEditorStore((s) => s.security);
  const setSecurity = useEditorStore((s) => s.setSecurity);
  const redactions = useEditorStore((s) => s.redactions);
  const textEdits = useEditorStore((s) => s.textEdits);
  const layers = useEditorStore((s) => s.layers);

  const [busy, setBusy] = useState(false);
  const [verifyMsg, setVerifyMsg] = useState<string | null>(null);
  const [commitWorking, setCommitWorking] = useState(false);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-6 text-slate-100 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-base font-bold">Export & Security Options</h3>
          <button type="button" onClick={onClose} className="rounded p-1 hover:bg-slate-800">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-4 grid grid-cols-3 gap-2 rounded-xl border border-slate-800 bg-slate-950 p-3 text-center text-xs">
          <div>
            <div className="text-lg font-bold text-indigo-400">{textEdits.length}</div>
            <div className="text-slate-400">Text Edits</div>
          </div>
          <div>
            <div className="text-lg font-bold text-emerald-400">{layers.length}</div>
            <div className="text-slate-400">Layers</div>
          </div>
          <div>
            <div className="text-lg font-bold text-rose-400">{redactions.length}</div>
            <div className="text-slate-400">Redactions</div>
          </div>
        </div>

        <div className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block text-slate-400">
              Password Protect Exported PDF (AES-256, optional)
            </label>
            <input
              type="password"
              value={security.encryptPassword}
              onChange={(e) => setSecurity({ encryptPassword: e.target.value })}
              placeholder="Leave blank for unencrypted PDF"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 outline-none focus:border-indigo-500"
            />
          </div>

          <label className="flex items-center justify-between rounded-lg border border-slate-800 px-3 py-2">
            <span>Compress streams & optimize objects</span>
            <input
              type="checkbox"
              checked={security.compress}
              onChange={(e) => setSecurity({ compress: e.target.checked })}
              className="h-4 w-4 accent-indigo-600"
            />
          </label>

          <label className="flex items-center justify-between rounded-lg border border-slate-800 px-3 py-2">
            <span>Flatten annotations into page content</span>
            <input
              type="checkbox"
              checked={security.flattenAnnotations}
              onChange={(e) => setSecurity({ flattenAnnotations: e.target.checked })}
              className="h-4 w-4 accent-indigo-600"
            />
          </label>

          <label className="flex items-center justify-between rounded-lg border border-slate-800 px-3 py-2">
            <span>Scrub Document Metadata & XMP</span>
            <input
              type="checkbox"
              checked={security.scrubMetadata}
              onChange={(e) => setSecurity({ scrubMetadata: e.target.checked })}
              className="h-4 w-4 accent-indigo-600"
            />
          </label>

          <label className="flex items-center justify-between rounded-lg border border-slate-800 px-3 py-2">
            <span>Also commit export as new working version</span>
            <input
              type="checkbox"
              checked={commitWorking}
              onChange={(e) => setCommitWorking(e.target.checked)}
              className="h-4 w-4 accent-indigo-600"
            />
          </label>

          {redactions.length > 0 && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-rose-300">Redaction Safety Audit</span>
                <button
                  type="button"
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const r = await onVerifyRedactions();
                      setVerifyMsg(
                        r.verified
                          ? `Verified: 0 recoverable characters across ${r.redacted_regions_count} region(s).`
                          : 'Warning: some text remained inside redaction box.'
                      );
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-500"
                >
                  <ShieldCheck className="h-3.5 w-3.5" /> Verify Redaction
                </button>
              </div>
              {verifyMsg && <p className="mt-2 text-[11px] text-emerald-300">{verifyMsg}</p>}
            </div>
          )}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-medium hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onExport(commitWorking);
                onClose();
              } finally {
                setBusy(false);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            {busy ? 'Exporting...' : 'Download PDF'}
          </button>
        </div>
      </div>
    </div>
  );
}

interface DocsAuthModalProps {
  open: boolean;
  onClose: () => void;
  onOpenDocument: (docId: string) => void;
  onDeleteDocument: (docId: string) => void;
  onRegister: (email: string, password: string, displayName: string) => Promise<void>;
  onLogin: (email: string, password: string) => Promise<void>;
}

export function DocsAuthModal({
  open,
  onClose,
  onOpenDocument,
  onDeleteDocument,
  onRegister,
  onLogin,
}: DocsAuthModalProps) {
  const user = useEditorStore((s) => s.user);
  const documents = useEditorStore((s) => s.documents);
  const activeDocument = useEditorStore((s) => s.activeDocument);

  const [authTab, setAuthTab] = useState<'docs' | 'login' | 'register'>('docs');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [err, setErr] = useState<string | null>(null);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-800 bg-slate-900 p-6 text-slate-100 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <UserCheck className="h-5 w-5 text-indigo-400" />
            <div>
              <h3 className="text-base font-bold">Workspace Library & Account</h3>
              <p className="text-[11px] text-slate-400">
                Signed in as {user?.display_name || 'Guest'} ({user?.is_guest ? 'Guest Workspace' : user?.email})
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded p-1 hover:bg-slate-800">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-4 flex gap-2 border-b border-slate-800 pb-2 text-xs">
          <button
            type="button"
            onClick={() => setAuthTab('docs')}
            className={`rounded-lg px-3 py-1.5 font-medium ${authTab === 'docs' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:bg-slate-800'}`}
          >
            My Documents ({documents.length})
          </button>
          <button
            type="button"
            onClick={() => setAuthTab('login')}
            className={`rounded-lg px-3 py-1.5 font-medium ${authTab === 'login' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:bg-slate-800'}`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => setAuthTab('register')}
            className={`rounded-lg px-3 py-1.5 font-medium ${authTab === 'register' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:bg-slate-800'}`}
          >
            Save Account
          </button>
        </div>

        {authTab === 'docs' && (
          <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
            {documents.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">
                No documents uploaded in this workspace yet.
              </p>
            ) : (
              documents.map((doc) => (
                <div
                  key={doc.id}
                  className={`flex items-center justify-between rounded-xl border p-3 text-xs ${
                    activeDocument?.id === doc.id
                      ? 'border-indigo-500 bg-indigo-500/10'
                      : 'border-slate-800 bg-slate-950'
                  }`}
                >
                  <div>
                    <div className="font-semibold">{doc.title}</div>
                    <div className="text-[11px] text-slate-400">
                      {doc.page_count} pages · {(doc.file_size / 1024).toFixed(1)} KB · v
                      {doc.current_version}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onOpenDocument(doc.id);
                        onClose();
                      }}
                      className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-500"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteDocument(doc.id)}
                      className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/10"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {(authTab === 'login' || authTab === 'register') && (
          <form
            className="space-y-3 text-xs"
            onSubmit={async (e) => {
              e.preventDefault();
              setErr(null);
              try {
                if (authTab === 'login') await onLogin(email, password);
                else await onRegister(email, password, displayName || 'User');
                setAuthTab('docs');
              } catch (ex) {
                setErr(ex instanceof Error ? ex.message : 'Authentication failed');
              }
            }}
          >
            {err && <div className="rounded-lg bg-rose-500/10 p-2 text-rose-400">{err}</div>}
            {authTab === 'register' && (
              <input
                type="text"
                required
                placeholder="Display Name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 outline-none"
              />
            )}
            <input
              type="email"
              required
              placeholder="Email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 outline-none"
            />
            <input
              type="password"
              required
              minLength={8}
              placeholder="Password (min 8 chars)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 outline-none"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-indigo-600 py-2 font-semibold text-white hover:bg-indigo-500"
            >
              {authTab === 'login' ? 'Sign In' : 'Upgrade Guest Workspace to Account'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
