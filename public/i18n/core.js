// Language support, shared by the browser and the server (pure, no DOM, no Node APIs).
// The English text in the code is the key; de.js maps it to German. A text without a German entry stays English.
// Placeholders: t("Last {n} trades", { n: 5 }). See EXTENSIONS.md › Sprache.
import DE from "./de.js";

export const LANGS = Object.freeze({ de: "Deutsch", en: "English" });
export const DEFAULT_LANG = "de";
export const normLang = (l) => (Object.hasOwn(LANGS, l) ? l : DEFAULT_LANG);
/** Locale for numbers: de 1.234,56 · en 1,234.56. */
export const numLocale = (lang) => (lang === "en" ? "en-US" : "de-DE");
/** Locale for written dates and times (month names, weekdays): de „24. Nov.“ · en „24 Nov“. */
export const dateLocale = (lang) => (lang === "en" ? "en-GB" : "de-DE");
/** A calendar day as text: de 24.11.2026 · en 2026-11-24 (ISO). Takes "YYYY-MM-DD…" or a Date. */
export function fmtDay(lang, d) {
  const iso = d instanceof Date ? (Number.isNaN(+d) ? "" : d.toISOString().slice(0, 10)) : String(d ?? "").slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return "—";
  return lang === "en" ? iso : `${m[3]}.${m[2]}.${m[1]}`;
}

const DICTS = { de: DE };

export function translate(lang, text, params) {
  const d = DICTS[lang];
  let s = d && typeof text === "string" && Object.hasOwn(d, text) ? d[text] : text;
  if (params && typeof s === "string") s = s.replace(/\{(\w+)\}/g, (m, k) => (params[k] ?? m));
  return s;
}

/** All dictionary entries (tests: completeness). */
export const dictionary = (lang) => DICTS[lang] || {};
