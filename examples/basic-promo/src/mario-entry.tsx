// Isolated render entry for the `mario` educational explainer.
//
// This exists so `motioncore render mario --entry src/mario-entry.tsx`
// bundles ONLY this composition — it never imports (or disturbs) src/index.tsx,
// which another session may be bundling/rendering at the same time.
import './mario';
