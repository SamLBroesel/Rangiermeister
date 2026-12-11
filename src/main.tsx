import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../branding/colors.css';
import './ui/styles/fonts.css';
import './ui/styles/tokens.css';
import './ui/styles/base.css';
import './ui/styles/components.css';
import './ui/styles/pages.css';
import './ui/styles/app.css';
import './ui/styles/session.css';
import { App } from './App';
import { startPwa } from './app/pwa';
import { ThemeProvider } from './app/theme';
import { completePendingDropboxLogin } from './sync/dropbox/instance';
import { captureDropboxRedirect } from './sync/dropbox/redirect';
import { startAutoSync } from './sync/syncService';

// Rücksprung von der Dropbox-Anmeldung sichern, bevor das Hash-Routing die Adresse verwendet.
captureDropboxRedirect();
void completePendingDropboxLogin();

startPwa();
startAutoSync();

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Element #root fehlt in index.html');

createRoot(rootElement).render(
  <StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </StrictMode>,
);
