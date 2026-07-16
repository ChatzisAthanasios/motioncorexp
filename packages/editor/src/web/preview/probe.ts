import {
  parseSrcAttr,
  srcAttr,
  targetKey,
  type ElementTarget,
  type OverrideEntry,
  type OverridePatch,
} from '../shared/overrides';
import type { SelectedElementInfo, ToPreview } from '../shared/messages';
import { postToShell } from './bridge';

/**
 * The canvas probe (SPEC-EDITOR §D2–§D8), living INSIDE the preview iframe — the only
 * document where the composition's elements exist. Hand-rolled selection + handles
 * (the spec's own fallback; react-moveable can't reach across the iframe boundary).
 *
 * Live overrides use CSS individual transform properties (`translate`, `rotate`) so
 * they COMPOSE with kernel/GSAP-owned `transform` instead of overwriting it (§D7).
 * Text resize adjusts fontSize — never scale (INV-4). Everything here is editor-
 * pipeline only; rendered output never sees it (INV-2).
 */

const TEXT_TAGS = new Set([
  'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'P', 'SPAN', 'A', 'LI', 'LABEL', 'STRONG', 'EM', 'BUTTON', 'DIV',
]);
const SNAP_PX = 6;

let overrides: OverrideEntry[] = [];
let selected: { el: HTMLElement; target: ElementTarget; isText: boolean } | null = null;

let box: HTMLDivElement | null = null;
let guideV: HTMLDivElement | null = null;
let guideH: HTMLDivElement | null = null;

/* ── helpers ───────────────────────────────────────────────────────────────── */

function isTextElement(el: HTMLElement): boolean {
  return TEXT_TAGS.has(el.tagName) && el.childElementCount === 0 && !!el.textContent?.trim();
}

function targetOf(el: HTMLElement): ElementTarget | null {
  const v = el.getAttribute('data-mc-src');
  if (!v) return null;
  const parsed = parseSrcAttr(v);
  if (!parsed) return null;
  const peers = document.querySelectorAll(`[data-mc-src="${CSS.escape(v)}"]`);
  let nth = 0;
  for (let i = 0; i < peers.length; i++) {
    if (peers[i] === el) {
      nth = i;
      break;
    }
  }
  return { ...parsed, nth, tag: el.tagName.toLowerCase() };
}

function findByTarget(t: ElementTarget): HTMLElement | null {
  const peers = document.querySelectorAll(
    `[data-mc-src="${CSS.escape(srcAttr(t))}"]`,
  );
  const el = peers[t.nth];
  return el instanceof HTMLElement ? el : null;
}

function patchFor(t: ElementTarget): OverridePatch {
  const key = targetKey(t);
  return overrides.find((o) => targetKey(o.target) === key)?.patch ?? {};
}

/* ── override application (live layer) ─────────────────────────────────────── */

function applyPatch(el: HTMLElement, p: OverridePatch): void {
  const tr = p.translate ? `${p.translate[0]}px ${p.translate[1]}px` : '';
  if (el.style.translate !== tr) el.style.translate = tr;
  const rot = p.rotate != null ? `${p.rotate}deg` : '';
  if (el.style.rotate !== rot) el.style.rotate = rot;
  const w = p.width != null ? `${p.width}px` : '';
  if (el.style.width !== w) el.style.width = w;
  const h = p.height != null ? `${p.height}px` : '';
  if (el.style.height !== h) el.style.height = h;
  const fs = p.fontSize != null ? `${p.fontSize}px` : '';
  if (el.style.fontSize !== fs) el.style.fontSize = fs;
  const op = p.opacity != null ? String(p.opacity) : '';
  if (el.style.opacity !== op) el.style.opacity = op;
  if (p.text != null && el.textContent !== p.text && !el.isContentEditable) {
    el.textContent = p.text;
  }
}

function applyAllOverrides(): void {
  for (const o of overrides) {
    const el = findByTarget(o.target);
    if (el) applyPatch(el, o.patch);
  }
}

/* ── overlay (selection box + handles + guides) ────────────────────────────── */

const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;
type Handle = (typeof HANDLES)[number];

function ensureOverlay(): HTMLDivElement {
  if (box) return box;
  box = document.createElement('div');
  box.id = 'mc-probe-box';
  Object.assign(box.style, {
    position: 'fixed',
    zIndex: '2147483000',
    border: '1.5px solid #6f4cff',
    boxSizing: 'border-box',
    cursor: 'move',
    background: 'transparent',
  } satisfies Partial<CSSStyleDeclaration>);
  box.addEventListener('pointerdown', onBoxPointerDown);
  box.addEventListener('dblclick', onBoxDoubleClick);

  for (const h of HANDLES) {
    const d = document.createElement('div');
    d.dataset.handle = h;
    const pos: Record<string, string> = {};
    if (h.includes('n')) pos.top = '-5px';
    if (h.includes('s')) pos.bottom = '-5px';
    if (h.includes('w')) pos.left = '-5px';
    if (h.includes('e')) pos.right = '-5px';
    if (h === 'n' || h === 's') {
      pos.left = '50%';
      pos.marginLeft = '-4px';
    }
    if (h === 'e' || h === 'w') {
      pos.top = '50%';
      pos.marginTop = '-4px';
    }
    Object.assign(d.style, {
      position: 'absolute',
      width: '9px',
      height: '9px',
      background: '#e6e8f2',
      border: '1.5px solid #6f4cff',
      borderRadius: '2px',
      cursor: `${h}-resize`,
      ...pos,
    });
    d.addEventListener('pointerdown', (e) => onHandlePointerDown(e, h));
    box.appendChild(d);
  }

  guideV = document.createElement('div');
  guideH = document.createElement('div');
  for (const [g, style] of [
    [guideV, { left: '50%', top: '0', width: '1px', height: '100%' }],
    [guideH, { top: '50%', left: '0', height: '1px', width: '100%' }],
  ] as const) {
    Object.assign(g.style, {
      position: 'fixed',
      background: '#ff2d92',
      zIndex: '2147482999',
      display: 'none',
      pointerEvents: 'none',
      ...style,
    });
    document.body.appendChild(g);
  }

  document.body.appendChild(box);
  return box;
}

function positionOverlay(): void {
  if (!selected || !box) return;
  const r = selected.el.getBoundingClientRect();
  Object.assign(box.style, {
    left: `${r.left}px`,
    top: `${r.top}px`,
    width: `${r.width}px`,
    height: `${r.height}px`,
    display: 'block',
  });
}

function hideOverlay(): void {
  if (box) box.style.display = 'none';
  if (guideV) guideV.style.display = 'none';
  if (guideH) guideH.style.display = 'none';
}

/* ── selection ─────────────────────────────────────────────────────────────── */

function reportSelection(): void {
  if (!selected) {
    postToShell({ type: 'mc:selected', info: null });
    return;
  }
  const info: SelectedElementInfo = {
    target: selected.target,
    tag: selected.target.tag ?? selected.el.tagName.toLowerCase(),
    isText: selected.isText,
    text: selected.isText ? (selected.el.textContent ?? '') : null,
    patch: patchFor(selected.target),
  };
  postToShell({ type: 'mc:selected', info });
}

function select(el: HTMLElement): void {
  const target = targetOf(el);
  if (!target) return;
  selected = { el, target, isText: isTextElement(el) };
  ensureOverlay();
  positionOverlay();
  reportSelection();
}

function deselect(): void {
  if (selected?.el.isContentEditable) commitTextEdit();
  selected = null;
  hideOverlay();
  reportSelection();
}

function onDocumentClick(e: MouseEvent): void {
  const t = e.target;
  if (!(t instanceof Element)) return;
  if (box && (t === box || box.contains(t))) return;
  let el: Element | null = t;
  while (el && el !== document.body) {
    if (el instanceof HTMLElement && el.hasAttribute('data-mc-src')) {
      select(el);
      return;
    }
    el = el.parentElement;
  }
  deselect();
}

/* ── drag to move (with center snapping, §D8) ──────────────────────────────── */

function onBoxPointerDown(e: PointerEvent): void {
  if (!selected || (e.target as HTMLElement).dataset.handle) return;
  if (selected.el.isContentEditable) return;
  // Guard: full-frame containers (scene wrappers, backgrounds) are one stray drag
  // away from displacing an entire scene. Keep them selectable and inspector/handle
  // editable, but never body-draggable.
  const r0 = selected.el.getBoundingClientRect();
  if (r0.width >= window.innerWidth * 0.9 && r0.height >= window.innerHeight * 0.9) {
    return;
  }
  e.preventDefault();
  e.stopPropagation();
  const sel = selected;
  const base = patchFor(sel.target).translate ?? [0, 0];
  const startX = e.clientX;
  const startY = e.clientY;
  const startRect = sel.el.getBoundingClientRect();
  let last: [number, number] = [base[0], base[1]];

  const move = (ev: PointerEvent): void => {
    let dx = ev.clientX - startX;
    let dy = ev.clientY - startY;

    // Snap the element center to the composition center (window == composition here).
    const cx = startRect.left + startRect.width / 2 + dx;
    const cy = startRect.top + startRect.height / 2 + dy;
    const compCx = window.innerWidth / 2;
    const compCy = window.innerHeight / 2;
    const snapV = Math.abs(cx - compCx) < SNAP_PX && !ev.altKey;
    const snapH = Math.abs(cy - compCy) < SNAP_PX && !ev.altKey;
    if (snapV) dx += compCx - cx;
    if (snapH) dy += compCy - cy;
    if (guideV) guideV.style.display = snapV ? 'block' : 'none';
    if (guideH) guideH.style.display = snapH ? 'block' : 'none';

    last = [Math.round(base[0] + dx), Math.round(base[1] + dy)];
    applyPatch(sel.el, { ...patchFor(sel.target), translate: last });
    positionOverlay();
  };
  const up = (): void => {
    window.removeEventListener('pointermove', move);
    if (guideV) guideV.style.display = 'none';
    if (guideH) guideH.style.display = 'none';
    if (last[0] !== base[0] || last[1] !== base[1]) {
      postToShell({ type: 'mc:override-commit', target: sel.target, patch: { translate: last } });
    }
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up, { once: true });
}

/* ── resize (text → fontSize, boxes → width/height; never scale, INV-4) ────── */

function onHandlePointerDown(e: PointerEvent, handle: Handle): void {
  if (!selected) return;
  e.preventDefault();
  e.stopPropagation();
  const sel = selected;
  const startX = e.clientX;
  const startY = e.clientY;
  const rect = sel.el.getBoundingClientRect();
  const startFont = parseFloat(getComputedStyle(sel.el).fontSize) || 16;
  let commit: OverridePatch | null = null;

  const move = (ev: PointerEvent): void => {
    const dx = (ev.clientX - startX) * (handle.includes('w') ? -1 : handle.includes('e') ? 1 : 0);
    const dy = (ev.clientY - startY) * (handle.includes('n') ? -1 : handle.includes('s') ? 1 : 0);

    if (sel.isText) {
      // Corner/edge drags scale the FONT — never transform: scale on text (INV-4).
      const factor = Math.max(0.1, (rect.width + dx) / rect.width);
      const fontSize = Math.max(6, Math.round(startFont * factor));
      commit = { fontSize };
      applyPatch(sel.el, { ...patchFor(sel.target), fontSize });
    } else {
      const width = Math.max(8, Math.round(rect.width + dx));
      const height = Math.max(8, Math.round(rect.height + dy));
      commit = {};
      if (handle.includes('e') || handle.includes('w')) commit.width = width;
      if (handle.includes('n') || handle.includes('s')) commit.height = height;
      applyPatch(sel.el, { ...patchFor(sel.target), ...commit });
    }
    positionOverlay();
  };
  const up = (): void => {
    window.removeEventListener('pointermove', move);
    if (commit && Object.keys(commit).length > 0) {
      postToShell({ type: 'mc:override-commit', target: sel.target, patch: commit });
    }
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up, { once: true });
}

/* ── inline text edit (dblclick, §D4) ──────────────────────────────────────── */

function onBoxDoubleClick(e: MouseEvent): void {
  if (!selected?.isText) return;
  e.preventDefault();
  const el = selected.el;
  if (box) box.style.pointerEvents = 'none'; // let the caret through
  el.contentEditable = 'true';
  el.focus();
  const range = document.createRange();
  range.selectNodeContents(el);
  const s = window.getSelection();
  s?.removeAllRanges();
  s?.addRange(range);
}

function commitTextEdit(): void {
  if (!selected) return;
  const el = selected.el;
  if (!el.isContentEditable) return;
  el.contentEditable = 'false';
  if (box) box.style.pointerEvents = 'auto';
  const text = el.textContent ?? '';
  postToShell({ type: 'mc:override-commit', target: selected.target, patch: { text } });
  reportSelection();
}

/* ── keyboard: nudge locally, forward transport keys to the shell ──────────── */

const FORWARD_KEYS = new Set([' ', 'Home', 'End', 'i', 'o', 'j', 'J', 'k', 'K', 'l', 'L']);

function onKeyDown(e: KeyboardEvent): void {
  if (selected?.el.isContentEditable) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      commitTextEdit();
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      commitTextEdit();
    }
    return;
  }
  if (e.key === 'Escape') {
    deselect();
    return;
  }
  if (selected && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    e.preventDefault();
    const n = e.shiftKey ? 10 : 1;
    nudge(
      e.key === 'ArrowLeft' ? -n : e.key === 'ArrowRight' ? n : 0,
      e.key === 'ArrowUp' ? -n : e.key === 'ArrowDown' ? n : 0,
    );
    return;
  }
  if (FORWARD_KEYS.has(e.key) || e.key === 'ArrowLeft' || e.key === 'ArrowRight' || ((e.ctrlKey || e.metaKey) && ['z', 'Z', 'y', 'd'].includes(e.key))) {
    if (e.key === ' ') e.preventDefault();
    postToShell({
      type: 'mc:key',
      key: e.key,
      shiftKey: e.shiftKey,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      altKey: e.altKey,
    });
  }
}

function nudge(dx: number, dy: number): void {
  if (!selected) return;
  const base = patchFor(selected.target).translate ?? [0, 0];
  const next: [number, number] = [base[0] + dx, base[1] + dy];
  applyPatch(selected.el, { ...patchFor(selected.target), translate: next });
  positionOverlay();
  postToShell({ type: 'mc:override-commit', target: selected.target, patch: { translate: next } });
}

/* ── init ──────────────────────────────────────────────────────────────────── */

export function initProbe(): void {
  document.addEventListener('click', onDocumentClick, true);
  window.addEventListener('keydown', onKeyDown, true);

  window.addEventListener('message', (e: MessageEvent<ToPreview>) => {
    if (e.origin !== window.location.origin) return;
    const msg = e.data;
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'mc:overrides') {
      overrides = msg.overrides;
      applyAllOverrides();
      if (selected) {
        positionOverlay();
        reportSelection();
      }
    } else if (msg.type === 'mc:nudge') {
      nudge(msg.dx, msg.dy);
    } else if (msg.type === 'mc:clear-selection') {
      deselect();
    }
  });

  // Re-apply after React re-mounts (frame windows, scene switches) and track the
  // selection box against animated elements. childList-only observation cannot loop
  // on our own style writes.
  const mo = new MutationObserver(() => {
    requestAnimationFrame(() => {
      applyAllOverrides();
      if (selected && !document.contains(selected.el)) {
        const again = findByTarget(selected.target);
        if (again) {
          selected.el = again;
        } else {
          deselect();
          return;
        }
      }
      positionOverlay();
    });
  });
  mo.observe(document.body, { childList: true, subtree: true });

  // Cheap rAF loop keeps the box glued to animated elements while one is selected.
  const track = (): void => {
    if (selected && document.contains(selected.el)) positionOverlay();
    requestAnimationFrame(track);
  };
  requestAnimationFrame(track);
}
