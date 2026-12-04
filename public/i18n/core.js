// Language support, shared by the browser and the server (pure, no DOM, no Node APIs).
// The English text in the code is the key; de.js maps it to German. A text without a German entry stays English.
// Placeholders: t("Last {n} trades", { n: 5 }). See EXTENSIONS.md › Sprache.
import DE from "./de.js";

export const LANGS = Object.freeze({ de: "Deutsch", en: "English" });
export const DEFAULT_LANG = "de";
export const normLang = (l) => (Object.hasOwn(LANGS, l) ? l : DEFAULT_LANG);
/** Locale for numbers: de 1.234,56 · en 1,234.56. */
export const numLocale = (lang) => (lang === "en" ? "en-US" : "de-DE");

const DICTS = { de: DE };

export function translate(lang, text, params) {
  const d = DICTS[lang];
  let s = d && typeof text === "string" && Object.hasOwn(d, text) ? d[text] : text;
  if (params && typeof s === "string") s = s.replace(/\{(\w+)\}/g, (m, k) => (params[k] ?? m));
  return s;
}

/** All dictionary entries (tests: completeness). */
export const dictionary = (lang) => DICTS[lang] || {};
