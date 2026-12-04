// German texts, keyed by the English text in the code (public/i18n/core.js). One part per area, merged here.
import shell from "./de/shell.js";
import funcs from "./de/funcs.js";
import screens from "./de/screens.js";
import kamikaze from "./de/kamikaze.js";
import alerts from "./de/alerts.js";
import settings from "./de/settings.js";

export default Object.freeze({ ...settings, ...alerts, ...kamikaze, ...screens, ...funcs, ...shell });
