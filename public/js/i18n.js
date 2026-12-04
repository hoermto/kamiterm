// Language of the terminal in the browser (SETTINGS › UI › Language, prefs `lang`). prefs.js sets it; every
// screen calls t("English text") and gets the text in the chosen language. No imports from prefs/api (no cycles).
import { translate, normLang, numLocale, DEFAULT_LANG } from "../i18n/core.js";

let current = DEFAULT_LANG;
export const lang = () => current;
export const locale = () => numLocale(current);
export function setLang(l) {
  current = normLang(l);
  if (typeof document !== "undefined") document.documentElement.lang = current;
}
export const t = (text, params) => translate(current, text, params);
