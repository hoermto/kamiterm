// Language of the terminal in the browser (SETTINGS › UI › Language, prefs `lang`). prefs.js sets it; every
// screen calls t("English text") and gets the text in the chosen language. No imports from prefs/api (no cycles).
import { translate, normLang, numLocale, dateLocale as dLoc, fmtDay, DEFAULT_LANG } from "../i18n/core.js";

let current = DEFAULT_LANG;
export const lang = () => current;
/** Locale for numbers (de-DE | en-US). */
export const locale = () => numLocale(current);
/** Locale for written dates and times (de-DE | en-GB). */
export const dateLocale = () => dLoc(current);
/** Calendar day: de 24.11.2026 · en 2026-11-24. */
export const day = (d) => fmtDay(current, d);
export function setLang(l) {
  current = normLang(l);
  if (typeof document !== "undefined") document.documentElement.lang = current;
}
export const t = (text, params) => translate(current, text, params);
