import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { AdminPanel } from './features/admin/AdminPanel';
import { isAdminLocation, navigateToRoute } from './utils/routing';
import './index.css';

function RootRouter() {
  const [adminMode, setAdminMode] = useState<boolean>(() => isAdminLocation());

  useEffect(() => {
    const onPopState = () => setAdminMode(isAdminLocation());
    window.addEventListener('popstate', onPopState);
    window.addEventListener('hashchange', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('hashchange', onPopState);
    };
  }, []);

  if (adminMode) {
    return <AdminPanel onBackToEditor={() => navigateToRoute('editor')} />;
  }

  return <App />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RootRouter />
  </StrictMode>
);
