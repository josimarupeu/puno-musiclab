import {createRoot} from 'react-dom/client';
import App from './App.tsx';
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
  root.render(
    <AuthGate>
      <App />
    </AuthGate>
  );
} else {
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
