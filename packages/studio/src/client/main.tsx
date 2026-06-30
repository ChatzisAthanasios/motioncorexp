// Studio client entry. Importing the virtual module first runs the user's
// registerComposition() side effects; then we mount the Studio UI, which reads the
// registry. Order matters: the registry must be populated before <App> lists it.
import 'virtual:motioncore-user-entry';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './studio.css';

const el = document.getElementById('root');
if (!el) throw new Error('Studio: #root not found');
createRoot(el).render(<App />);
