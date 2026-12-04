// German texts, keyed by the English text in the code (public/i18n/core.js). One part per area, merged here.
import shell from "./de/shell.js";
import funcs from "./de/funcs.js";
import screens from "./de/screens.js";
import kamikaze from "./de/kamikaze.js";

export default Object.freeze({ ...kamikaze, ...screens, ...funcs, ...shell });
