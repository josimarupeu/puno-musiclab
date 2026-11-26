import {createRoot} from 'react-dom/client';
import JyhhApp from './JyhhApp.tsx';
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
import { jyhhInitPersistence } from './core/database/JyhhPersistence';
import { JyhhAuthGate } from './components/auth/JyhhAuthGate';
import { JyhhDevModeBanner } from './components/auth/JyhhAuthScreens';

const jyhhRoot = createRoot(document.getElementById('root')!);

if (window.punoDesktop?.auth) {
  jyhhRoot.render(
    <JyhhAuthGate>
      <JyhhApp />
    </JyhhAuthGate>
  );
} else {
  jyhhInitPersistence().then(
    () => {
      jyhhRoot.render(
        <>
          <JyhhApp />
          <JyhhDevModeBanner />
        </>
      );
    },
    (jyhhErr: unknown) => {
      console.error(jyhhErr);
    }
  );
}
