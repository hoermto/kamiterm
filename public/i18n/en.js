// English texts for German texts in the code (RSL, GSW, alerts), keyed by the German text (public/i18n/core.js).
// One part per area, merged here.
import rsl from "./en/rsl.js";
import gsw from "./en/gsw.js";
import alerts from "./en/alerts.js";
import settings from "./en/settings.js";

export default Object.freeze({ ...settings, ...alerts, ...gsw, ...rsl });
