// Preview iframe entry. Importing the virtual module first runs the user's
// registerComposition() side effects; the bridge must be listening before the shell
// can address us; then mount. The shell page is a separate Vite page — this iframe
// reloading (on user-source edits) never disturbs shell state (SPEC-EDITOR §G2).
import 'virtual:motioncore-user-entry';
import { createRoot } from 'react-dom/client';
import { initPreviewBridge } from './bridge';
import { initProbe } from './probe';
import { PreviewRoot } from './PreviewRoot';

initPreviewBridge();
initProbe();

// User-source edits: the server suppresses default HMR and emits this custom event;
// only the preview page reloads (registry indirection defeats Fast Refresh).
if (import.meta.hot) {
  import.meta.hot.on('mc:user-source-changed', () => {
    window.location.reload();
  });
}

const el = document.getElementById('root');
if (!el) throw new Error('Editor preview: #root not found');
createRoot(el).render(<PreviewRoot />);
