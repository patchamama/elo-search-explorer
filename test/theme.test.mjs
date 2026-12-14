import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MODE, DEFAULT_THEME, MODES, MODE_KEY, THEMES, THEME_KEY, applyMode, applyTheme, loadMode, loadTheme, rememberAndApply,
  rememberModeAndApply, saveMode, saveTheme, themeOrDefault,
} from '../src/theme.js';

const fakeStorage = () => {
  const map = new Map();
  return { getItem: (key) => (map.has(key) ? map.get(key) : null), setItem: (key, value) => map.set(key, String(value)) };
};

const fakeRoot = () => {
  const vars = new Map();
  return { style: { setProperty: (name, value) => vars.set(name, value) }, vars };
};

test('there are several light palettes and every one carries three colours', () => {
  assert.ok(THEMES.length >= 4, 'the settings offer several options');
  for (const theme of THEMES) {
    assert.match(theme.id, /^[a-z]+$/);
    assert.ok(theme.label.length > 2);
    assert.equal(theme.colors.length, 3);
    for (const colour of theme.colors) assert.match(colour, /^#[0-9a-f]{6}$/i);
  }
  assert.equal(themeOrDefault('nonsense').id, DEFAULT_THEME, 'an unknown palette falls back to the default one');
  assert.equal(THEME_KEY, 'eloSearchTheme');
});

test('the palette is kept in this browser and survives a reload', () => {
  const storage = fakeStorage();
  assert.equal(loadTheme(storage), DEFAULT_THEME);
  saveTheme('ocean', storage);
  assert.equal(loadTheme(storage), 'ocean');
  // Something stored that is no longer one of the palettes must not break the page.
  storage.setItem(THEME_KEY, 'gone');
  assert.equal(loadTheme(storage), DEFAULT_THEME);
});

test('applying a palette writes the three variables the stylesheet reads', () => {
  const root = fakeRoot();
  const theme = applyTheme('forest', root);
  assert.equal(theme.id, 'forest');
  assert.deepEqual([...root.vars.keys()], ['--brand', '--brand-2', '--brand-3']);
  assert.deepEqual([...root.vars.values()], ['#1f9d6b', '#37b57f', '#0f766e']);
  // Chosen from the settings: stored and applied in one step.
  const storage = fakeStorage();
  rememberAndApply('violet', storage);
  assert.equal(loadTheme(storage), 'violet');
  assert.equal(applyTheme(undefined, root).id, DEFAULT_THEME, 'no root and no choice is not an error');
});

test('the page can be pinned to light or dark, or follow the system', () => {
  assert.deepEqual(MODES.map((mode) => mode.id), ['auto', 'light', 'dark']);
  const root = {
    attributes: new Map(),
    setAttribute(name, value) { this.attributes.set(name, value); },
    removeAttribute(name) { this.attributes.delete(name); },
  };
  assert.equal(applyMode('dark', root), 'dark');
  assert.equal(root.attributes.get('data-mode'), 'dark');
  assert.equal(applyMode('light', root), 'light');
  assert.equal(root.attributes.get('data-mode'), 'light');
  // Automatic removes the attribute: the media query decides again.
  assert.equal(applyMode('auto', root), 'auto');
  assert.equal(root.attributes.has('data-mode'), false);
  assert.equal(applyMode('nonsense', root), DEFAULT_MODE, 'an unknown mode falls back to automatic');
});

test('the mode is kept in this browser, next to the palette', () => {
  const storage = fakeStorage();
  assert.equal(loadMode(storage), DEFAULT_MODE);
  saveMode('dark', storage);
  assert.equal(loadMode(storage), 'dark');
  rememberModeAndApply('light', storage);
  assert.equal(loadMode(storage), 'light');
  assert.equal(MODE_KEY, 'eloSearchMode');
  // The palette is a different choice and must not be touched by the mode.
  saveTheme('ocean', storage);
  saveMode('dark', storage);
  assert.equal(loadTheme(storage), 'ocean');
  assert.equal(loadMode(storage), 'dark');
});
