// The colours of the light theme. The page keeps one palette in this browser and applies it as CSS variables, so the
// header gradient, the primary buttons, the focus ring and the marks all follow the same choice.
export const THEME_KEY = 'eloSearchTheme';
export const MODE_KEY = 'eloSearchMode';
export const DEFAULT_MODE = 'auto';
export const MODES = [
  { id: 'auto', label: 'Automatic (system)' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];
export const DEFAULT_THEME = 'elo';

export const THEMES = [
  { id: 'elo', label: 'ELO orange', colors: ['#ee7203', '#f79a2b', '#e2475f'] },
  { id: 'ocean', label: 'Ocean blue', colors: ['#1f6feb', '#3f8efc', '#0aa2c0'] },
  { id: 'forest', label: 'Forest green', colors: ['#1f9d6b', '#37b57f', '#0f766e'] },
  { id: 'violet', label: 'Royal violet', colors: ['#7c3aed', '#9b5cf6', '#db2777'] },
  { id: 'graphite', label: 'Graphite', colors: ['#334155', '#475569', '#0f172a'] },
  { id: 'sunset', label: 'Sunset coral', colors: ['#e2475f', '#f4713f', '#ee7203'] },
];

export function themeOrDefault(id) {
  return THEMES.find((theme) => theme.id === id) ?? THEMES.find((theme) => theme.id === DEFAULT_THEME);
}

function storageOf(storage) {
  if (storage) return storage;
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadTheme(storage) {
  const store = storageOf(storage);
  try {
    return themeOrDefault(store?.getItem(THEME_KEY)).id;
  } catch {
    return DEFAULT_THEME;
  }
}

export function saveTheme(id, storage) {
  const store = storageOf(storage);
  if (store) store.setItem(THEME_KEY, themeOrDefault(id).id);
}

// The three colours land on the same variables the stylesheet reads.
export function applyTheme(id, root = globalThis.document?.documentElement) {
  if (!root) return themeOrDefault(id);
  const theme = themeOrDefault(id);
  root.style.setProperty('--brand', theme.colors[0]);
  root.style.setProperty('--brand-2', theme.colors[1]);
  root.style.setProperty('--brand-3', theme.colors[2]);
  return theme;
}

export function rememberAndApply(id, storage) {
  saveTheme(id, storage);
  return applyTheme(id);
}

export const modeOrDefault = (id) => (MODES.some((mode) => mode.id === id) ? id : DEFAULT_MODE);

export function loadMode(storage) {
  const store = storageOf(storage);
  try {
    return modeOrDefault(store?.getItem(MODE_KEY));
  } catch {
    return DEFAULT_MODE;
  }
}

export function saveMode(id, storage) {
  const store = storageOf(storage);
  if (store) store.setItem(MODE_KEY, modeOrDefault(id));
}

// 'auto' removes the attribute and lets the media query decide; the other two pin it.
export function applyMode(id, root = globalThis.document?.documentElement) {
  const mode = modeOrDefault(id);
  if (root) {
    if (mode === 'auto') root.removeAttribute('data-mode');
    else root.setAttribute('data-mode', mode);
  }
  return mode;
}

export function rememberModeAndApply(id, storage) {
  saveMode(id, storage);
  return applyMode(id);
}
