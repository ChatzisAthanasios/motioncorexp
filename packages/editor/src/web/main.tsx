// Editor shell entry (SPEC-EDITOR §4.1). The bridge listener must be armed before the
// preview iframe mounts (its mc:ready may arrive immediately), so init happens at
// module scope, before the first render.
import { createRoot } from 'react-dom/client';
import { initShellBridge } from './state/shellBridge';
import { initWs } from './state/wsClient';
import { initManifests } from './state/manifest';
import { initAgent } from './state/agent';
import { initJobs } from './state/jobs';
import { App } from './App';
import './editor.css';

initShellBridge();
initManifests();
initAgent();
initJobs();
initWs();

const el = document.getElementById('root');
if (!el) throw new Error('Editor: #root not found');
createRoot(el).render(<App />);
