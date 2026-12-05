// Language on the server: each request runs with the language the browser sends (header x-lang, see
// server.js); work without a request (alerts, jobs) uses the language saved in SETTINGS (state.json amberPrefs.lang).
import { AsyncLocalStorage } from "node:async_hooks";
import { translate, normLang, numLocale, dateLocale as dLoc, fmtDay } from "../public/i18n/core.js";
import * as store from "./store.js";

const als = new AsyncLocalStorage();
const saved = () => normLang(store.read("state", {})?.amberPrefs?.lang);
/** Runs fn with the given language (none given: the saved setting) for everything it awaits. */
export const withLang = (l, fn) => als.run({ lang: l ? normLang(l) : saved() }, fn);
/** Language now: the request's, else the saved setting. */
export function lang() {
  const s = als.getStore();
  return s ? s.lang : saved();
}
export const locale = () => numLocale(lang());
export const dateLocale = () => dLoc(lang());
export const day = (d) => fmtDay(lang(), d);
export const t = (text, params) => translate(lang(), text, params);
