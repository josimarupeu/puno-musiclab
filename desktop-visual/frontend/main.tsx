// Puno MusicLab · Autor: JYHH · 2026
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
// Tipografías locales (antes Google Fonts): funcionan sin Internet
import '@fontsource/instrument-sans/400.css';
import '@fontsource/instrument-sans/500.css';
import '@fontsource/instrument-sans/600.css';
import '@fontsource/instrument-sans/700.css';
import '@fontsource/mulish/600.css';
import '@fontsource/mulish/700.css';
import '@fontsource/mulish/800.css';
import '@fontsource/source-code-pro/500.css';
import '@fontsource/source-code-pro/600.css';
import './index.css';
import { initPersistence } from './core/database/persistence';
import { AuthGate } from './components/auth/AuthGate';
import { DevModeBanner } from './components/auth/AuthScreens';

const root = createRoot(document.getElementById('root')!);

if (window.punoDesktop?.auth) {
  // Electron (etapa 3): primero la sesión; los datos (SQLite, ya filtrados para la cuenta) se cargan
  // solo con una sesión activa, dentro de AuthGate.
  root.render(
    <AuthGate>
      <App />
    </AuthGate>
  );
} else {
  // Navegador: SOLO desarrollo (sin seguridad), con localStorage como antes y una franja que lo indica.
  initPersistence().then(
    () => {
      root.render(
        <>
          <App />
          <DevModeBanner />
        </>
      );
    },
    (err: unknown) => {
      console.error(err);
    }
  );
}
