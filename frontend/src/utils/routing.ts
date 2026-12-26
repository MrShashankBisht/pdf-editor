function normalizeBase(base: string): string {
  const trimmed = base.replace(/\/+$/, '');
  return trimmed || '';
}

export function isAdminLocation(): boolean {
  if (typeof window === 'undefined') return false;
  const path = window.location.pathname.replace(/\/+$/, '');
  return path.endsWith('/admin') || window.location.hash === '#/admin';
}

export function navigateToRoute(target: 'editor' | 'admin'): void {
  const base = normalizeBase(import.meta.env.BASE_URL || '/pdfeditor/');
  const nextPath = target === 'admin' ? `${base}/admin` : `${base || '/'}`;
  window.history.pushState({}, '', nextPath);
  window.dispatchEvent(new PopStateEvent('popstate'));
}
