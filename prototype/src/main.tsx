import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../branding/colors.css';
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/pages.css';
import { App } from './App';
import { DemoProvider } from './app/DemoContext';
import { startPwa } from './app/pwa';
import { ThemeProvider } from './app/theme';

startPwa();

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Element #root fehlt in index.html');

createRoot(rootElement).render(
  <StrictMode>
    <ThemeProvider>
      <DemoProvider>
        <App />
      </DemoProvider>
    </ThemeProvider>
  </StrictMode>,
);
