import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { translate, normLang, numLocale, dictionary, LANGS } from '../public/i18n/core.js';
import { withLang, t as tServer, lang as serverLang } from '../lib/i18n.js';
import { normalizePrefs } from '../public/js/prefs-core.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  return e.isDirectory() ? (['node_modules', 'vendor', 'i18n', 'data'].includes(e.name) ? [] : walk(p)) : /\.(m?js)$/.test(e.name) ? [p] : [];
});
const SOURCES = [...walk(path.join(ROOT, 'public')), ...walk(path.join(ROOT, 'lib')), path.join(ROOT, 'server.js')];
// t("…") / t('…') / t(`…` without ${}) – the English key as written in the code
const CALL = /(?<![\w.$])t\(\s*(?:"((?:[^"\]|\.)*)"|'((?:[^'\]|\.)*)'|`((?:[^`\$]|\.)*)`)/g;
const unq = (s) => JSON.parse(`"${s.replace(/\'/g, "'").replace(/\`/g, '`').replace(/"/g, '\\"').replace(/\\\\"/g, '\\"')}"`);
function keysInCode() {
  const out = new Map();
  for (const f of SOURCES) {
    const src = fs.readFileSync(f, 'utf8');
    for (const m of src.matchAll(CALL)) {
      const raw = m[1] ?? m[2] ?? m[3];
      let k; try { k = unq(raw); } catch { k = raw; }
      if (!out.has(k)) out.set(k, path.relative(ROOT, f));
    }
  }
  return out;
}
const holes = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

test('i18n core: translate, placeholders, fallback, language codes', () => {
  assert.deepEqual(Object.keys(LANGS), ['de', 'en']);
  assert.equal(translate('de', 'Language'), 'Sprache');
  assert.equal(translate('en', 'Language'), 'Language');
  assert.equal(translate('de', 'No such text {x}', { x: 1 }), 'No such text 1');
  assert.equal(normLang('fr'), 'de');
  assert.equal(numLocale('en'), 'en-US');
  assert.equal(numLocale('de'), 'de-DE');
  assert.equal(normalizePrefs({}).lang, 'de');
  assert.equal(normalizePrefs({ lang: 'en' }).lang, 'en');
  assert.equal(normalizePrefs({ lang: 'xx' }).lang, 'de');
});

test('i18n server: language per request, else the saved setting', async () => {
  await withLang('en', async () => { await null; assert.equal(serverLang(), 'en'); assert.equal(tServer('Language'), 'Language'); });
  await withLang('de', async () => { await null; assert.equal(tServer('Language'), 'Sprache'); });
});

test('i18n completeness: every t("…") in the code has its other language with the same placeholders', () => {
  // English text in the code → German in de/*.js; German text in the code → English in en/*.js
  const de = dictionary('de'), en = dictionary('en');
  const used = keysInCode();
  const missing = [...used].filter(([k]) => !Object.hasOwn(de, k) && !Object.hasOwn(en, k)).map(([k, f]) => `${f}: ${k}`);
  assert.deepEqual(missing, [], `missing in public/i18n/de/*.js or en/*.js:\n${missing.join('\n')}`);
  const bad = [...Object.entries(de), ...Object.entries(en)].filter(([k, v]) => holes(k) !== holes(v)).map(([k]) => k);
  assert.deepEqual(bad, [], 'placeholders differ');
  const both = Object.keys(en).filter((k) => Object.hasOwn(de, k));
  assert.deepEqual(both, [], 'a text is either English (de.js) or German (en.js), not both');
});

test('i18n: every function name, help line, source, group and shortcut has a German entry', async () => {
  const de = dictionary('de');
  const { FUNCS } = await import('../public/js/fn/index.js');
  const { SHORTCUTS } = await import('../public/js/shortcuts.js');
  const texts = new Set();
  for (const f of Object.values(FUNCS)) for (const k of ['name', 'help', 'source', 'group']) if (f[k]) texts.add(f[k]);
  for (const [g, k, d] of SHORTCUTS) { texts.add(g); texts.add(d); if (/[a-z]{3}/.test(k)) texts.add(k); }
  // codes and key names stay as they are (RSL26, GSW, ALERTS, Enter, Esc, Tab)
  const same = (s) => /^[A-Z0-9]+$/.test(s) || ['Enter', 'Esc', 'Tab'].includes(s);
  const missing = [...texts].filter((s) => !same(s) && !Object.hasOwn(de, s));
  assert.deepEqual(missing, [], `missing in public/i18n/de/*.js:\n${missing.join('\n')}`);
});
