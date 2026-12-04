// HELP lists every function; DATA says where each one's numbers come from and how fresh they are.
import { esc } from "../api.js";
import { table, sect, html } from "../ui.js";
import { FUNCS } from "./index.js";
import { SHORTCUTS } from "../shortcuts.js";
import { t } from "../i18n.js";

const groups = () => {
  const g = {};
  for (const f of Object.values(FUNCS)) (g[f.group || "Other"] ||= []).push(f);
  return g;
};

const keysFn = (id) => ({
  id,
  name: "Keyboard shortcuts (overview)",
  group: "Help",
  source: "This app",
  render(ctx) {
    ctx.el.innerHTML = "";
    ctx.el.append(html(`<p class="para">${t("All keyboard shortcuts of the terminal. Open with {q} (when not in an input field), or the command {keys} or {tasten}. Back with Esc or ◂.", { q: '<b class="amber">?</b>', keys: '<b class="amber">KEYS</b>', tasten: '<b class="amber">TASTEN</b>' })}</p>`));
    let g = null, rows = [];
    const flush = () => { if (g) { ctx.el.append(sect(t(g))); ctx.el.append(table(rows, [{ key: "k", label: t("Key"), left: true, lbl: true }, { key: "d", label: t("What it does"), left: true }])); } };
    for (const [grp, k, d] of SHORTCUTS) { if (grp !== g) { flush(); g = grp; rows = []; } rows.push({ k: t(k), d: t(d) }); }
    flush();
  },
});

export default [
  keysFn("KEYS"),
  keysFn("TASTEN"),
  {
    id: "HELP",
    name: "Functions",
    group: "Help",
    source: "This app",
    async render(ctx) {
      // Served by the server from package.json (only version source); loaded here so the module also loads in tests.
      const { APP_VERSION } = await import("../version.js");
      if (!ctx.live()) return;
      ctx.el.innerHTML = "";
      ctx.el.append(
        html(
          `<p class="para dim">Amber Terminal v${APP_VERSION} · ${esc(t("Changes: CHANGELOG.md"))}</p><p class="para">${t("Type a security, then a function, then press Enter (that's GO). {examples}. A function on its own runs on the panel's last security, or market-wide (WEI, TOP, ECO). Esc goes back. Ctrl or Cmd plus 1 to 4 picks a panel. Type LAYOUT 1, 2 or 4 in the top bar to change the grid.", { examples: ["AAPL US EQUITY DES", "VOD LN DES", "SPX INDEX GP", "CL1 COMDTY GP", "EURUSD CURNCY GP", "BTC GP"].map((x) => `<b class="amber">${x}</b>`).join(", ") })} <b class="amber">${esc(t("Keyboard:"))}</b> ${t("F8 adds EQUITY, F9 CMDTY, F10 INDEX, F11 CRNCY and F2 GOVT, F1 opens this page, {q} (or KEYS / TASTEN) opens the shortcut overview, / jumps to the top command bar, and typing a name like apple lists matching securities (AAPL US EQUITY) to pick with the arrow keys and Tab.", { q: '<b class="amber">?</b>' })}</p>`,
        ),
      );
      for (const [g, list] of Object.entries(groups())) {
        ctx.el.append(sect(t(g)));
        ctx.el.append(
          table(
            list,
            [
              { key: "id", label: t("Code"), left: true, lbl: true },
              { key: "name", label: t("What it shows"), left: true, html: true, fmt: (v, r) => r.help ? `${esc(t(v))}<div class="dim" style="font-weight:400;margin-top:2px">${esc(t(r.help))}</div>` : esc(t(v)) },
              {
                key: (f) => (f.needs ? t("needs a security") : t("market-wide")),
                label: "",
                left: true,
                cls: () => "dim",
              },
            ],
            { onRow: (f) => ctx.go(f.id) },
          ),
        );
      }
      ctx.setSource(t("Click a row to open it"));
    },
  },
  {
    id: "DATA",
    name: "Where the data comes from",
    group: "Help",
    source: "This app",
    render(ctx) {
      ctx.el.innerHTML = "";
      ctx.el.append(
        html(
          `<p class="para">${esc(t("Every number here comes from a public source that needs no account and no API key. Crypto prices stream live from the exchanges. Stock, index and futures prices are public quotes that can run up to 15 minutes behind on some exchanges. It is not a paid exchange feed, so use your broker's prices to place orders."))}</p><p class="para dim">${t("Charts are drawn with {lib}, Copyright TradingView, Inc., used under the Apache License 2.0.", { lib: '<a href="https://www.tradingview.com/" target="_blank" rel="noopener">TradingView Lightweight Charts™</a>' })}</p>`,
        ),
      );
      ctx.el.append(
        table(
          Object.values(FUNCS).filter((f) => f.group !== "Help"),
          [
            { key: "id", label: t("Code"), left: true, lbl: true },
            { key: (f) => t(f.name), label: t("Function"), left: true },
            {
              key: (f) => t(f.source || ""),
              label: t("Source and freshness"),
              left: true,
              wrap: true,
            },
          ],
          { onRow: (f) => ctx.go(f.id) },
        ),
      );
      ctx.setSource(t("No keys, no accounts, no paid feeds"));
    },
  },
];
