import {api,esc,px,big,num} from '../api.js';
import {holdingsGpCommand,closedGpCommand} from '../gp-overlay.js';
import {table,kv,sect,tabs,html,equityChart,downloadText} from '../ui.js';
import {topXVal,buySlotCandidates} from './rsl-slots.js';
import {pnlRow,pnlTotals,rslAccount,planBuys,UNI_CUR} from './rsl-pnl.js';
import {getPrefs,savePrefs} from '../prefs.js';
import {highlightRows} from '../highlight.js';
import { dateLocale, locale, t, lang } from '../i18n.js';
const fmt=(v,d=2)=>Number.isFinite(v)?num(v,d):'—';
const fmt0=v=>Number.isFinite(v)?String(Math.round(v)):'—';
const pctSign=()=>lang()==='de'?' %':'%';
const pct=v=>Number.isFinite(v)?`${num(v,2)}${pctSign()}`:'—';
/** Stückzahl: bis 4 Nachkommastellen, deutsches Format, ohne Nullen am Ende (3,25 · 10 · 0,1235). */
const fmtQty=v=>{const n=Number(v);return v!=null&&v!==''&&Number.isFinite(n)?n.toLocaleString(locale(),{maximumFractionDigits:4,minimumFractionDigits:0}):'—';};
const note=s=>html(`<p class="hint">${esc(s)}</p>`);
/** Aufklappbare Zeile (<details>), Standard zu; Offen-Zustand pro key in localStorage. */
function collapsible(key, summary, nodes, {open=false}={}){
  const d=document.createElement('details');d.className='rsl-collapse';d.dataset.key=key;d.style.margin='6px 0';
  let isOpen=open;try{const v=localStorage.getItem(`amber.rsl.open.${key}`);if(v!=null)isOpen=v==='1';}catch{}
  d.open=isOpen;
  const sm=document.createElement('summary');sm.style.cssText='cursor:pointer;font-weight:600';sm.textContent=summary;d.append(sm);
  for(const n of [].concat(nodes||[])) if(n) d.append(n);
  d.addEventListener('toggle',()=>{try{localStorage.setItem(`amber.rsl.open.${key}`,d.open?'1':'0');}catch{}});
  return d;
}
const maBadge=(ma)=>{
  if(!ma||!ma.flagged) return '—';
  const tip=[];
  if(ma.manual) tip.push(`${t('Manuell')}${ma.manual.note?': '+ma.manual.note:''}${ma.manual.date?' ('+ma.manual.date+')':''}`);
  if(ma.edgar) tip.push(`EDGAR ${ma.edgar.form}${ma.edgar.role?' · '+ma.edgar.role:''}${ma.edgar.filed?' · '+ma.edgar.filed:''}`);
  if(ma.url||ma.edgar?.url) tip.push(ma.url||ma.edgar.url);
  const title=esc(tip.join(' | ')||ma.label||'M&A');
  const href=ma.url||ma.edgar?.url;
  const label=esc(ma.edgar?.form||(ma.manual?'manuell':'M&A'));
  return href
    ? `<a href="${esc(href)}" target="_blank" rel="noopener" title="${title}" style="color:#ff7a45;font-weight:600;text-decoration:none">M&A·${label}</a>`
    : `<span title="${title}" style="color:#ff7a45;font-weight:600">M&A·${label}</span>`;
};
const maCol={key:'ma',label:'M&A',html:true,left:true,fmt:v=>maBadge(v)};
/** Universe-Badge (Kauf-Universum farbig, weitere Index-Mitgliedschaften klein). */
const UNI_COLORS={SPX:'#3d7bd9',NDX:'#9b59d0',HDAX:'#d4a017',SXXP:'#1abc9c',DAX:'#d4a017'};
const UNI_LABELS={SPX:'SPX',NDX:'NDX (Nasdaq 100)',HDAX:'HDAX (DAX+MDAX+TecDAX)',SXXP:'STOXX Europe 600 (EUR)',DAX:'DAX → HDAX'};
const UNI_BENCH={SPX:'^GSPC',NDX:'^NDX',HDAX:'^GDAXI',SXXP:'^STOXX'};
/** Scanner-/Backtest-Reiter. DAX (alt) → HDAX, STOXX/STOXX600 → SXXP. */
const SCAN_UNIS=['SPX','NDX','HDAX','SXXP'];
const TAB_LABELS={SPX:'SPX',NDX:'NDX',HDAX:'HDAX',SXXP:'STOXX 600'};
const UNI_ALIAS={DAX:'HDAX',STOXX:'SXXP',STOXX600:'SXXP',SXXP600:'SXXP',EUROSTOXX600:'SXXP'};
const canonUni=v=>{const k=String(v||'').toUpperCase();return UNI_ALIAS[k]||k;};
const findUniArg=args=>{for(const a of args){const k=canonUni(a);if(SCAN_UNIS.includes(k))return k;}return null;};
// Signal-Basis (AT-21): „Fr-Schluss (regelkonform)“ = Kurse bis zum letzten Freitagsschluss (Börsenschluss + 30 min),
// gleiche Rechnung wie die RSL-Status-Alarme; „Aktuell“ = laufende Woche (letzter Tageskurs). Wahl in amberPrefs.rslBasis.
const rslBasisPref=()=>{try{return getPrefs()?.rslBasis==='live'?'live':'friday';}catch{return 'friday';}};
function basisBar(d,onPick){
  const wrap=html('<div class="rsl-basis" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:6px 0"></div>');
  const fri=d.basis==='FRI';
  wrap.append(html(`<span title="${esc(t('Gilt nur für die Verkaufssignale der Holdings. Rangliste, Kurse und P&L sind immer aktuell.'))}">${esc(t('Verkaufssignale:'))}</span>`));
  for(const [k,lab,tip] of [['live',t('Aktuell'),t('Verkaufssignale mit laufender Woche: letzter Tageskurs zählt als Wochenschluss (nicht regelkonform, nur zur Orientierung).')],['friday',t('Fr-Schluss (regelkonform)'),t('Regelwerk: Verkaufssignale auf Basis des Freitagsschlusskurses. Gleiche Rechnung wie die RSL-Alarme.')]]){
    const b=document.createElement('button');b.type='button';b.textContent=lab;b.title=tip;b.dataset.basis=k;
    const on=(k==='friday')===fri;if(on){b.style.outline='2px solid #ffa028';b.setAttribute('aria-pressed','true');}
    b.onclick=()=>{if(!on)onPick(k);};wrap.append(b);
  }
  const wk=d.weekClose;
  const txt=fri&&wk?t('Regelkonform: {text} (Woche gilt ab Fr {close} + 30 min als abgeschlossen). Exit-Signale, Rang für den Rank-Schutz und Trailing-Stop der Holdings = Stand Stichtag, wie die RSL-Alarme. Kurs und P&L sind aktuell, die Rangliste ebenfalls; die Kauf-Kandidaten folgen dem Rang am Stichtag, wie die Alarme.',{text:wk.text,close:wk.close})
    :t('Aktuell: Verkaufssignale und Kauf-Kandidaten mit laufender Woche (letzter Tageskurs als Wochenschluss). Das Regelwerk gilt für Signale auf Freitagsschlusskurs; die RSL-Alarme folgen dieser Einstellung.');
  const h=html(`<span class="hint" data-basis-hint style="margin:0">${esc(txt)}</span>`);
  wrap.append(h);
  return wrap;
}
function uniTabs(current,onPick){const el=tabs(SCAN_UNIS,current,onPick);el.querySelectorAll('button').forEach((b,i)=>{const u=SCAN_UNIS[i];b.textContent=TAB_LABELS[u];b.dataset.uni=u;b.title=`${UNI_LABELS[u]} · Benchmark ${UNI_BENCH[u]}`;});return el;}
/** Strategie-Felder je Universum: zuletzt benutzt (byUniverse) oder Research-Voreinstellung (HDAX Kandidat B, STOXX 600 Kandidat A). */
const STRAT_KEYS=['n','rrgExit','rankTop','confirmWeeks','rsExit','trail','trailLock','ranking','maSkip'];
const UNI_PRESETS={
  HDAX:{n:5,rrgExit:'RANK',rankTop:10,confirmWeeks:1,rsExit:0,trail:20,trailLock:4,ranking:'MOM52_4',maSkip:1},
  SXXP:{n:5,rrgExit:'OFF',rankTop:25,confirmWeeks:1,rsExit:0,trail:20,trailLock:0,ranking:'MOM52_4',maSkip:1},
};
const pickStrat=o=>Object.fromEntries(STRAT_KEYS.filter(k=>o&&o[k]!=null&&o[k]!=='').map(k=>[k,o[k]]));
function applyUniOverlay(saved,u){
  const global={...saved};
  const src=saved.byUniverse?.[u]||UNI_PRESETS[u];
  if(src) Object.assign(saved,pickStrat(src));
  return global;
}
function byUniversePatch(global,u,cur){
  const m={...(global.byUniverse||{})};
  const prev=canonUni(global.universe);
  if(prev&&prev!==u&&!m[prev]&&SCAN_UNIS.includes(prev)) m[prev]=pickStrat(global); // Werte des bisherigen Reiters sichern
  m[u]={...pickStrat({...cur,rsExit:cur.rsExit?1:0,maSkip:cur.maSkip?1:0})};
  return m;
}
function uniBadge(u,{small=false,title=''}={}){const c=UNI_COLORS[u]||'#777';return `<span title="${esc(title||UNI_LABELS[u]||u)}" style="display:inline-block;padding:0 5px;border-radius:3px;font-size:${small?'10px':'11px'};font-weight:600;background:${small?'transparent':c};color:${small?c:'#000'};border:1px solid ${c};margin-right:2px">${esc(u)}</span>`;}
const uniCol={key:'universe',label:'Univ.',html:true,left:true,fmt:(v,r)=>{const u=r.universe||v||'SPX';const other=(r.memberOf||[]).filter(x=>x!==u);
  return uniBadge(u,{title:`${t('Kauf-Universum')} ${UNI_LABELS[u]||u}${r.universeSource&&r.universeSource!=='gespeichert'?` (${r.universeSource})`:''} · ${t('Exit-Signale gegen')} ${UNI_BENCH[u]||'^GSPC'}${u==='SXXP'||u==='HDAX'?` · ${t('Kurse in EUR')}`:''}`})+other.map(x=>uniBadge(x,{small:true,title:`${t('auch in')} ${UNI_LABELS[x]||x}`})).join('');}};
const HOLD_FILTER_KEY='amber.rsl.holdingsUniverse';
const keys=args=>Object.fromEntries(args.filter(a=>a.includes('=')).map(a=>{const [k,...v]=a.split('=');return [k.toLowerCase(),v.join('=')];}));

/** Persist last-used tool settings: server data/settings.json + localStorage fallback. */
const LS_KEY = (tool) => `amber.toolSettings.${tool}`;
async function loadToolSettings(tool, defaults = {}) {
  let saved = {};
  try {
    const r = await api.get(`/api/settings?tool=${encodeURIComponent(tool)}`);
    saved = r?.settings || {};
  } catch (_) {
    try { saved = JSON.parse(localStorage.getItem(LS_KEY(tool)) || '{}'); } catch { saved = {}; }
  }
  try {
    const local = JSON.parse(localStorage.getItem(LS_KEY(tool)) || '{}');
    // server wins on conflict except local-only keys; prefer newer updatedAt
    if (local?.updatedAt && (!saved?.updatedAt || local.updatedAt > saved.updatedAt)) {
      saved = { ...saved, ...local };
    } else {
      saved = { ...local, ...saved };
    }
  } catch { /* ignore */ }
  return { ...defaults, ...saved };
}
async function saveToolSettings(tool, settings) {
  const payload = { ...settings, updatedAt: new Date().toISOString() };
  try { localStorage.setItem(LS_KEY(tool), JSON.stringify(payload)); } catch { /* ignore */ }
  try { await api.put('/api/settings', { tool, settings: payload }); } catch { /* offline ok */ }
  return payload;
}
async function resetToolSettings(tool) {
  try { localStorage.removeItem(LS_KEY(tool)); } catch { /* ignore */ }
  try { await api.put('/api/settings', { tool, reset: true }); } catch { /* ignore */ }
}

function rslFlag(v){return !(v===false||v===0||v==='0');}
/** „M&A ignorieren“ (Entry): fehlt der Wert (alte Profile/Einstellungen) → an. */
function maSkipVal(v){return v==null||v===''?true:rslFlag(v);}
/** Trailing-Stop: TRAIL in % (0 = aus), TRAILLOCK = Wiederkauf-Sperre Wochen (Default 4). */
function trailNum(v){const n=Number(v);return Number.isFinite(n)&&n>0?n:0;}
function lockNum(v){const n=Number(v);return v!==''&&v!=null&&Number.isFinite(n)&&n>=0?Math.floor(n):4;}
function trailArgs(v){const tr=trailNum(v.trail);return tr>0?` TRAIL=${tr} TRAILLOCK=${lockNum(v.trailLock)}`:' TRAIL=0';}
function trailInputs(form, cur){
  const tl=document.createElement('label');tl.textContent='Trailing-Stop % ';
  const ti=document.createElement('input');ti.name='trail';ti.type='number';ti.min='0';ti.max='90';ti.step='1';ti.style.width='55px';ti.value=trailNum(cur.trail);
  ti.title=t('Trailing-Stop: Exit, wenn der Freitags-Wochenschluss ≤ (1 − x/100) × höchster Wochenschluss seit Kauf; Ausführung Montag-Open. 0 = aus. Standard: 20.');tl.title=ti.title;
  tl.append(ti);form.append(tl);
  const ll=document.createElement('label');ll.textContent=t('Rückkauf-Sperre Wo. ');
  const li=document.createElement('input');li.name='trailLock';li.type='number';li.min='0';li.max='52';li.step='1';li.style.width='50px';li.value=lockNum(cur.trailLock);
  li.title=t('Nach einem Trailing-Exit wird der Titel so viele Wochen nicht wieder gekauft (Default 4). Wirkt im Backtest; im Scanner nicht automatisch.');ll.title=li.title;
  ll.append(li);form.append(ll);
}
/** Rangliste (Einstieg + Rank-Schutz): RSL26 (Default) | RSL39 | MOM52_4 (12-1-Momentum). */
const RANKINGS=[['RSL26','RSL26 (Levy, Standard)'],['RSL39','RSL39'],['MOM52_4','Momentum 12-1 (52–4 Wo.)']]; // labels: t() where shown
function rankingVal(v){const r=String(v||'').toUpperCase();return RANKINGS.some(([k])=>k===r)?r:'RSL26';}
function rankingInput(form, cur){
  const l=document.createElement('label');l.textContent=t('Rangliste ');
  const sel=document.createElement('select');sel.name='ranking';
  sel.title=t('Rangliste für Neukäufe und Rank-Schutz (RANKTOP). MOM52_4 = Rendite vom Wochenschluss vor 52 Wochen bis vor 4 Wochen. RS-Exit und RRG-Exits bleiben unverändert (RSL26/RRG).');
  for(const [k,lab] of RANKINGS){const o=document.createElement('option');o.value=k;o.textContent=t(lab);if(k===rankingVal(cur.ranking))o.selected=true;sel.append(o);}
  l.append(sel);form.append(l);
}
function buildRslScan(u,v,extra=''){
  let s=`RSL26 ${u} N=${v.n} RRGEXIT=${v.rrgExit} RANKTOP=${v.rankTop} confirmWeeks=${v.confirmWeeks??1} RSEXIT=${rslFlag(v.rsExit)?1:0}`;
  s+=trailArgs(v);
  s+=` RANKING=${rankingVal(v.ranking)}`;
  s+=` MASKIP=${maSkipVal(v.maSkip)?1:0}`;
  if(v.topX!=null&&v.topX!=='') s+=` TOPX=${topXVal(v.topX)}`;
  if(extra) s+=` ${extra}`;
  return s;
}
function buildRslBt(u,v,extra=''){
  let s=`RSLBT ${u} YEARS=${v.years??5} N=${v.n} RRGEXIT=${v.rrgExit} RANKTOP=${v.rankTop} START=${v.start??10000} SIZE=${v.size||'EQUITY'} FRACTIONAL=${rslFlag(v.fractional)?1:0} FEE=${v.fee??1} confirmWeeks=${v.confirmWeeks??1} RSEXIT=${rslFlag(v.rsExit)?1:0}`;
  s+=trailArgs(v);
  s+=` RANKING=${rankingVal(v.ranking)}`;
  if(String(v.paramMode||'').toUpperCase()==='WALKFORWARD'){
    s+=` PARAMMODE=WALKFORWARD WFWINDOW=${v.wfWindow||'expanding'} WFROLLYEARS=${v.wfRollYears??2} WFPERIOD=${v.wfPeriod||'yearly'} WFGRID=${v.wfGrid||'coarse'} WFTRANSITION=${v.wfTransition||'carry'}`;
    if(rslFlag(v.wfTuneTrail??0)) s+=' WFTUNETRAIL=1';
    if(rslFlag(v.wfTuneRanking??0)) s+=' WFTUNERANKING=1';
    if(v.jobId) s+=` JOBID=${v.jobId}`;
  }
  s+=` MASKIP=${maSkipVal(v.maSkip)?1:0}`;
  if(extra) s+=` ${extra}`;
  return s;
}
function profilePayload(src){
  return {
    universe:src.universe,
    n:Number(src.n),
    rrgExit:src.rrgExit,
    rankTop:Number(src.rankTop),
    confirmWeeks:Number(src.confirmWeeks)||1,
    rsExit:rslFlag(src.rsExit)?1:0,
    trail:trailNum(src.trail),
    trailLock:lockNum(src.trailLock),
    ranking:rankingVal(src.ranking),
    maSkip:maSkipVal(src.maSkip)?1:0, // ersetzt hideMa (alte Profile ohne maSkip → 1)
    ...(src.topX!=null&&src.topX!==''?{topX:topXVal(src.topX)}:{}), // Rangzeilen Top X; alte Profile ohne topX → aktueller Wert bzw. 25
    years:Number(src.years)||5,
    start:Number(src.start)||10000,
    size:src.size||'EQUITY',
    fractional:rslFlag(src.fractional)?1:0,
    fee:src.fee??1,
  };
}
async function fetchProfiles(){
  try{
    const r=await api.get('/api/settings/profiles?tool=RSL26');
    const list=r.profiles||[];
    try{localStorage.setItem(LS_KEY('RSL26')+'.profiles',JSON.stringify(list));}catch{}
    return list;
  }catch{
    try{return JSON.parse(localStorage.getItem(LS_KEY('RSL26')+'.profiles')||'[]');}catch{return [];}
  }
}
async function upsertProfile(profile){
  const r=await api.post('/api/settings/profiles',{tool:'RSL26',profile});
  try{localStorage.setItem(LS_KEY('RSL26')+'.profiles',JSON.stringify(r.profiles||[]));}catch{}
  return r;
}
async function removeProfile(id){
  const r=await api.post('/api/settings/profiles',{tool:'RSL26',action:'delete',id});
  try{localStorage.setItem(LS_KEY('RSL26')+'.profiles',JSON.stringify(r.profiles||[]));}catch{}
  return r;
}
function mountProfileBar(host, {current, profiles, onChange}){
  let list=profiles||[];
  const wrap=html('<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:8px 0"></div>');
  const lab=document.createElement('strong');lab.textContent=t('Profil');
  const sel=document.createElement('select');sel.style.minWidth='220px';
  const fill=()=>{sel.innerHTML=`<option value="">${esc(t('— gespeicherte Profile —'))}</option>`+list.map(p=>`<option value="${esc(p.id)}"${p.isDefault?' style="font-weight:600"':''}>${esc(p.name)}${p.isDefault?` (${esc(t('Standard'))})`:''}</option>`).join('');};
  fill();
  const loadBtn=document.createElement('button');loadBtn.type='button';loadBtn.textContent=t('Laden');
  loadBtn.title=t('Gespeichertes Profil übernehmen (Liste, N, Exit-Strategie)');
  loadBtn.onclick=()=>{
    const p=list.find(x=>x.id===sel.value);
    if(!p) return alert(t('Bitte zuerst ein Profil wählen.'));
    onChange({type:'load',profile:p});
  };
  const saveBtn=document.createElement('button');saveBtn.type='button';saveBtn.textContent=t('Als Profil speichern');
  saveBtn.title=t('Aktuelle Parameter unter einem Namen merken und im Scanner oder Backtest laden');
  saveBtn.onclick=async()=>{
    const suggested=`${current.rrgExit||'RANK'} N${current.n} RT${current.rankTop}${current.universe?' '+current.universe:''}`;
    const name=prompt(t('Name für das Profil:'), suggested);
    if(name==null) return;
    const trimmed=String(name).trim();
    if(!trimmed) return alert(t('Bitte einen Namen eingeben.'));
    try{
      const r=await upsertProfile({...profilePayload(current),name:trimmed});
      list=r.profiles||[];
      fill();
      if(r.profile?.id) sel.value=r.profile.id;
      onChange?.({type:'save',profile:r.profile,profiles:list});
    }catch(e){alert(e.message);}
  };
  const delBtn=document.createElement('button');delBtn.type='button';delBtn.textContent=t('Löschen');
  delBtn.onclick=async()=>{
    const p=list.find(x=>x.id===sel.value);
    if(!p) return alert(t('Bitte zuerst ein Profil wählen.'));
    if(p.isDefault) return alert(t('Das Standardprofil kann nicht gelöscht werden. Überschreiben geht mit „Als Profil speichern“ unter demselben Namen.'));
    if(!confirm(t('Profil „{name}“ löschen?',{name:p.name}))) return;
    try{
      const r=await removeProfile(p.id);
      list=r.profiles||[];
      fill();
      onChange?.({type:'delete',profiles:list});
    }catch(e){alert(e.message);}
  };
  wrap.append(lab,sel,loadBtn,saveBtn,delBtn);
  host.append(wrap);
}
function exitInfoPanel(rules) {
  if (!rules) return html('<div></div>');
  const modes = rules.modes || {};
  const rows = Object.entries(modes).map(([k, v]) => `<tr><th style="text-align:left;vertical-align:top;padding:4px 8px;white-space:nowrap">${esc(k)}</th><td style="padding:4px 8px">${esc(v)}</td></tr>`).join('');
  const extra = [
    [t('Rank-Schutz'), rules.rankSchutz],
    ['confirmWeeks', rules.confirmWeeks],
    ['RSEXIT / RSL<Bench', rules.rsBelowBench],
    ['TRAIL / Trailing-Stop', rules.trailing],
    [t('RANKING / Rangliste'), rules.ranking],
    ['L→Lagging', rules.lagging],
    ['Timing', rules.timing],
    [t('offen seit'), rules.openSince],
  ].filter(([, v]) => v).map(([k, v]) => `<tr><th style="text-align:left;vertical-align:top;padding:4px 8px">${esc(k)}</th><td style="padding:4px 8px">${esc(v)}</td></tr>`).join('');
  return html(`<details style="margin:8px 0"><summary style="cursor:pointer;font-weight:600">${esc(t('ℹ Exit-Methoden & Rank-Schutz (Info)'))}</summary>
    <div style="margin-top:6px;padding:8px;border:1px solid #444;border-radius:6px;background:var(--tile-group);max-width:900px">
      <table style="width:100%;font-size:13px;border-collapse:collapse">${rows}${extra}</table>
    </div></details>`);
}
const col=(key,label,format)=>({key,label,...(format?{fmt:v=>format(v)}:{left:true})});
// RRG quadrants abbreviated in narrow tables; full name as tooltip.
const Q_ABBR={Leading:'Lead',Weakening:'Weak',Lagging:'Lag',Improving:'Impr'};
const qTip=()=>t('RRG-Quadrant (Lead = Leading, Weak = Weakening, Lag = Lagging, Impr = Improving)');
const qShort=v=>v==null||v===''?'—':`<span title="${esc(String(v))}">${esc(String(v).split(' → ').map(q=>Q_ABBR[q]||q).join('→'))}</span>`;
const qCol=(key,label,title)=>({key,label,html:true,left:true,title,fmt:v=>qShort(v)});
const rrgCols=()=>[qCol('quadrant','RRG',qTip()),qCol('weekChange',t('RRG\nΔ Wo.'),t('RRG-Quadrant Vorwoche → aktuelle Woche')),
  {key:'openSince',label:t('RRG-Exit\nseit'),left:true,title:t('Beginn der noch aktiven Schwächephase (Leading → Weakening/Lagging); — = keine Schwächephase'),fmt:v=>v||'—'}];
/** 30-Tage-Linie (Tagesschlüsse) wie in BOARD/W: grün wenn über dem Startwert, sonst rot. */
const sparkSvg=(vals)=>{
  if(!vals?.length||vals.length<2) return '';
  const lo=Math.min(...vals),hi=Math.max(...vals),w=80,h=16;
  const pts=vals.map((v,i)=>`${((i/(vals.length-1))*w).toFixed(1)},${(h-((v-lo)/(hi-lo||1))*h).toFixed(1)}`).join(' ');
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><polyline fill="none" style="stroke:var(${vals.at(-1)>=vals[0]?'--up':'--down'})" stroke-width="1.2" points="${pts}"/></svg>`;
};
// Icon buttons for row actions: symbol plus tooltip / aria-label.
const iconBtn=(attr,id,sym,label,cls='')=>`<button type="button" class="ibtn${cls?' '+cls:''}" ${attr}="${esc(id)}" title="${esc(label)}" aria-label="${esc(label)}">${sym}</button>`;

/** German Excel CSV (UTF-8 BOM + semicolon + decimal comma). downloadText also adds BOM — strip first. */
function germanCsv(rows, columns) {
  const esc=v=>{
    if(v==null||v==='') return '';
    if(typeof v==='number'&&Number.isFinite(v)) return String(v).replace('.',',');
    const s=String(v);
    if(/[;"\r\n]/.test(s)) return `"${s.replace(/"/g,'""')}"`;
    return s;
  };
  const head=columns.map(c=>esc(String(c.label??'').replace(/\n/g,' '))).join(';');
  const body=(rows||[]).map(r=>columns.map(c=>esc(r[c.key])).join(';'));
  return '\uFEFF'+[head,...body].join('\r\n');
}
function downloadGermanCsv(name, rows, columns) {
  const csv=germanCsv(rows, columns);
  downloadText(name, csv.replace(/^\uFEFF/, ''), 'text/csv;charset=utf-8');
}
const TRADE_LOG_COLS=[
  {key:'date',label:'Datum'},{key:'signalDate',label:'SignalDatum'},{key:'period',label:'Periode'},{key:'activeConfig',label:'AktiveConfig'},
  {key:'ticker',label:'Ticker'},
  {key:'action',label:'Aktion'},{key:'reason',label:'Grund'},{key:'price',label:'Preis'},
  {key:'priceKind',label:'PreisArt'},{key:'shares',label:'Stuecke'},{key:'value',label:'Wert'},
  {key:'budget',label:'Budget'},{key:'cashBefore',label:'CashVorher'},{key:'cashAfter',label:'CashNachher'},
  {key:'equityAtOpen',label:'EquityOpen'},{key:'pnl',label:'PnL'},{key:'holdDays',label:'Haltetage'},{key:'rank',label:'Rank'},
];
const WF_YEARLY_COLS=[
  {key:'period',label:'Periode'},{key:'config',label:'Config'},{key:'mode',label:'Mode'},
  {key:'n',label:'N'},{key:'rankTop',label:'RANKTOP'},{key:'rsExit',label:'RSExit'},{key:'confirmWeeks',label:'CW'},
  {key:'trail',label:'TRAIL'},{key:'trailLock',label:'TRAILLOCK'},{key:'ranking',label:'RANKING'},
  {key:'retPct',label:'Return %'},{key:'bmRet',label:'Bench %'},{key:'excess',label:'Excess pp'},
  {key:'cagr',label:'CAGR'},{key:'maxDD',label:'MaxDD'},{key:'mar',label:'MAR'},{key:'trades',label:'Trades'},
];
const WEEKLY_LOG_COLS=[
  {key:'week',label:'WocheExec'},{key:'signalDate',label:'SignalDatum'},{key:'equity',label:'Equity'},
  {key:'cash',label:'Cash'},{key:'positions',label:'Positionen'},{key:'exits',label:'Exits'},
  {key:'entries',label:'Entries'},{key:'reducedEntries',label:'EntriesReduziert'},
  {key:'kapital',label:'Kapital'},{key:'budget',label:'Budget'},{key:'kind',label:'Art'},
];
function diagnostics(ctx,d) {
  if(d.coverage) ctx.el.append(kv(Object.entries(d.coverage).map(([k,v])=>[k,String(v)])));
  if(d.warning) ctx.el.append(note(d.warning));
  if(d.excluded?.length) ctx.el.append(note(t('Excluded after option filters: ')+d.excluded.map(e=>e.ticker).join(', ')));
  if(d.errors?.length) ctx.el.append(html(`<details><summary>${esc(t('{n} unavailable / skipped symbols',{n:d.errors.length}))}</summary><pre style="white-space:pre-wrap">${esc(d.errors.map(e=>`${e.ticker}: ${e.error}`).join('\n'))}</pre></details>`));
  if(!d.rows?.length) ctx.el.append(note(t('No qualifying rows available. Check coverage / errors; empty data is not a zero signal.')));
  ctx.setSource(d.source);
}
function fields(ctx, values, buildCommand) {
  const form=html('<form style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:8px 0"></form>');
  for(const [name,value] of Object.entries(values)) {
    const label=document.createElement('label');label.textContent=`${name} `;
    const input=document.createElement('input');input.name=name;input.value=value;input.style.width='65px';input.type='number';label.append(input);form.append(label);
  }
  const button=document.createElement('button');button.type='submit';button.textContent=t('Run');form.append(button);
  form.onsubmit=e=>{e.preventDefault();ctx.go(buildCommand(Object.fromEntries(new FormData(form))));};ctx.el.append(form);
}

/** Walk-Forward is a user-started evaluation, not a live view mode. Progress updates in place (no panel reload). */
function wfProgressBox(job){
  const box=html(`<div data-wf-progress style="margin:10px 0;padding:10px;border:1px solid #444;border-radius:6px;background:var(--bar)"></div>`);
  const fill=()=>{
    const pctn=Math.min(100, Number(job.progress)||0);
    const st=job.status||'running';
    box.replaceChildren(
      sect(t('Parameter neu bestimmen · Walk-Forward')),
      note(job.message||(st==='done'?t('Fertig'):t('Job läuft…'))),
      note(`Job ${job.id||'—'} · ${pctn}% · ${st}`),
      html(`<div style="height:8px;background:var(--line);border-radius:4px;overflow:hidden;margin:6px 0"><div style="height:100%;width:${Math.max(2,pctn)}%;background:var(--amber)"></div></div>`),
      note(t('Du startest diesen Test selbst, um die besten RSL26-Parameter zu finden. Die Rangliste und der normale Backtest bleiben bei den festen Regeln und werden währenddessen nicht neu geladen.'))
    );
  };
  fill();
  box.update=j=>{job={...job,...j};fill();};
  return box;
}
function pollWalkForwardJob(ctx, box, jobId, onDone){
  let timer;
  const stop=()=>{if(timer)clearTimeout(timer);timer=null;};
  ctx.onCleanup?.(stop);
  const tick=async()=>{
    if(!ctx.live())return;
    try{
      const r=await api.get(`/api/rsl-eval/jobs?id=${encodeURIComponent(jobId)}`);
      const job=r.job||r;
      box.update?.(job);
      if(job.status==='done'){stop();onDone?.(job,r);return;}
      if(job.status==='error'||job.status==='failed'){stop();return;}
    }catch(e){
      box.update?.({id:jobId,status:'running',message:t('Warte auf Status… ({msg})',{msg:e.message})});
    }
    timer=setTimeout(tick,4000);
  };
  timer=setTimeout(tick,4000);
}
let rslFlash=null; // message carried across the reload after a Holdings edit
// Same short labels as lib/fn/grokki-math.js shortExitHint; full text stays in the tooltip.
function shortReason(reason){
  if(!reason) return '';
  const r=String(reason);
  let m;
  if((m=/^Trailing-Stop −(\S+) %/.exec(r))) return `SL >${m[1]}%`;
  if((m=/Rank-Schutz Top (\d+)/.exec(r))) return t('RRG schwach & Rang > {n}',{n:m[1]});
  if((m=/Rank \S+>(\d+)/.exec(r))) return t('RRG schwach & Rang > {n}',{n:m[1]});
  if(/Rank-Schutz aus/.test(r)) return t('RRG schwach');
  if((m=/Leader-Schutz: Bestätigung nach (\d+)/.exec(r))) return t('RRG {n} Wo.',{n:m[1]});
  if(/^RRG .*\+ RSL < Benchmark/.test(r)) return 'RRG + RSL < Bench';
  if(/^RSL Aktie < RSL Benchmark/.test(r)) return 'RSL < Bench';
  if((m=/^RRG Leading→(\w+)/.exec(r))) return `RRG L→${m[1][0]}`;
  return r;
}
function reasonCell(v,r){
  const full=v==null||v===''?'':String(v);
  if(!full) return '';
  let shown=shortReason(full);
  if(shown.length>22) shown=shown.slice(0,22)+'…';
  const tip=shown!==full?` title="${esc(full)}"`:'';
  const style=r.trailing?' style="color:#ff7a45;font-weight:600"':'';
  return (tip||style)?`<span${style}${tip}>${esc(shown)}</span>`:esc(shown);
}
// RSL26-Spalten der Holdings: Rang und RSL der Signal-Basis (Fr-Schluss bzw. aktuell), dazu RSL26 aktuell und Δ zur Vorwoche.
function rslDeltaCell(v, fri, d, extra='') {
  if(!Number.isFinite(v)) return '—';
  const when=d.weekClose?.asOf?` (${deDate(d.weekClose.asOf)})`:'';
  const tip=`${t('RSL26 aktuell − RSL26 am letzten Freitagsschluss')}${when}${Number.isFinite(fri)?`: ${fmt(fri,4)}`:''}${extra?` · ${extra}`:''}`;
  const c=v>0?'#2ecc71':v<0?'#ff5555':'inherit';
  return `<span style="color:${c}" title="${esc(tip)}">${v>0?'+':v<0?'−':'±'}${fmt(Math.abs(v),4)}</span>`;
}
function rslHoldCols(d) {
  // Die Signal-Basis (Aktuell / Fr-Schluss) gilt nur für die Exit-Signale; Rang und RSL26 zeigen immer den aktuellen Stand.
  const fri=d.basis==='FRI', ranking=rankingVal(d.ranking);
  const now=r=>fri?r.rankNow:r.rank;
  return [
    {key:'rankEntry',label:t('Rang\nEntry'),html:true,title:t('Rang am Wochenschluss, auf dem der Kauf beruht (Kauf Mo–Do: Freitag davor; Kauf Fr–So: dieser Freitag), Rangliste {ranking}',{ranking}),
      fmt:(v,r)=>Number.isFinite(v)?`<span title="${esc(t('Rang {v} am Wochenschluss {week} (Basis des Kaufs am {buy})',{v,week:deDate(r.rankEntryDate),buy:deDate(r.buyDate)}))}">${v}</span>`:'—'},
    {key:'_rankNow',label:t('Rang'),html:true,title:t('Aktueller Rang ({ranking}, aktueller Kurs), wie in der Rangliste',{ranking}),
      fmt:(_,r)=>{const v=now(r);if(!Number.isFinite(v))return '—';const tip=fri&&Number.isFinite(r.rank)?t('Aktueller Rang {v} · Rang am letzten Freitagsschluss {fri} (Basis des Exit-Signals)',{v,fri:r.rank}):t('Aktueller Rang {v}',{v});return `<span title="${esc(tip)}">${v}</span>`;}},
    {key:fri?'rslNow':'rsl',label:'RSL26',html:true,title:t('RSL26 mit dem aktuellen Kurs (laufende Woche)'),
      fmt:(v,r)=>Number.isFinite(v)?`<span title="${esc(`${t('RSL26 aktuell')}${fri&&Number.isFinite(r.rsl)?` · ${t('am letzten Freitagsschluss {v} (Basis des Exit-Signals)',{v:fmt(r.rsl,4)})}`:''}`)}">${fmt(v,4)}</span>`:'—'},
    {key:'rslDelta',label:t('Δ RSL26\nWoche'),html:true,fmt:(v,r)=>rslDeltaCell(v,r.rslFri,d,fri&&Number.isFinite(r.rankNow)?t('Rang Fr {fri} → aktuell {now}',{fri:r.rank??'—',now:r.rankNow}):'')},
  ];
}
// Benchmark-RSL26 ist je Universum für alle Holdings gleich: eine Zeile über der Tabelle statt einer Spalte.
function benchLine(pos, d) {
  const fri=d.basis==='FRI', by=new Map();
  for(const p of pos){const u=p.universe||'—';if(!by.has(u)&&(Number.isFinite(p.benchRsl)||Number.isFinite(p.benchRslNow)))by.set(u,p);}
  if(!by.size) return null;
  const when=d.weekClose?.asOf?` ${deDate(d.weekClose.asOf)}`:'';
  const parts=[...by].map(([u,p])=>{
    const nowV=fri?p.benchRslNow:p.benchRsl;
    const txt=[Number.isFinite(nowV)?`${t('aktuell')} <b>${fmt(nowV,4)}</b>`:'',fri&&Number.isFinite(p.benchRsl)?`${t('Fr-Schluss')}${when} <b>${fmt(p.benchRsl,4)}</b>`:''].filter(Boolean).join(' · ');
    return `${esc(u)}${d.benchmark?.ticker&&u===d.universe?` (${esc(d.benchmark.ticker)})`:''}: ${txt}`;
  });
  return html(`<p class="hint" data-rsl-bench style="margin:4px 0" title="${esc(t('RSL26 des Benchmarks je Universum; RS-Exit: RSL26 der Aktie unter diesem Wert'))}${fri?esc(t(' (geprüft am Freitagsschluss)')):''}">${esc(t('Benchmark-RSL26'))} · ${parts.join(' &nbsp;|&nbsp; ')}</p>`);
}
const deDate=(s)=>/^\d{4}-\d{2}-\d{2}/.test(String(s||''))?`${s.slice(8,10)}.${s.slice(5,7)}.${s.slice(0,4)}`:(s||'—');
// Exit reason short ("SL >20%", "RRG schwach & Rang > 25"); the full reason is in the tooltip.
const exitCol={key:'exitShort',get label(){return t('Exit-\nHinweis');},html:true,left:true,fmt:(v,r)=>r.exitHint&&!r.signalPending?`<span title="${esc(r.exitHint)}">${esc(v||r.exitHint)}</span>`:''}; // neu gekauft (ab Fr): kein Exit, Hinweis nur im Tooltip der Spalte Exit?
function renderBacktestResults(ctx,d) {
  const holdings=d.holdings||d.watch||[];
  if(holdings.length) {
    ctx.el.append(sect(t('Backtest-Holdings / Top-N Exit-Watch (simuliert, nicht Ihre Holdings)')),
      note(t('Nur Research: Monats-Rotation bzw. aktuelles Top-N. Dieselbe Kriterienlogik wie Holdings-Exits (aktueller Stand, ohne Kaufdatum-Gate).')),
      table(holdings,[
        col('rank','#',fmt0),col('ticker','Ticker'),col('rsl','RSL',v=>fmt(v,4)),col('benchRsl','Bench\nRSL',v=>fmt(v,4)),
        ...rrgCols(),exitCol,col('bought',t('Gekauft')),
        ...(holdings.some(h=>h.trailStop!=null)?[col('trailPeak',t('Trail-\nHoch'),v=>fmt(v,2)),col('trailStop','Trail-\nStop',v=>fmt(v,2))]:[]),
      ],{onRow:r=>ctx.go(`${r.ticker} GP`)}));
  }
  const b=d.backtest;
  if(b && !b.pending) {
    const s=b.stats||{};
    const money=v=>Number.isFinite(v)?v.toLocaleString(locale(),{maximumFractionDigits:2}):'—';
    const isWf=d.paramMode==='WALKFORWARD'||b.paramMode==='WALKFORWARD'||!!b.yearly;
    ctx.el.append(sect(isWf?t('Backtest-Ergebnis · Walk-Forward (jährlich neu tunen)'):t('Backtest-Ergebnis · Wöchentliche Top-N (Cash-Pool, Research)')),
      kv([
        [t('Startkapital'), money(s.startCapital??b.startCapital)],
        [t('Endkapital'), money(s.finalEquity??b.finalEquity)],
        ['Total Return', pct(s.totalReturnPct??b.totalReturnPct)],
        ['CAGR', pct(s.cagr??b.cagr)],
        ['Max Drawdown', pct(s.maxDD??b.maxDD)],
        [t('Jahre (effektiv)'), fmt(s.actualYears??b.actualYears)],
        [t('Trades (geschlossen)'), String(s.tradesClosed??b.closedTrades?.length??0)],
        [t('Offen am Periodenende (gehalten)'), String(s.tradesOpen??b.holdings?.length??0)],
        ['Winrate', pct(s.winRate)],
        ['Wins / Losses / Flat', `${s.wins??0} / ${s.losses??0} / ${s.flats??0}`],
        ['Avg Win / Avg Loss', `${money(s.avgWin)} / ${money(s.avgLoss)}`],
        [t('Holding min / avg / max (Tage)'), `${fmt0(s.holdDaysMin)} / ${fmt(s.holdDaysAvg,1)} / ${fmt0(s.holdDaysMax)}`],
        [t('Holding min / avg / max (Wochen)'), `${fmt(s.holdWeeksMin,2)} / ${fmt(s.holdWeeksAvg,2)} / ${fmt(s.holdWeeksMax,2)}`],
        [t('Wochen-Events'), String(s.rebalances??b.rebalances?.length??0)],
        [t('Exec-Preis'), s.execPriceKind?`open ${s.execPriceKind.open||0} / close ${s.execPriceKind.close||0}`:'—'],
        [t('Bruchstücke / Budget'), `${(s.fractional??d.fractional)?t('ja'):t('nein (ganze Stücke)')} / SIZE=${s.sizeMode||d.sizeMode||'EQUITY'}`],
        [t('Gebühr pro Trade / Summe'), `${money(s.feePerTrade??d.fee??1)} / ${money(s.totalFees)}`],
        [t('Ø Cash-Quote'), pct((s.avgCashQuota??0)*100)],
        [t('Entries cash-reduziert'), String(s.entriesReducedDueToCash??0)],
        ['Weekly Exits', String(s.weeklyExits??0)],
        [t('Rangliste'), `${s.ranking??b.ranking??'RSL26'}${(s.ranking??b.ranking??'RSL26')!=='RSL26'?t(' (Einstieg + Rank-Schutz; RS-Exit RSL26)'):''}`],
        ['Trailing-Stop', (s.trail??b.trail)>0?t('{trail} % · Sperre {lock} Wo. · {exits} Trailing-Exits · {skips} Käufe gesperrt',{trail:s.trail??b.trail,lock:s.trailLock??b.trailLock,exits:s.trailingExits??0,skips:s.trailLockSkips??0}):t('aus')],
        [t('Trade-Log / Wochen'), `${s.tradeLogRows??b.tradeLog?.length??0} / ${s.weeklyLogRows??b.weeklyLog?.length??0}`],
        [t('Realisiert / Unrealisiert'), `${money(s.realizedPnl)} / ${money(s.unrealizedPnl)}`],
        ['Audit', s.auditOk===true?'OK':(s.auditOk===false?t('{n} Probleme',{n:s.auditIssues||'?'}):'—')],
        ['Benchmark Total Return', pct(s.benchmarkTotalReturnPct)],
        ['Benchmark CAGR', pct(s.benchmarkCagr)],
        ['RRGEXIT / RANKTOP', `${b.mode||d.rrgExit} / ${b.rankTop??d.rankTop}`],
        ['OHLCV-Cache', d.ohlcvCache?`${d.ohlcvCache.fromCache}/${d.ohlcvCache.loaded} via ${d.ohlcvCache.via}`:'—'],
      ]),
      note(s.openNote||t('offen = am Periodenende noch gehalten (Mark-to-Market).')),
      note(s.model||t('Cash-Pool: Freitag-Close Signal, Montag-Open Exec; Budget=min(Kapital/n, Cash); Hold ohne Exit; Ersatz aus Top-n.')),
      note(b.warning||b.error||''));
    if(isWf){
      ctx.el.append(kv([
        [t('Param-Modus'),t('WALKFORWARD · jährlich neu tunen')],
        [t('WF-Fenster'), `${b.wfWindow||d.wfWindow||'expanding'}${ (b.wfWindow||d.wfWindow)==='rolling' ? ` (${b.rollYears||d.wfRollYears||2}y)` : '' }`],
        [t('Retune-Periode'), b.period||d.wfPeriod||'yearly'],
        [t('Perioden / Configs'), String(b.yearly?.length??0)],
        [t('Strategie (fest)'), (()=>{const f=b.fixedStrategy||b.stats?.fixedStrategy;const td=b.stats?.tunedDims||{};
          if(!f) return t('TRAIL 0 · RSL26 (Lauf vor TRAIL/RANKING-Unterstützung)');
          return `TRAIL ${td.trail?t('0/20 mitgetunt'):(f.trail>0?t('{trail} % · Sperre {lock} Wo.',{trail:f.trail,lock:f.trailLock}):t('aus'))} · ${t('Rangliste')} ${td.ranking?t('mitgetunt'):f.ranking}`;})()],
        ['MAR / Sharpe', `${fmt(b.stats?.mar??s.mar,2)} / ${fmt(b.stats?.sharpe??s.sharpe,2)}`],
      ]), note(t('Auswahlregel: Score=0.55·MAR+0.25·Sharpe+0.20·Robustheit; Walk-Forward wählt Plateau (smoothScore unter MAR≥0.9·maxMAR) sofern nicht manuell überschrieben.')));
      if(b.yearly?.length){
        ctx.el.append(sect(t('Gewählte Parameter je Periode')), table(b.yearly,[
          col('period',t('Periode')),col('config','Config'),
          col('trail','TRAIL %',v=>v==null?'0':(v>0?fmt(v,0):'aus')),{key:'trailLock',label:t('Sperre Wo.'),fmt:(v,r)=>r.trail>0?fmt0(v):'—'},col('ranking',t('Rangliste'),v=>v||'RSL26'),
          col('retPct','Return %',v=>fmt(v,2)),
          col('bmRet','Bench %',v=>fmt(v,2)),col('excess','Excess pp',v=>fmt(v,2)),
          col('mar','MAR',v=>fmt(v,2)),col('trades','Trades',fmt0),
        ]));
        const ybtn=document.createElement('button');ybtn.type='button';ybtn.textContent=t('CSV Perioden ({n})',{n:b.yearly.length});
        ybtn.onclick=()=>downloadGermanCsv(`grokki-wf-yearly.csv`, b.yearly, WF_YEARLY_COLS);
        ctx.el.append(ybtn);
      }
    }
    if(b.exits?.length) ctx.el.append(html(`<details><summary>${esc(t('{n} geschlossene Trades / Exits (letzte 40)',{n:b.exits.length}))}</summary><pre style="white-space:pre-wrap">${esc(b.exits.slice(-40).map(e=>`${e.time} ${e.ticker}: ${e.reason||e.kind||''}${e.holdDays!=null?` · ${e.holdDays}d`:''}${e.pnlPct!=null?` · ${e.pnlPct.toFixed(1)}%`:''}`).join('\n'))}</pre></details>`));
    // Trade log + weekly summary (optional display + German CSV download)
    if(b.tradeLog?.length || b.weeklyLog?.length) {
      const audit=b.audit||{};
      if(audit.ok!=null) ctx.el.append(note(audit.ok?t('Audit: OK ({n} Trades, P&L-Bridge realisiert {real} + unrealisiert {unreal} ≈ Δ {delta})',{n:audit.checks?.trades??b.tradeLog?.length??0,real:money(audit.checks?.realized),unreal:money(audit.checks?.unrealized),delta:money(audit.checks?.delta)}):`Audit: ${t('{n} Probleme',{n:audit.issues?.length||0})} — ${(audit.issues||[]).slice(0,5).join('; ')}`));
      const bar=html('<div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0;align-items:center"></div>');
      if(b.tradeLog?.length){
        const btn=document.createElement('button');btn.type='button';btn.textContent=t('CSV Trades ({n})',{n:b.tradeLog.length});
        btn.onclick=()=>downloadGermanCsv(`grokki-trades-${b.years||''}y-n${b.n||''}.csv`, b.tradeLog, TRADE_LOG_COLS);
        bar.append(btn);
      }
      if(b.weeklyLog?.length){
        const btn=document.createElement('button');btn.type='button';btn.textContent=t('CSV Wochen ({n})',{n:b.weeklyLog.length});
        btn.onclick=()=>downloadGermanCsv(`grokki-weekly-${b.years||''}y-n${b.n||''}.csv`, b.weeklyLog, WEEKLY_LOG_COLS);
        bar.append(btn);
      }
      ctx.el.append(bar);
      if(b.tradeLog?.length){
        const pageSize=100;
        const det=html(`<details><summary>${esc(t('Trade-Protokoll anzeigen ({n} Ausführungen)',{n:b.tradeLog.length}))}</summary></details>`);
        const wrap=html('<div></div>');
        det.append(wrap);
        const renderPage=(page)=>{
          const start=page*pageSize;
          const slice=b.tradeLog.slice(start, start+pageSize);
          wrap.replaceChildren();
          const nav=html(`<div style="display:flex;gap:8px;align-items:center;margin:6px 0"></div>`);
          const info=document.createElement('span');info.textContent=t('Zeile {a}–{b} / {n}',{a:start+1,b:Math.min(start+pageSize,b.tradeLog.length),n:b.tradeLog.length});
          const prev=document.createElement('button');prev.type='button';prev.textContent='←';prev.disabled=page<=0;prev.onclick=()=>renderPage(page-1);
          const next=document.createElement('button');next.type='button';next.textContent='→';next.disabled=start+pageSize>=b.tradeLog.length;next.onclick=()=>renderPage(page+1);
          nav.append(prev,info,next);wrap.append(nav);
          const cols=[
            col('date',t('Datum')),col('signalDate','Signal'),
            ...(b.yearly||b.tradeLog.some(r=>r.activeConfig)?[col('period',t('Periode')),col('activeConfig','Config')]:[]),
            col('ticker','Ticker'),col('action',t('Aktion')),
            {key:'reason',label:t('Grund'),html:true,left:true,fmt:reasonCell},col('price',t('Preis'),v=>fmt(v,4)),col('shares',t('Stücke'),v=>fmt(v,4)),
            col('value',t('Wert'),money),col('budget','Budget',money),col('cashAfter','Cash',money),
            col('pnl','P&L',money),col('holdDays',t('Tage'),fmt0),col('rank','Rank',fmt0),
          ];
          wrap.append(table(slice,cols));
        };
        renderPage(0);
        ctx.el.append(det);
      }
      if(b.weeklyLog?.length){
        const det=html(`<details><summary>${esc(t('Wochen-Summary ({n})',{n:b.weeklyLog.length}))}</summary></details>`);
        const last=b.weeklyLog.slice(-52);
        det.append(note(last.length<b.weeklyLog.length?t('Letzte {n} Wochen angezeigt.',{n:last.length}):t('Alle Wochen.')),
          table(last,[
            col('week',t('Woche')),col('equity','Equity',money),col('cash','Cash',money),
            col('positions','Pos',fmt0),col('exits','Exits',fmt0),col('entries','Entries',fmt0),
            col('reducedEntries','Red.',fmt0),col('budget','Budget',money),col('kind',t('Art')),
          ]));
        ctx.el.append(det);
      }
    }
    if(b.equity?.length) {
      const host=html('<div data-rsl-bt-equity></div>');ctx.el.append(host);
      const series=[{title:t('Strategie (Start {cap})',{cap:money(s.startCapital??b.startCapital)}),color:'#ffa028',data:b.equity}];
      if(b.benchmarkEquity?.length) series.push({title:`Benchmark ${d.benchmark?.ticker||''} B&H`,color:'#63a9ff',data:b.benchmarkEquity});
      const chart=equityChart(host,series,{storeKey:'rslbt'});ctx.onCleanup(()=>chart.remove());
    }
  }
}
async function rsl(ctx) {
  const q=keys(ctx.args);
  const argsU=ctx.args.map(a=>String(a).toUpperCase());
  if(argsU.includes('RESET')||argsU.includes('ZURÜCKSETZEN')||argsU.includes('ZURUECKSETZEN')){
    await resetToolSettings('RSL26');
    ctx.el.replaceChildren(note(t('RSL26-Einstellungen zurückgesetzt. Lade Defaults…')));
    ctx.go('RSL26 SPX');
    return;
  }
  const saved=await loadToolSettings('RSL26',{universe:'SPX',years:5,n:5,rrgExit:'RANK',rankTop:25,start:10000,size:'EQUITY',fractional:1,fee:1,maSkip:1,topX:25,confirmWeeks:1,rsExit:1,trail:20,trailLock:4,ranking:'RSL26',paramMode:'FEST',wfWindow:'expanding',wfRollYears:2,wfPeriod:'yearly',wfGrid:'coarse',wfTransition:'carry'});
  const universe=findUniArg(ctx.args)||(SCAN_UNIS.includes(canonUni(saved.universe))?canonUni(saved.universe):'SPX');
  const savedGlobal=applyUniOverlay(saved,universe);
  const rrgExit=(q.rrgexit||saved.rrgExit||'').toUpperCase();
  let action=null, symbol=null;
  const kaufAt=argsU.findIndex(a=>a==='KAUF'||a==='BUY');
  const verkAt=argsU.findIndex(a=>a==='VERKAUF'||a==='SELL');
  const editAt=argsU.findIndex(a=>a==='EDIT'||a==='BEARBEITEN');
  const delAt=argsU.findIndex(a=>a==='LOESCHEN'||a==='LÖSCHEN'||a==='DELETE');
  const reAt=argsU.findIndex(a=>a==='REOPEN');
  const watchOnly=['WATCH','WATCHLIST','POSITIONEN','HOLDINGS'].some(x=>argsU.includes(x));
  if(kaufAt>=0){action='BUY';symbol=ctx.args[kaufAt+1];}
  else if(verkAt>=0){action='SELL';symbol=ctx.args[verkAt+1];}
  else if(editAt>=0){action='EDIT';symbol=ctx.args[editAt+1];}
  else if(delAt>=0){action='DELETE';symbol=ctx.args[delAt+1];}
  else if(reAt>=0){action='REOPEN';symbol=ctx.args[reAt+1];}
  else if(watchOnly) action='WATCH';
  if(symbol&&symbol.includes('=')) symbol=null;
  if(['EDIT','DELETE','REOPEN'].includes(action)&&!symbol){
    ctx.el.replaceChildren(note(t('Symbol angeben, z. B. RSL26 EDIT AAPL BUYDATE=2026-10-01 PRICE=180 QTY=50 · RSL26 LOESCHEN AAPL')));
    return;
  }
  if((action==='BUY'||action==='SELL') && !symbol){
    ctx.el.replaceChildren(note(action==='BUY'
      ?t('Kauf: Symbol angeben, z. B. RSL26 KAUF AAPL oder Button in der Rangliste.')
      :t('Verkauf: Symbol angeben, z. B. RSL26 VERKAUF AAPL.')));
    return;
  }
  const maSkipOn=maSkipVal(q.maskip??saved.maSkip);
  const pick=(explicit, savedVal, fallback)=> explicit!=null&&explicit!=='' ? explicit : (savedVal!=null&&savedVal!==''?savedVal:fallback);
  const wantBt=q.backtest==='1'||argsU.includes('BACKTEST');
  const wantWf=['WALKFORWARD','YEARLY','TUNE'].includes(String(q.parammode||q.tune||'').toUpperCase())||!!q.startjob;
  if((wantBt||wantWf)&&!action){
    const v={
      universe, years:pick(q.years, saved.years, 5), n:pick(q.n, saved.n, 5),
      rrgExit:rrgExit||saved.rrgExit||'RANK', rankTop:pick(q.ranktop, saved.rankTop, 25),
      start:pick(q.start||q.startcapital, saved.start, 10000), size:pick(q.size, saved.size, 'EQUITY'),
      fractional:q.fractional??saved.fractional??1, fee:pick(q.fee, saved.fee, 1),
      confirmWeeks:pick(q.confirmweeks||q.cw, saved.confirmWeeks, 1),
      rsExit:pick(q.rsexit??q.rslExit, saved.rsExit, 1), maSkip:maSkipOn,
      trail:pick(q.trail, saved.trail, 20), trailLock:pick(q.traillock, saved.trailLock, 4),
      ranking:rankingVal(pick(q.ranking, saved.ranking, 'RSL26')),
      paramMode:wantWf?'WALKFORWARD':'FEST',
      wfWindow:pick(q.wfwindow||q.lookback, saved.wfWindow, 'expanding'),
      wfRollYears:pick(q.wfrollyears||q.rollyears, saved.wfRollYears, 2),
      wfPeriod:pick(q.wfperiod||q.retune, saved.wfPeriod, 'yearly'),
      wfGrid:pick(q.wfgrid||q.grid, saved.wfGrid, 'coarse'),
      wfTransition:pick(q.wftransition||q.transition, saved.wfTransition, 'carry'),
      wfTuneTrail:pick(q.wftunetrail, saved.wfTuneTrail, 0), wfTuneRanking:pick(q.wftuneranking, saved.wfTuneRanking, 0),
      jobId:q.jobid||undefined,
    };
    ctx.go(buildRslBt(universe,v, wantBt&&!wantWf?'RUN': (q.jobid?'RUN':'')));
    return;
  }
  const loading=action==='BUY'?t('Speichere Kauf und lade Exit-Watch…')
    :action==='SELL'?t('Speichere Verkauf und lade Exit-Watch…')
    :action==='EDIT'?t('Speichere Änderung und lade Exit-Watch…')
    :action==='DELETE'?t('Lösche Position und lade Exit-Watch…')
    :action==='WATCH'?t('Lade Holdings (offene Positionen) und wöchentliche Exits…')
    :t('Lade Rangliste, Holdings und Exit-Signale…');
  ctx.el.replaceChildren(note(loading));
  const params={
    universe,
    n:pick(q.n, saved.n, 5),
    backtest:0,
    rrgExit:rrgExit||undefined,
    rankTop:pick(q.ranktop, saved.rankTop, undefined),
    maSkip:maSkipOn?1:0,
    confirmWeeks:pick(q.confirmweeks||q.cw, saved.confirmWeeks, 1),
    rsExit:pick(q.rsexit??q.rslExit, saved.rsExit, 1),
    trail:trailNum(pick(q.trail, saved.trail, 20)),
    trailLock:lockNum(pick(q.traillock, saved.trailLock, 4)),
    ranking:rankingVal(pick(q.ranking, saved.ranking, 'RSL26')),
    topX:topXVal(pick(q.topx, saved.topX, 25)),
    paramMode:'FEST',
    rankLive:1, // Rangliste immer aktuell; die Basis gilt nur für die Verkaufssignale der Holdings
    basis:String(q.basis||'').toUpperCase()==='LIVE'?'LIVE':String(q.basis||'').toUpperCase().startsWith('FR')?'FRI':(rslBasisPref()==='live'?'LIVE':'FRI'),
  };
  if(action) params.action=action;
  if(symbol) params.symbol=symbol;
  if(q.date) params.date=q.date;
  if(q.buydate) params.buyDate=q.buydate;
  if(q.selldate) params.sellDate=q.selldate;
  if(q.price) params.price=q.price;
  if(q.qty) params.qty=q.qty;
  if(q.note) params.note=q.note;
  if(q.id) params.id=q.id;
  if(q.posuniverse) params.posUniverse=q.posuniverse;
  if(q.newuniverse) params.newUniverse=q.newuniverse;
  if(q.sellprice) params.sellPrice=q.sellprice;
  if(action==='BUY'&&q.price) params.buyPrice=q.price;
  const d=await api.fn('rsl26',params);if(!ctx.live())return;
  const cur={
    universe,
    years:saved.years??5,
    n:d.n,
    rrgExit:d.rrgExit,
    rankTop:d.rankTop,
    start:saved.start??10000,
    size:saved.size||'EQUITY',
    fractional:rslFlag(saved.fractional??1),
    fee:saved.fee??1,
    confirmWeeks:d.confirmWeeks??1,
    rsExit:d.rsExit!==false,
    trail:trailNum(d.trail),
    trailLock:lockNum(d.trailLock),
    ranking:rankingVal(d.ranking),
    maSkip:maSkipOn,
    topX:params.topX,
    paramMode:'FEST',
    wfWindow:saved.wfWindow||'expanding',
    wfRollYears:saved.wfRollYears??2,
    wfPeriod:saved.wfPeriod||'yearly',
    wfGrid:saved.wfGrid||'coarse',
    wfTransition:saved.wfTransition||'carry',
    wfTuneTrail:saved.wfTuneTrail??0, wfTuneRanking:saved.wfTuneRanking??0,
  };
  saveToolSettings('RSL26',{universe, n:cur.n, rrgExit:cur.rrgExit, rankTop:cur.rankTop, confirmWeeks:cur.confirmWeeks, rsExit:cur.rsExit?1:0, trail:cur.trail, trailLock:cur.trailLock, ranking:cur.ranking, maSkip:cur.maSkip?1:0, topX:cur.topX, paramMode:'FEST', byUniverse:byUniversePatch(savedGlobal,universe,cur)});
  // Panel-Befehl ohne Parameter merken: Beim Neuladen gelten die gespeicherten Einstellungen (sonst überschreibt z. B. ein altes TOPX=25 im Befehl
  // das zuletzt gesetzte Top X) und Aktionen wie KAUF/VERKAUF werden nicht wiederholt.
  ctx.setCmd?.(`RSL26 ${universe}${action==='WATCH'?' WATCH':''}`);
  // Live: newer bars in the background rebuild the screen quietly (the command above has no action left to repeat).
  ctx.follow?.(d.live);
  const profiles=await fetchProfiles();
  ctx.el.replaceChildren(sect(`Levy RSL26 · Scanner · ${d.universeLabel} · ${t('Rangliste')} ${rankingVal(d.ranking)} · RRGEXIT=${d.rrgExit} · RANKTOP=${d.rankTop}`));
  ctx.el.append(uniTabs(universe,u=>ctx.go(`RSL26 ${u}`))); // Reiter: Strategie-Werte je Universum (zuletzt benutzt bzw. Research-Voreinstellung)
  mountProfileBar(ctx.el,{current:{...cur,universe},profiles,onChange:({type,profile})=>{
    if(type==='load'&&profile){
      saveToolSettings('RSL26',{...profilePayload(profile),universe:profile.universe||universe,paramMode:'FEST'});
      ctx.go(buildRslScan(profile.universe||universe, profile));
    }
  }});
  // Formular in Gruppen: Entry (Einstieg) · Exit (Ausstieg). Top X (Rangzeilen) steht im Kopf der Rangliste.
  const form=html('<form class="rsl-form" style="display:flex;gap:8px;align-items:flex-start;flex-wrap:wrap;margin:8px 0"></form>');
  const grp=(title,tip)=>{const fs=document.createElement('fieldset');fs.className='rsl-grp';fs.style.cssText='display:flex;gap:8px;align-items:center;flex-wrap:wrap;border:1px solid #333;border-radius:4px;padding:4px 8px;margin:0';
    const lg=document.createElement('legend');lg.textContent=title;lg.style.cssText='padding:0 4px;font-weight:600';if(tip)lg.title=tip;fs.append(lg);form.append(fs);return fs;};
  const gEntry=grp(t('Entry (Einstieg)'),t('Wer gekauft wird: Universum/Benchmark (Reiter oben), Rangliste und Anzahl Positionen N.'));
  const gExit=grp(t('Exit (Ausstieg)'),t('Wann verkauft wird: RRG-Exit-Modus mit Rank-Schutz, Bestätigungswochen, RS-Exit und Trailing-Stop.'));
  const numIn=(host,name,label,value,{min,max,title}={})=>{
    const l=document.createElement('label');l.textContent=`${label} `;
    const input=document.createElement('input');input.name=name;input.value=value;input.style.width='65px';input.type='number';
    if(min!=null)input.min=min;if(max!=null)input.max=max;if(title){input.title=title;l.title=title;}
    l.append(input);host.append(l);return input;
  };
  numIn(gEntry,'n',t('Positionen (Ziel N)'),d.n,{min:'1',max:'500',title:t('Zielanzahl Portfolio-Positionen (Slots), Standard 5. Gekauft wird nur aus Rang 1…N der Rangliste, solange ein Slot frei ist. Hast du im aktiven Universum weniger Holdings als N, markiert die Rangliste die nächsten nicht gehaltenen Titel aus Rang 1…N als KAUF-Kandidat (nur Markierung). Wie viele Zeilen die Liste zeigt, stellst du im Kopf der Rangliste unter „Rangzeilen“ (Top X) ein. Im Backtest ist N ebenfalls die Positionszahl.')});
  rankingInput(gEntry, cur);
  const maLab=document.createElement('label');maLab.style.marginLeft='4px';
  maLab.title=t('Standard an: Titel mit M&A-Flag (laufender Deal: manuelle Liste + SEC EDGAR 180 Tage) werden beim Einstieg übersprungen und zählen nicht zum Kauf-Fenster Rang 1…N; das Fenster rückt auf den nächsten Rang ohne M&A vor. Gehaltene M&A-Titel bleiben gehalten (kein Zwangsverkauf). Die Rangliste zeigt M&A-Titel immer (markiert). Nur live: Für den Backtest gibt es keine historischen M&A-Daten.');
  maLab.innerHTML=`<input name="maSkip" type="checkbox" value="1"${cur.maSkip?' checked':''}> ${esc(t('M&A ignorieren'))}`;
  gEntry.append(maLab);
  const uniNote=document.createElement('span');uniNote.className='hint';uniNote.style.margin='0';uniNote.textContent=t('Universum/Benchmark: {u} (Reiter oben)',{u:universe});gEntry.append(uniNote);
  const exitLabel=document.createElement('label');exitLabel.textContent=t('RRG-Exit-Modus ');
  exitLabel.title=t('OFF · DIRECT · DIRECT+RSL · CONFIRM · RANK — Details unter „Exit-Methoden“.');
  const exitSel=document.createElement('select');exitSel.name='rrgExit';
  for(const m of (d.rrgExitModes||['OFF','DIRECT','DIRECT+RSL','CONFIRM','RANK'])) {
    const o=document.createElement('option');o.value=m;o.textContent=m;if(m===d.rrgExit)o.selected=true;exitSel.append(o);
  }
  exitLabel.append(exitSel);gExit.append(exitLabel);
  numIn(gExit,'rankTop',t('Rank-Schutz bis Rang (RANKTOP)'),d.rankTop,{min:'0',max:'500',title:t('Rank-Schutz-Band: Solange der Rang ≤ RANKTOP ist, verhindert er RRG-Exits (RANK/CONFIRM). 0 = aus. RS-Exit und Trailing-Stop gelten trotzdem.')});
  numIn(gExit,'confirmWeeks',t('Bestätigung Wo. (nur CONFIRM)'),d.confirmWeeks??1,{min:'1',max:'8',title:t('Nur Modus CONFIRM: Wochen Bestätigung innerhalb des Rank-Schutzes, bevor verkauft wird.')});
  const rsLab=document.createElement('label');rsLab.style.marginLeft='4px';
  rsLab.title=t('Wöchentlicher Exit, wenn RSL26 der Aktie < RSL26 der Benchmark (unabhängig von RRG-Modus und Rank-Schutz).');
  rsLab.innerHTML=`<input name="rsExit" type="checkbox" value="1"${cur.rsExit?' checked':''}> ${esc(t('RS-Exit (RSL26 < Benchmark)'))}`;
  gExit.append(rsLab);
  trailInputs(gExit, cur);
  const gAct=document.createElement('div');gAct.style.cssText='display:flex;gap:8px;align-items:center;flex-wrap:wrap;align-self:center';form.append(gAct);
  const button=document.createElement('button');button.type='submit';button.textContent=t('Aktualisieren');button.title=t('Rangliste und Holdings neu laden (ohne Backtest)');gAct.append(button);
  const btBtn=document.createElement('button');btBtn.type='button';btBtn.textContent=t('Zum Backtest');
  btBtn.title=t('Öffnet RSL-BT mit den aktuellen Parametern. Der Backtest startet erst dort auf Knopfdruck.');
  gAct.append(btBtn);
  const resetBtn=document.createElement('button');resetBtn.type='button';resetBtn.textContent=t('Zurücksetzen');
  resetBtn.title=t('Gespeicherte RSL26-Einstellungen löschen und Standard laden: Favorit RSL26 Trail20 (RANK N5 RT25 RS-Exit, TRAIL 20 %, Sperre 4 Wo.). Profile bleiben.');
  resetBtn.onclick=()=>ctx.go('RSL26 RESET');gAct.append(resetBtn);
  const readForm=()=>{
    const fd=Object.fromEntries(new FormData(form));
    return {...cur,n:fd.n,rrgExit:fd.rrgExit,rankTop:fd.rankTop,confirmWeeks:fd.confirmWeeks||1,rsExit:!!fd.rsExit,trail:trailNum(fd.trail),trailLock:lockNum(fd.trailLock),ranking:rankingVal(fd.ranking),maSkip:!!fd.maSkip,topX:topXVal(cur.topX),universe};
  };
  form.onsubmit=e=>{e.preventDefault();const next=readForm();
    saveToolSettings('RSL26',{universe,n:next.n,rrgExit:next.rrgExit,rankTop:next.rankTop,confirmWeeks:next.confirmWeeks,rsExit:next.rsExit?1:0,trail:next.trail,trailLock:next.trailLock,ranking:next.ranking,maSkip:next.maSkip?1:0,topX:next.topX,paramMode:'FEST'});
    ctx.go(buildRslScan(universe,next));
  };
  btBtn.onclick=()=>{
    const next=readForm();
    saveToolSettings('RSL26',{universe,n:next.n,rrgExit:next.rrgExit,rankTop:next.rankTop,confirmWeeks:next.confirmWeeks,rsExit:next.rsExit?1:0,trail:next.trail,trailLock:next.trailLock,ranking:next.ranking,maSkip:next.maSkip?1:0,topX:next.topX,paramMode:'FEST'});
    ctx.go(buildRslBt(universe,next));
  };
  ctx.el.append(form);
  ctx.el.append(exitInfoPanel(d.rules));
  if(d.bookAction) ctx.el.append(note(d.bookAction.ok?`✓ ${d.bookAction.message}`:`⚠ ${d.bookAction.message}`));
  ctx.el.append(collapsible('scan-info',t('ℹ Formel, Empfehlung & Bedienung'),[note(d.recommendation||''),note(d.formula||''),note(t('Der Backtest startet nicht automatisch — dazu „Zum Backtest“ oder den Befehl RSLBT. Parameter (Entry, Exit, Rangzeilen Top X) als Profil speichern und hier wieder laden. Kaufdatum/Verkaufdatum: UTC-Kalendertag (YYYY-MM-DD). Live-Exits unabhängig vom Kaufdatum. RSL26 RESET setzt die Einstellungen zurück, Profile bleiben.'))]));

  // Holdings + ranking Kauf/Verkauf: mutate the book and refresh this block only (no full RSL/backtest reload).
  // Holdings + ranking Kauf/Verkauf: mutate the book and refresh this block only (no full RSL/backtest reload).
  let paintRankRef=null; // Rangliste-Markierungen (im Depot / KAUF) nach Holdings-Änderung neu zeichnen
  const holdingsHost=html('<div data-holdings></div>');
  ctx.el.append(holdingsHost);
  const today=new Date().toISOString().slice(0,10);
  const curSym=c=>c==='EUR'?'€':c==='USD'?'$':c;
  const money2=(v,c)=>Number.isFinite(v)?`${v.toLocaleString(locale(),{minimumFractionDigits:2,maximumFractionDigits:2})} ${curSym(c)}`:'—';
  const pnlColor=v=>!Number.isFinite(v)?'inherit':v>0?'var(--up)':v<0?'var(--down)':'inherit';
  const pnlCols=(kind)=>[
    ...(kind==='open'?[{key:'_px',label:t('Kurs'),fmt:(_,r)=>{const x=pnlRow(r);return x.price!=null?px(x.price):'—';}},
      {key:'_val',label:t('Wert'),html:true,fmt:(_,r)=>{const x=pnlRow(r),q=Number(r.qty);return x.price!=null&&q>0?`<span title="${esc(t('Kurs × Stück · Einsatz {cost} (Kaufkurs × Stück + Gebühr)',{cost:money2(x.cost,x.cur)}))}">${money2(x.price*q,x.cur)}</span>`:'—';}}]:[]),
    {key:'_pp',label:'P&L %',html:true,fmt:(_,r)=>{const x=pnlRow(r);return x.pnlPct!=null?`<span data-pnl-pct style="color:${pnlColor(x.pnlPct)}" title="${esc(kind==='open'?t('Kursrendite letzter Schluss vs. Kaufkurs, ohne Gebühren'):t('Kursrendite Verkaufskurs vs. Kaufkurs, ohne Gebühren'))}">${num(x.pnlPct,2)}${pctSign()}</span>`:'—';}},
    {key:'_pa',label:kind==='open'?t('P&L\nunreal.'):t('P&L\nreal.'),html:true,fmt:(_,r)=>{const x=pnlRow(r);return x.pnlAbs!=null?`<span style="color:${pnlColor(x.pnlAbs)}" title="${esc(t('(Kurs − Kaufkurs) × Stück − {n} × Gebühr 1 {cur}',{n:x.fees,cur:curSym(x.cur)}))}${x.pnlAbsPct!=null?` · ${esc(t('{p} % auf Einsatz inkl. Gebühr',{p:num(x.pnlAbsPct,2)}))}`:''}">${money2(x.pnlAbs,x.cur)}</span>`:`<span class="hint" style="margin:0" title="${esc(t('Stückzahl oder Kaufkurs fehlt'))}">—</span>`;}},
    {key:'_d',label:t('Tage'),fmt:(_,r)=>{const x=pnlRow(r);return x.days!=null?String(x.days):'—';}},
  ];
  // Summenzeile(n) unter den offenen Positionen, je Währung: Wert, P&L % auf Einsatz (inkl. Kaufgebühr), P&L unreal.
  const addOpenSumRows=(tbl,list)=>{
    const ths=[...tbl.querySelectorAll('thead th')].map(th=>th.textContent);
    const lab=s=>t(s).replace(/\n/g,''); // header text as shown (language of SETTINGS, line breaks dropped)
    const iVal=ths.indexOf(lab('Wert')),iPct=ths.indexOf(lab('P&L %')),iAbs=ths.indexOf(lab('P&L\nunreal.'));
    if(iVal<0||iPct<0||iAbs<0) return;
    const by={};
    for(const p of list){const x=pnlRow(p),q=Number(p.qty);if(x.price==null||!(q>0)||x.cost==null||x.pnlAbs==null)continue;
      const s=by[x.cur]||(by[x.cur]={value:0,cost:0,pnl:0,n:0});s.value+=x.price*q;s.cost+=x.cost;s.pnl+=x.pnlAbs;s.n++;}
    const tf=document.createElement('tfoot');
    for(const [c,sm] of Object.entries(by)){
      const pct=sm.cost?sm.pnl/sm.cost*100:null;
      const cells=ths.map(()=>'<td></td>');
      cells[1]=`<td class="l"><b>${esc(t('Summe'))}${Object.keys(by).length>1?' '+c:''}</b></td>`;
      cells[iVal]=`<td><b title="${esc(t('Einsatz {cost} ({n} Positionen, Kaufkurs × Stück + Gebühr)',{cost:money2(sm.cost,c),n:sm.n}))}">${money2(sm.value,c)}</b></td>`;
      cells[iPct]=`<td><b data-pnl-sum-pct style="color:${pnlColor(pct)}" title="${esc(t('P&L unrealisiert / Einsatz inkl. Kaufgebühr'))}">${pct!=null?num(pct,2)+pctSign():'—'}</b></td>`;
      cells[iAbs]=`<td><b data-pnl-sum style="color:${pnlColor(sm.pnl)}">${money2(sm.pnl,c)}</b></td>`;
      const tr=document.createElement('tr');tr.innerHTML=cells.join('');tf.append(tr);
    }
    if(tf.children.length) tbl.append(tf);
  };
  const pnlSummary=(list,label)=>{
    const tot=pnlTotals(list);
    const parts=tot.currencies.map(c=>{const v=tot.byCur[c];return `${c}: ${t('realisiert {r} · unrealisiert {u} · gesamt {g}',{r:money2(v.realized,c),u:money2(v.unrealized,c),g:money2(v.total,c)})}`;});
    const el=html('<div class="rsl-pnl-sum" data-rsl-pnl-sum style="margin:4px 0;padding:4px 8px;border-left:3px solid #ffa028"></div>');
    const h=document.createElement('div');h.style.fontWeight='600';h.textContent=`P&L ${label}: ${parts.length?parts.join(' | '):t('keine Daten')}`;el.append(h);
    const sub=document.createElement('div');sub.className='hint';sub.style.margin='2px 0';
    sub.textContent=`${t('{o} offen · {c} geschlossen · Trefferquote {w} ({wins}/{c})',{o:tot.open,c:tot.closed,w:tot.winRate!=null?tot.winRate.toFixed(0)+pctSign():'—',wins:tot.wins})}${tot.missing?` · ${t('{n} ohne Stück/Kaufkurs nicht in den Summen',{n:tot.missing})}`:''} · ${t('Gebühr 1 je Order (Kauf + Verkauf; offen nur Kauf). Gemischte Währungen werden getrennt summiert.')}`;
    el.append(sub);return el;
  };
  const paintHoldings=(bundle, flash)=>{
    const posAll=bundle.positions||[];
    const soldAll=bundle.sold||[];
    // Universe-Filter: 'TAB' = aktiver Reiter (Standard), 'ALL' = alle, sonst SPX/NDX/DAX. Merkt sich die Wahl in localStorage.
    let fMode='TAB';try{fMode=localStorage.getItem(HOLD_FILTER_KEY)||'TAB';}catch{}
    const uniList=bundle.universeCounts?.list||SCAN_UNIS;
    if(fMode!=='TAB'&&fMode!=='ALL'&&!uniList.includes(fMode)) fMode='TAB';
    const fUni=fMode==='TAB'?universe:fMode;
    const uOf=p=>p.universe||'SPX';
    const match=p=>fUni==='ALL'||uOf(p)===fUni;
    const pos=posAll.filter(match);
    const soldF=soldAll.filter(match);
    const sold=soldF.slice(0,15);
    const cOpen=bundle.universeCounts?.open||{}, cClosed=bundle.universeCounts?.closed||{};
    for(const p of posAll) if(!bundle.universeCounts) cOpen[uOf(p)]=(cOpen[uOf(p)]||0)+1;
    for(const p of soldAll) if(!bundle.universeCounts) cClosed[uOf(p)]=(cClosed[uOf(p)]||0)+1;
    const sum=o=>Object.values(o).reduce((a,b)=>a+(+b||0),0);
    holdingsHost.replaceChildren();
    if(flash) holdingsHost.append(note(flash));
    const fBar=html('<div class="rsl-uni-filter" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:6px 0"></div>');
    const fLab=document.createElement('strong');fLab.textContent=t('Universum:');fBar.append(fLab);
    const opts=[['TAB',t('Aktiver Reiter ({u})',{u:universe}),cOpen[universe]||0,cClosed[universe]||0],['ALL',t('Alle'),sum(cOpen),sum(cClosed)],...uniList.map(u=>[u,u==='NDX'?'Nasdaq 100':u==='SXXP'?'STOXX 600':'',cOpen[u]||0,cClosed[u]||0])];
    for(const [k,lab,o,c] of opts){
      const b=document.createElement('button');b.type='button';b.dataset.uniFilter=k;
      b.innerHTML=`${UNI_COLORS[k]?uniBadge(k,{small:true}):''}${esc(lab)} <span class="hint" style="margin:0">${esc(t('{o} offen · {c} geschl.',{o,c}))}</span>`;
      b.title=t('Filtert offene und geschlossene Positionen nach Kauf-Universum (keine neue Abfrage).');
      if(k===fMode){b.style.outline='2px solid #ffa028';b.setAttribute('aria-pressed','true');}
      b.onclick=()=>{try{localStorage.setItem(HOLD_FILTER_KEY,k);}catch{}paintHoldings(bundle);};
      fBar.append(b);
    }
    holdingsHost.append(sect(`${t('Holdings (offene Positionen) ({n} von {all} offen',{n:pos.length,all:posAll.length})}${fUni==='ALL'?'':` · Filter ${fUni}`})`),
      basisBar(d,async k=>{try{await savePrefs({rslBasis:k});}catch{} ctx.go(`RSL26 ${universe}`);}),fBar,
      collapsible('holdings-info',t('ℹ Hinweise zu Holdings & Exit-Signalen'),[...(trailNum(cur.trail)>0?[note(t('Trailing-Stop {trail} %: Hoch = max(Kaufkurs, Wochenschlüsse seit Kaufdatum, inkl. laufender Woche). Exit-Hinweis, sobald der Wochenschluss ≤ Stop. Nach einem Verkauf, bei dem der Stop ausgelöst war, ist der Titel {lock} Wochen gesperrt (Rangliste „gesperrt bis“, kein Kauf-Kandidat; aus den Kursen ermittelt).',{trail:trailNum(cur.trail),lock:lockNum(cur.trailLock)}))]:[]),
      note(t('Exit-Signale nur für offene Positionen, unabhängig vom Kaufdatum (aktuelle Kriterien: RRG-Schwächephase, Rank, Rank-Schutz, RS-Exit RSL26 < Bench, Trailing-Stop). „offen seit …“ = Beginn der noch aktiven Schwächephase nach Leading→Weakening/Lagging; entfällt bei Improving/Leading. RANK: Exit erst bei Rank > RANKTOP in der Schwächephase. Rank-Schutz verhindert nur RRG-Exits, nicht RS-Exit oder Trailing-Stop. Kaufdatum bleibt gespeichert/angezeigt, unterdrückt aber kein Exit. Spalte „Exit?“ steht vorn; Grund im Tooltip und unter „Exit-Hinweis“. Befehle: RSL26 KAUF/EDIT/VERKAUF/LOESCHEN/HOLDINGS'))]));
    const addForm=html(`<form style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:6px 0">
    <input name="symbol" placeholder="Symbol" required style="width:80px">${uniSel(universe)}
    <label>${esc(t('Kauf'))} <input name="buyDate" type="date" value="${today}"></label>
    <input name="buyPrice" placeholder="${esc(t('Preis'))}" inputmode="decimal" style="width:70px">${curSel(universe)}<input name="qty" placeholder="${esc(t('Stück'))}" inputmode="decimal" title="${esc(t('Stückzahl, Bruchstücke erlaubt (z. B. 3,25 oder 3.25)'))}" style="width:70px">
    <input name="note" placeholder="${esc(t('Notiz'))}" style="width:140px"><button type="submit">${esc(t('Hinzufügen'))}</button></form>`);
    curFollowsUni(addForm);
    addForm.onsubmit=e=>{e.preventDefault();post({action:'ADD',...Object.fromEntries(new FormData(addForm))});};
    holdingsHost.append(addForm);
    // Einlage je Universum: Konto des echten Depots (Cash = Einlage − Käufe − Gebühren + Verkaufserlöse, Zinseszins);
    // Grundlage der Kauf-Beträge (je Kauf min(Equity / N, Cash)), wie in den RSL-Alarmen
    const dU=fUni==='ALL'?universe:fUni, dCur=UNI_CUR[dU]||'USD', dep=bundle.deposits?.[dU];
    const acct=rslAccount([...posAll,...soldAll],{deposit:dep,fee:Number(cur.fee??1),universe:dU});
    const acctTxt=acct?t('Cash {cash} · Equity {eq} · je Kauf max. Equity / {n} = {cap}',{cash:money2(acct.cash,dCur),eq:money2(acct.equity,dCur),n:cur.n,cap:money2(acct.equity/(Number(cur.n)||5),dCur)})+(acct.missing.length?` · ${t('ohne Stück/Kurs nicht gezählt: {list}',{list:acct.missing.join(', ')})}`:'')
      :t('Ohne Einlage keine Kauf-Beträge in den Alarmen. Cash = Einlage − Käufe − Gebühren + Verkaufserlöse.');
    const depForm=html(`<form data-deposit style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:6px 0">
      <label title="${esc(t('Startgeld des echten Depots für {u} in {cur}. Gewinne und Verluste aus Käufen und Verkäufen wirken darauf (Zinseszins).',{u:dU,cur:dCur}))}">${esc(t('Einlage {u}',{u:dU}))} <input name="amount" inputmode="decimal" value="${dep!=null?(lang()==='de'?String(dep).replace('.',','):String(dep)):''}" placeholder="${esc(dCur)}" style="width:90px"></label>
      <span>${esc(dCur)}</span><button type="submit">${esc(t('Speichern'))}</button><span class="hint" data-account style="margin:0">${esc(acctTxt)}</span></form>`);
    depForm.onsubmit=e=>{e.preventDefault();post({action:'DEPOSIT',universe:dU,amount:new FormData(depForm).get('amount')});};
    holdingsHost.append(depForm);
    if(pos.length) {
      const posTable=table(pos,[
        {key:'exitSignal',label:'Exit?',html:true,fmt:(v,r)=>r.signalPending?`<span title="${esc(r.exitHint||'')}">—</span>`:v?`<b style="color:var(--down)" title="${esc(r.exitHint||t('Exit-Signal'))}">${esc(t('JA'))}</b>`:`<span title="${esc(r.exitHint||t('kein Exit-Signal'))}">—</span>`},
        col('symbol','Ticker'),
        {key:'_spark',label:t('30 Tage'),html:true,sort:false,fmt:(_,r)=>{const cmd=holdingsGpCommand(r.symbol,posAll);return `<span data-h-spark="${esc(r.symbol)}" data-h-go="${esc(cmd)}" style="cursor:pointer;display:inline-block;min-width:80px;min-height:16px" title="${esc(t('30 Tage (Tagesschlüsse) · Klick: {cmd}',{cmd}))}">${sparkSvg(r._spark)}</span>`;}},
        uniCol,maCol,col('buyDate',t('Kauf-\ndatum')),
        col('buyPrice',t('Kauf-\nkurs'),px),col('qty',t('Stück'),fmtQty),...pnlCols('open'),{...col('note',t('Notiz')),short:20},
        ...rslHoldCols(d),
        ...rrgCols(),
        exitCol,
        ...(trailNum(cur.trail)>0?[
          {...col('trailPeak',t('Hoch\n(Wo.-Schl.)'),v=>fmt(v,2)),title:t('Höchster Wochenschluss seit Kauf (mind. Kaufkurs), nicht Intraday-Hoch')},
          col('trailStop',`Stop\n−${trailNum(cur.trail)} %`,v=>fmt(v,2)),
          {key:'trailDistPct',label:t('Fallhöhe\nbis Stop'),html:true,fmt:(v,r)=>Number.isFinite(v)?`<span style="color:${r.trailHit?'#ff5555':(v<5?'#ffa028':'inherit')}" title="${esc(r.trailNote||t('(Wochenschluss − Stop) / Wochenschluss · Wochenschluss {c} · Hoch (Wochenschluss) am {d}',{c:fmt(r.trailClose,2),d:r.trailPeakDate||'—'}))}">${num(v,2)}${pctSign()}${r.trailNote?' *':''}</span>`:'—'},
        ]:[]),
        {key:'_v',label:'',html:true,left:true,fmt:(_,r)=>{const cmd=holdingsGpCommand(r.symbol,posAll);return `<span class="ibtns">${iconBtn('data-h-edit',r.id,'✎',t('Bearbeiten'))}${iconBtn('data-h-sell',r.id,'⏏',t('Verkaufen (auch Teilverkauf)'))}${iconBtn('data-h-del',r.id,'✕',t('Löschen'),'del')}</span>`;}},
      ]);
      const byId=new Map(pos.map(p=>[p.id,p]));
      // 30-Tage-Linien nachladen (Yahoo spark über /api/fn/board, max. 120 Symbole), Tabelle steht schon
      const sparkSyms=[...new Set(pos.map(p=>p.symbol).filter(Boolean))];
      if(sparkSyms.length) api.fn('board',{symbols:sparkSyms.join(',')}).then(({rows})=>{
        if(!ctx.live()) return;
        for(const p of pos) p._spark=rows?.[p.symbol]?.spark; // bleibt beim Sortieren der Tabelle erhalten
        for(const el of posTable.querySelectorAll('[data-h-spark]')) el.innerHTML=sparkSvg(rows?.[el.dataset.hSpark]?.spark);
      }).catch(()=>{});
      const editBox=html('<div></div>');
      posTable.addEventListener('click',e=>{
        const go=e.target.closest('[data-h-go]');
        if(go){e.stopImmediatePropagation();ctx.go(go.dataset.hGo);return;}
        const b=e.target.closest('button[data-h-edit],button[data-h-sell],button[data-h-del]');
        if(!b) return;
        e.stopImmediatePropagation();
        const id=b.dataset.hEdit||b.dataset.hSell||b.dataset.hDel;const p=byId.get(id);if(!p)return;
        if(b.dataset.hDel){ if(confirm(t('{s} ({u}) endgültig löschen? Keine Historie.',{s:p.symbol,u:p.universe}))) post({action:'DELETE',id}); return; }
        if(b.dataset.hSell){
          const f=html(`<form style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:6px 0"><b>${esc(t('Verkaufen {s} ({u})',{s:p.symbol,u:p.universe}))}</b>
            <label>${esc(t('Datum'))} <input name="sellDate" type="date" value="${today}"></label><input name="sellPrice" placeholder="${esc(t('Verkaufskurs'))}" inputmode="decimal" style="width:90px">${curSel(p.universe)}
            <input name="sellQty" placeholder="${esc(t('Stück (leer = alle{q})',{q:p.qty!=null?' '+fmtQty(p.qty):''}))}" inputmode="decimal" title="${esc(t('Teilverkauf: Stückzahl (Bruchstücke erlaubt, z. B. 1,5). Leer = ganze Position.'))}" style="width:150px">
            <button type="submit">${esc(t('Verkaufen'))}</button><button type="button" data-cancel>${esc(t('Abbrechen'))}</button></form>`);
          f.onsubmit=ev=>{ev.preventDefault();post({action:'SELL',id,...Object.fromEntries(new FormData(f))});};
          f.querySelector('[data-cancel]').onclick=()=>editBox.replaceChildren();
          editBox.replaceChildren(f);return;
        }
        const f=html(`<form style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:6px 0"><b>${esc(t('Bearbeiten {s}',{s:p.symbol}))}</b>${uniSel(p.universe)}
          <label>${esc(t('Kauf'))} <input name="buyDate" type="date" value="${esc(p.buyDate||today)}"></label>
          <input name="buyPrice" placeholder="${esc(t('Preis'))}" inputmode="decimal" value="${p.buyPrice??''}" style="width:70px">${curSel(p.universe)}<input name="qty" placeholder="${esc(t('Stück'))}" inputmode="decimal" title="${esc(t('Bruchstücke erlaubt (Komma oder Punkt)'))}" value="${p.qty!=null?(lang()==='de'?String(p.qty).replace('.',','):String(p.qty)):''}" style="width:70px">
          <input name="note" placeholder="${esc(t('Notiz'))}" value="${esc(p.note||'')}" style="width:140px"><button type="submit">${esc(t('Speichern'))}</button><button type="button" data-cancel>${esc(t('Abbrechen'))}</button></form>`);
        curFollowsUni(f);
        f.onsubmit=ev=>{ev.preventDefault();post({action:'EDIT',id,...Object.fromEntries(new FormData(f))});};
        f.querySelector('[data-cancel]').onclick=()=>editBox.replaceChildren();
        editBox.replaceChildren(f);
      },true);
      const bl=benchLine(pos,d);
      addOpenSumRows(posTable,pos);
      holdingsHost.append(...(bl?[bl]:[]),posTable,editBox);
      if(trailNum(cur.trail)>0) holdingsHost.append(note(t('ℹ Trailing-Stop: Referenz ist der höchste Wochenschluss seit Kauf (meist Freitagsschluss, laufende Woche mit letztem Schlusskurs, mindestens Kaufkurs), nicht das Handelshoch (Intraday-Hoch). Stop = Hoch × (1 − {trail} %). Ausgelöst, wenn ein Wochenschluss ≤ Stop; Ausführung Montag-Open, kein Intraday-Stop. „Fallhöhe bis Stop“ = wie viel % der Kurs bis zum Stop noch fallen darf (max. {trail} %, negativ = unter Stop). Wie im Backtest.',{trail:trailNum(cur.trail)})));
    } else {
      holdingsHost.append(note(posAll.length?t('Keine offenen Positionen im Universum {u} (insgesamt {n} offen, Filter „Alle“ zeigt sie).',{u:fUni,n:posAll.length}):t('Noch keine offenen Positionen. Oben hinzufügen, Kauf-Button in der Rangliste oder RSL26 KAUF TICKER.')));
    }
    if(sold.length) {
      const soldTable=table(sold,[col('symbol','Ticker'),uniCol,col('buyDate',t('Kauf')),col('closedDate',t('Verkauf')),col('buyPrice',t('Kauf-\nkurs'),px),col('sellPrice',t('Verkaufs-\nkurs'),px),col('qty',t('Stück'),fmtQty),...pnlCols('closed'),{...col('note',t('Notiz')),short:20},
        {key:'_c',label:'',html:true,left:true,fmt:(_,r)=>{const cmd=closedGpCommand(r);return `<span class="ibtns">${iconBtn('data-c-go',cmd,'GP',t('Chart mit Kauf und Verkauf: {cmd}',{cmd}),'txt')}${iconBtn('data-c-re',r.id,'↺',t('Wieder öffnen'))}${iconBtn('data-c-del',r.id,'✕',t('Löschen'),'del')}</span>`;}}]);
      soldTable.addEventListener('click',e=>{
        const go=e.target.closest('button[data-c-go]');
        if(go){e.stopImmediatePropagation();ctx.go(go.dataset.cGo);return;}
        const b=e.target.closest('button[data-c-re],button[data-c-del]');if(!b)return;
        e.stopImmediatePropagation();
        if(b.dataset.cRe) return post({action:'REOPEN',id:b.dataset.cRe});
        if(confirm(t('Geschlossene Position endgültig löschen?'))) post({action:'DELETE',id:b.dataset.cDel});
      },true);
      holdingsHost.append(collapsible('closed',`${t('Geschlossene Positionen')} (${soldF.length}${fUni==='ALL'?'':` · ${fUni}`}${soldF.length>sold.length?`, ${t('neueste {n} gezeigt',{n:sold.length})}`:''})`,[soldTable]));
    }
    if(pos.length||soldF.length) holdingsHost.append(pnlSummary([...pos,...soldF],fUni==='ALL'?t('Alle'):fUni));
    holdingsHost.append(equitySection(fUni,posAll));
  };
  // Equity-Kurve der echten Trades vs. Benchmark: lädt erst beim Aufklappen (GET /api/fn/rslpnl, nur lesen).
  const equitySection=(fUni,openPos=[])=>{
    const benchOpts=['^GSPC','^NDX','^GDAXI','^STOXX'];
    const body=html('<div data-rsl-equity></div>');
    const det=collapsible('equity',`📈 ${t('Equity der Holdings vs. Benchmark')} (${fUni==='ALL'?t('Alle'):fUni})`,[body]);
    let loaded=false, chart=null;
    const load=async(bench)=>{
      body.replaceChildren(note(t('Lade Equity…')));
      try{
        // aktuelle Kurse wie in der Tabelle, damit der letzte Punkt der Kurve zur Summe der Holdings passt
        const pxNow=openPos.map(p=>[p.symbol,pnlRow(p).price]).filter(([,v])=>v>0).map(([k,v])=>`${k}:${v}`).join(',');
        const r=await api.fn('rslpnl',{filter:fUni,bench:bench||undefined,px:pxNow||undefined});
        if(!ctx.live())return;
        body.replaceChildren();
        const bar=html('<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:4px 0"></div>');
        const lab=document.createElement('label');lab.textContent='Benchmark ';const sel=document.createElement('select');sel.name='eqBench';
        for(const b of benchOpts){const o=document.createElement('option');o.value=b;o.textContent=b;if(b===r.bench)o.selected=true;sel.append(o);}
        sel.onchange=()=>load(sel.value);lab.append(sel);bar.append(lab);
        const info=document.createElement('span');info.className='hint';info.style.margin='0';info.title=r.method||'';
        info.textContent=r.points?.length?t('{n} Trades · Währung {cur} · Equity {eq} = Wert offen {mv} + realisiert {real} · Einsatz offen {dep} · P&L {pnl} vs. Benchmark {bp} · ⓘ Methode (Tooltip)',{n:r.trades,cur:r.reportCur,eq:money2(r.last.equity,r.reportCur),mv:money2(r.last.marketValue,r.reportCur),real:money2(r.last.realized,r.reportCur),dep:money2(r.last.deposits,r.reportCur),pnl:money2(r.pnl,r.reportCur),bp:money2(r.benchPnl,r.reportCur)}):(r.note||t('Keine Daten.'));
        bar.append(info);body.append(bar);
        if(r.points?.length){
          const host=html('<div data-rsl-equity-chart></div>');body.append(host);
          chart?.remove();
          // Einsatz = flows: P&L-Balken ziehen Käufe/Verkäufe (Änderung des Einsatzes) ab (gleiche Logik wie r.pnl).
          chart=equityChart(host,[
            {title:`Holdings (${r.reportCur})`,color:'#ffa028',data:r.points.map(p=>({time:p.date,value:p.equity}))},
            {title:t('{b} gleiche Cashflows',{b:r.bench}),color:'#63a9ff',data:r.points.map(p=>({time:p.date,value:p.bench}))},
            {title:t('Einsatz offene Positionen'),color:'#777',flows:true,data:r.points.map(p=>({time:p.date,value:p.deposits}))},
          ],{storeKey:'rsl26-holdings',cur:curSym(r.reportCur)});
          ctx.onCleanup(()=>chart?.remove());
        }
        const notes=[r.method,r.fxNote,r.skipped?.length?`${t('Nicht enthalten:')} ${r.skipped.map(x=>`${x.symbol} (${x.reason})`).join(', ')}`:null,r.errors?.length?`${t('Datenfehler:')} ${r.errors.map(e=>e.ticker).join(', ')}`:null].filter(Boolean);
        for(const n of notes) body.append(note(n));
      }catch(e){body.replaceChildren(note(t('Equity nicht verfügbar: {msg}',{msg:e.message})));}
    };
    det.addEventListener('toggle',()=>{if(det.open&&!loaded){loaded=true;load();}});
    if(det.open){loaded=true;queueMicrotask(()=>load());}
    return det;
  };
  // HDAX/STOXX 600: Kurse im Buch in EUR; Preis in Landeswährung rechnet der Server zum Devisenkurs des Tages um
  const curSel=(u)=>`<select name="priceCur" data-price-cur title="${esc(t('Währung des eingegebenen Preises. HDAX und STOXX 600 rechnen in EUR; ein Preis in Landeswährung (CHF, GBp, SEK …) wird zum Devisenkurs des Tages in EUR umgerechnet.'))}"${canonUni(u)==='HDAX'||canonUni(u)==='SXXP'?'':' hidden'}><option value="EUR">EUR</option><option value="LOCAL">${esc(t('Landeswährung'))}</option></select>`;
  const curFollowsUni=(f)=>{const us=f.querySelector('select[name="universe"]'),cs=f.querySelector('[data-price-cur]');if(us&&cs)us.addEventListener('change',()=>{const eu=us.value==='HDAX'||us.value==='SXXP';cs.hidden=!eu;if(!eu)cs.value='EUR';});};
  const uniSel=(val)=>`<select name="universe">${SCAN_UNIS.map(u=>`<option value="${u}"${u===canonUni(val)?' selected':''}>${TAB_LABELS[u]}</option>`).join('')}</select>`;
  const refreshHoldings=async(msg)=>{
    try{
      const ranks=(d.rows||d.rowsAll||[]).map(r=>`${r.ticker}:${r.rank}`).filter(x=>!x.endsWith(':undefined')&&!x.endsWith(':null')).join(',');
      // Fr-Schluss: die Exit-Prüfung braucht die Ränge am Freitagsschluss, nicht die aktuellen der Rangliste
      const friRanks=(d.rows||d.rowsAll||[]).filter(r=>Number.isFinite(r.friRank)).map(r=>`${r.ticker}:${r.friRank}`).join(',');
      const fresh=await api.fn('rsl26',{universe,years:cur.years,n:cur.n,rrgExit:cur.rrgExit,rankTop:cur.rankTop,confirmWeeks:cur.confirmWeeks,rsExit:cur.rsExit?1:0,trail:cur.trail||undefined,trailLock:cur.trailLock,ranking:cur.ranking,maSkip:cur.maSkip?1:0,watch:1,bookOnly:1,ranks:ranks||undefined,friRanks:d.basis==='FRI'&&friRanks||undefined,basis:d.basis==='FRI'?'FRI':'LIVE',rankLive:1});
      if(!ctx.live())return;
      d.positions=fresh.positions;
      d.sold=fresh.sold;
      d.deposits=fresh.deposits;
      d.book=fresh.book;
      d.bookAction=fresh.bookAction;
      d.trailLocks=fresh.trailLocks||[];
      paintHoldings(fresh, msg||(fresh.bookAction?.message?`✓ ${fresh.bookAction.message}`:undefined));
      paintRankRef?.(fresh.positions);
    }catch(e){alert(t('Aktualisieren fehlgeschlagen: {msg}',{msg:e.message}));}
  };
  const post=async(body)=>{
    try{
      const r=await api.post('/api/rsl-watch',body);
      if(!r.ok){alert(r.message||t('Aktion fehlgeschlagen'));return;}
      await refreshHoldings(`✓ ${r.message}`);
    }catch(e){alert(t('Fehler: {msg}',{msg:e.message}));}
  };
  paintHoldings(d, rslFlash); rslFlash=null;

  // RSL ranking list: Top X rows (Rangzeilen im Kopf der Rangliste), entkoppelt von Positionen (Ziel N).
  // Markiert gehaltene Titel (im Depot) und — bei freien Slots — die nächsten Kauf-Kandidaten aus Rang 1…N (nur Markierung, kein Kauf).
  const rankHost=html('<div data-rsl-rank></div>');
  ctx.el.append(rankHost);
  let topX=topXVal(cur.topX);
  const allRows=d.rows||[];
  // EDGAR-M&A-Prüfung dieses Scans: Holdings ∪ Top max(N+10, X≤50). Größeres X wirkt auf die Prüfung erst beim nächsten Aktualisieren.
  const maChecked=Math.max((Number(d.n)||Number(cur.n)||5)+10, Math.min(topXVal(d.topX??cur.topX),50));
  let lastPositions=d.positions||[];
  const TOPX_PRESETS=[10,25,50,100];
  const topXControl=()=>{
    const wrap=document.createElement('span');wrap.dataset.rslTopx='1';
    wrap.style.cssText='display:inline-flex;gap:4px;align-items:center;margin-left:10px;font-weight:400;font-size:12px';
    const lab=document.createElement('label');lab.textContent=t('Rangzeilen ');
    lab.title=t('Top X: so viele Zeilen der Rangliste werden gezeigt (Standard 25, 1–500). Nur Darstellung, unabhängig von Positionen (Ziel N); ändert keine Signale. Gespeichert wie bisher (Einstellungen/Profile), Befehl TOPX=…');
    const inp=document.createElement('input');inp.type='number';inp.name='topX';inp.min='1';inp.max='500';inp.value=String(topX);inp.style.width='55px';inp.title=lab.title;
    lab.append(inp);wrap.append(lab);
    for(const v of TOPX_PRESETS){
      const b=document.createElement('button');b.type='button';b.textContent=String(v);b.dataset.topx=String(v);
      b.style.cssText=`padding:0 5px;font-size:11px;${v===topX?'font-weight:700;outline:1px solid var(--amber,#f90)':''}`;
      b.title=t('{n} Zeilen zeigen',{n:v});b.onclick=()=>setTopX(v);wrap.append(b);
    }
    inp.onchange=()=>setTopX(inp.value);
    inp.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();setTopX(inp.value);}};
    if(Math.min(topX,50)>maChecked){const h=document.createElement('span');h.className='hint';h.style.margin='0';h.textContent=t('M&A-Prüfung (EDGAR) bis Rang {a} – „Aktualisieren“ prüft bis Rang {b}',{a:maChecked,b:Math.min(topX,50)});wrap.append(h);}
    return wrap;
  };
  const setTopX=(v)=>{
    const nx=topXVal(v);
    if(nx===topX){paintRank(lastPositions);return;}
    topX=nx;cur.topX=nx;
    saveToolSettings('RSL26',{universe, n:cur.n, rrgExit:cur.rrgExit, rankTop:cur.rankTop, confirmWeeks:cur.confirmWeeks, rsExit:cur.rsExit?1:0, trail:cur.trail, trailLock:cur.trailLock, ranking:cur.ranking, maSkip:cur.maSkip?1:0, topX:nx, paramMode:'FEST', byUniverse:byUniversePatch(savedGlobal,universe,cur)});
    ctx.setCmd?.(`RSL26 ${universe}`);
    paintRank(lastPositions); // ohne neuen Scan: die Daten enthalten die ganze Rangliste
  };
  const rankOf=new Map((d.rowsAll||allRows).map(r=>[String(r.ticker).toUpperCase(),r.rank]));
  const MARK_HELD='background:rgba(61,123,217,.16)', MARK_BUY='background:rgba(46,204,113,.16)';
  const paintRank=(positions)=>{
    lastPositions=positions||[];
    const rankRows=allRows.slice(0, topX);
    // Rückkauf-Sperre nach Trailing-Exit (Server: verkaufte Positionen, deren Stop bis zum Verkauf ausgelöst war)
    const lockBy=new Map((d.trailLocks||[]).filter(l=>canonUni(l.universe)===universe).map(l=>[String(l.symbol).toUpperCase(),l]));
    // Kauf-Kandidaten nach der Signal-Basis: Fr-Schluss → Rang am Stichtag (wie die Alarme), Aktuell → aktueller Rang
    const slotFri=d.basis==='FRI'&&allRows.some(r=>r.friRank!=null);
    const slotRows=slotFri?allRows.filter(r=>r.friRank!=null).map(r=>({...r,rank:r.friRank})):allRows;
    // Verkaufssignal = Slot wird frei (wie Backtest und Alarme); der verkaufte Titel ist kein Kauf-Kandidat
    const sellHere=(positions||[]).filter(p=>canonUni(p.universe)===universe&&p.exitSignal);
    const heldHere=new Set((positions||[]).filter(p=>canonUni(p.universe)===universe).map(p=>String(p.symbol).toUpperCase()));
    const slots=buySlotCandidates(slotRows, (positions||[]).filter(p=>!sellHere.includes(p)), {n:cur.n, universe, skipMa:!!cur.maSkip, lockedSymbols:[...lockBy.keys(),...sellHere.map(p=>p.symbol)]});
    // Kauf-Beträge aus dem Konto (Einlage), Verkaufserlöse der Signale eingerechnet
    const acctR=rslAccount([...(positions||[]),...(d.sold||[])],{deposit:d.deposits?.[universe],fee:Number(cur.fee??1),universe});
    const planR=acctR?planBuys(slots.candidates.map(c=>{const r=slotRows.find(x=>x.ticker===c.ticker);return {...c,price:slotFri?(r?.friClose??r?.price):r?.price};}),
      {cash:acctR.cash+sellHere.reduce((a,p)=>a+(Number(p.qty)>0&&p.lastClose>0?p.lastClose*Number(p.qty)-Number(cur.fee??1):0),0),equity:acctR.equity,n:cur.n,fee:Number(cur.fee??1),fractional:rslFlag(cur.fractional)}):null;
    const planBy=new Map((planR?.buys||[]).map(b=>[String(b.ticker).toUpperCase(),b]));
    const skipNotes=[...(slots.skipMa&&slots.skippedMa.size?[t('{list} M&A',{list:[...slots.skippedMa].join(', ')})]:[]),
      ...(slots.skippedElsewhere.length?[t('{list} im Depot eines anderen Universums',{list:slots.skippedElsewhere.map(x=>`${x.ticker} (${x.in.join('/')})`).join(', ')})]:[])];
    const winLabel=(skipNotes.length?t('Rang 1…{n}, übersprungen: {list}',{n:slots.windowEnd??slots.n,list:skipNotes.join('; ')}):t('Rang 1…{n}',{n:slots.n}))+(slotFri?` ${t('(Rang am Freitagsschluss)')}`:'');
    const skippedElse=new Set(slots.skippedElsewhere.map(x=>String(x.ticker).toUpperCase()));
    const candBy=new Map(slots.candidates.map(c=>[String(c.ticker).toUpperCase(),c]));
    const slotTip=t('Freier Slot: Holdings {h}/{n} ({u})',{h:slots.held,n:slots.n,u:universe});
    const statusCol={key:'_st',label:'Status',html:true,left:true,fmt:(_,r)=>{
      const tk=String(r.ticker).toUpperCase();
      if(heldHere.has(tk)) return `<span data-rsl-held="${esc(r.ticker)}" title="${esc(t('Im Depot (offene Position {u}) · Rang {r}',{u:universe,r:r.rank}))}" style="display:inline-block;padding:0 5px;border-radius:3px;font-size:11px;font-weight:700;background:#3d7bd9;color:#000">${esc(t('im Depot'))}</span>`;
      const c=candBy.get(tk);
      const other=slots.heldElsewhere.get(tk);
      const lk=lockBy.get(tk);
      if(lk) return `<span data-rsl-locked="${esc(r.ticker)}" title="${esc(t('Rückkauf-Sperre nach Trailing-Exit: verkauft am {sold} (Stop ausgelöst, Wochenschluss {close} ≤ Stop {stop} am {hit}). {lock} Wochen kein Wiederkauf, bis {until}; der nächste Rang rückt nach.',{sold:deDate(lk.sellDate),close:fmt(lk.close,2),stop:fmt(lk.stop,2),hit:deDate(lk.hitDate),lock:cur.trailLock,until:deDate(lk.until)}))}" style="display:inline-block;padding:0 5px;border-radius:3px;font-size:10px;font-weight:600;color:#ffa028;border:1px solid #ffa028">${esc(t('gesperrt bis {d}',{d:deDate(lk.until)}))}</span>`;
      if(slots.skippedMa.has(tk)) return `<span data-rsl-maskip="${esc(r.ticker)}" title="${esc(t('M&A ignorieren ist an: Dieser Titel hat ein M&A-Flag und zählt nicht zum Kauf-Fenster; der nächste Rang ohne M&A rückt nach.'))}" style="display:inline-block;padding:0 5px;border-radius:3px;font-size:10px;font-weight:600;color:#ff7a45;border:1px solid #ff7a45">M&amp;A-Skip</span>${other?` <span style="font-size:10px;color:#9b59d0">Depot ${esc(other.join('/'))}</span>`:''}`;
      const otherTag=other?` <span ${skippedElse.has(tk)?`data-rsl-elsewhere="${esc(r.ticker)}" `:''}title="${esc(skippedElse.has(tk)?t('Im Depot unter {list}: zählt nicht zum {u}-Kauf-Fenster, der nächste Rang rückt nach (kein Doppelkauf).',{list:other.join(', '),u:universe}):t('Im Depot unter {list} (zählt nicht für {u}-Slots)',{list:other.join(', '),u:universe}))}" style="font-size:10px;color:#9b59d0;border:1px solid #9b59d0;border-radius:3px;padding:0 3px">Depot ${esc(other.join('/'))}</span>`:'';
      if(c) return `<span data-rsl-buy="${esc(r.ticker)}" title="${esc(`${slotTip} · ${t('Kauf-Kandidat für Slot {s} (nächster nicht gehaltener Titel aus {w}). Nur Markierung — Kauf manuell.',{s:c.slot,w:winLabel})}${planBy.get(tk)?.qty>0?` · ${t('Betrag: {q} Stk. × {p} = {a}',{q:num(planBy.get(tk).qty,4),p:fmt(planBy.get(tk).price,2),a:money2(planBy.get(tk).amount,UNI_CUR[universe]||'USD')})}`:''}${r.maFlag?' '+t('⚠ M&A-Flag (M&A ignorieren ist aus) — prüfen.'):''}`)}" style="display:inline-block;padding:0 5px;border-radius:3px;font-size:11px;font-weight:700;background:#2ecc71;color:#000">${esc(t('KAUF'))}</span>${otherTag}`;
      return otherTag||'';
    }};
    const rankTable=table(rankRows,[
      col('rank','#',fmt0),col('ticker','Ticker'),statusCol,maCol,col('price',d.eu?'Close €':'Close',px),
      ...(d.eu?[{key:'priceLocal',label:t('Lokal'),html:true,fmt:(v,r)=>r.cur&&r.cur!=='EUR'&&Number.isFinite(v)?`<span title="${esc(t('Letzter Kurs in Handelswährung; Rangliste/Stops rechnen in EUR'))}">${esc(px(v))} ${esc(r.cur)}</span>`:'<span class="hint" style="margin:0">EUR</span>'}]:[]),
      ...(rankingVal(d.ranking)==='MOM52_4'?[{key:'score',label:'Mom\n12-1 %',html:true,fmt:v=>Number.isFinite(v)?`<b title="${esc(t('Rendite Wochenschluss vor 52 Wo. → vor 4 Wo. (Rangkriterium)'))}">${num(100*v,2)}${pctSign()}</b>`:'—'}]
        :rankingVal(d.ranking)==='RSL39'?[{key:'score',label:'RSL39',html:true,fmt:v=>Number.isFinite(v)?`<b title="${esc(t('Wochenschluss / SMA 39 Wochenschlüsse (Rangkriterium)'))}">${fmt(v,4)}</b>`:'—'}]:[]),
      ...(allRows.some(r=>r.friClose!=null)?[{key:'friClose',label:t('Fr-\nSchluss'),fmt:v=>v!=null?px(v):'—',title:(d.basis==='FRI'?t('Schlusskurs am letzten Freitagsschluss{d}; der Rang in der Liste rechnet mit dem aktuellen Kurs, die Kauf-Kandidaten mit dem Rang am Freitagsschluss',{d:d.weekClose?.asOf?` (${deDate(d.weekClose.asOf)})`:''}):t('Schlusskurs am letzten Freitagsschluss{d}, nur zur Orientierung; Rang und Kauf-Kandidaten rechnen mit dem aktuellen Kurs',{d:d.weekClose?.asOf?` (${deDate(d.weekClose.asOf)})`:''}))}]:[]),
      col('rsl',rankingVal(d.ranking)==='RSL26'?t('RSL26\naktuell'):'RSL26\n(RS-Exit)',v=>fmt(v,4)),
      ...(allRows.some(r=>r.friRsl!=null)?[{key:'rslDelta',label:t('Δ RSL26\nWoche'),html:true,fmt:(v,r)=>rslDeltaCell(v,r.friRsl,d,r.friRank!=null?t('Rang am Freitagsschluss {f} → aktuell {r}',{f:r.friRank,r:r.rank}):'')}]:[]),
      col('asOf',t('Stand')),
      {key:'_a',label:'',html:true,left:true,fmt:(_,r)=>{const cmd=holdingsGpCommand(r.ticker,positions||[]);return `<span class="ibtns">${iconBtn('data-rsl-go',cmd,'GP',`Chart: ${cmd}`,'txt')}${iconBtn('data-rsl-go',`${r.ticker} DES`,'DES',t('Beschreibung: {cmd}',{cmd:`${r.ticker} DES`}),'txt')}${iconBtn('data-rsl-kauf',r.ticker,'+',t('Kaufen (Position anlegen)'))}${iconBtn('data-rsl-verk',r.ticker,'⏏',t('Verkaufen'))}</span>`;}},
    ],{onRow:r=>ctx.go(holdingsGpCommand(r.ticker,positions||[]))});
    rankTable.querySelectorAll('tbody tr[data-i]').forEach(tr=>{
      const r=rankRows[+tr.dataset.i];if(!r)return;const tk=String(r.ticker).toUpperCase();
      if(slots.heldSymbols.has(tk)){tr.dataset.rslMark='held';tr.style.cssText+=';'+MARK_HELD;}
      else if(candBy.has(tk)){tr.dataset.rslMark='buy';tr.style.cssText+=';'+MARK_BUY;}
    });
    rankTable.addEventListener('click',e=>{
      const go=e.target.closest('button[data-rsl-go]');
      if(go){e.stopImmediatePropagation();ctx.go(go.dataset.rslGo);return;}
      const k=e.target.closest('button[data-rsl-kauf]');
      const v=e.target.closest('button[data-rsl-verk]');
      if(!k&&!v) return;
      e.stopImmediatePropagation();
      const tk=(k||v).dataset.rslKauf||(k||v).dataset.rslVerk;
      const row=rankRows.find(r=>r.ticker===tk);
      if(k){
        post({action:'ADD',symbol:tk,universe,buyDate:today,buyPrice:row?.price});
        return;
      }
      if(!confirm(t('Verkauf {s} ({u})?',{s:tk,u:universe}))) return;
      post({action:'SELL',symbol:tk,universe,sellDate:today,sellPrice:row?.price});
    },true);
    // Zusammenfassung: Holdings x / N – y freie Slots, Kandidaten, Rang der gehaltenen Titel
    const heldList=[...slots.heldSymbols].map(tk=>{const rk=rankOf.get(tk);return {tk,rk:Number.isFinite(rk)?rk:null};})
      .sort((a,b)=>(a.rk??1e9)-(b.rk??1e9))
      .map(({tk,rk})=>`${tk} #${rk??'—'}${rk==null?' '+t('(nicht gerankt)'):rk>topX?' '+t('(außerhalb Top {x})',{x:topX}):''}`);
    const cand=slots.candidates.map(c=>`${c.ticker} (#${c.rank})${c.rank>topX?' – '+t('außerhalb Top {x}',{x:topX}):''}`);
    const sum=html('<div class="rsl-slots" style="margin:4px 0;padding:4px 8px;border-left:3px solid #2ecc71"></div>');
    const head=document.createElement('div');head.dataset.rslSlots='1';head.style.fontWeight='600';
    head.textContent=`${t(slots.free===1?'Holdings {h} / {n} – {f} freier Slot ({u})':'Holdings {h} / {n} – {f} freie Slots ({u})',{h:slots.held,n:slots.n,f:slots.free,u:universe})}${slots.held>slots.n?' · '+t('mehr Holdings als Ziel N'):''}`;
    sum.append(head);
    const lines=[];
    if(slots.free>0) lines.push(cand.length?t('Kauf-Kandidaten ({w}, nicht gehalten): {list}',{w:winLabel,list:cand.join(', ')}):t('Keine Kauf-Kandidaten in {w}.',{w:winLabel}));
    if(slots.shortfall>0&&cand.length) lines.push(t('{n} Slot(s) bleibt frei: kein weiterer nicht gehaltener Titel in {w}.',{n:slots.shortfall,w:winLabel}));
    lines.push(heldList.length?t('Im Depot ({u}): {list}',{u:universe,list:heldList.join(', ')}):t('Keine offenen {u}-Positionen.',{u:universe}));
    lines.push(cur.maSkip?t('M&A ignorieren: an (M&A-Titel zählen nicht zum Kauf-Fenster; gehaltene M&A-Titel bleiben).'):t('M&A ignorieren: aus (M&A-Titel zählen mit; nur Warnung).'));
    if(lockBy.size) lines.push(t('Rückkauf-Sperre nach Trailing-Exit ({lock} Wo.): {list} – zählen nicht als Kauf-Kandidat.',{lock:cur.trailLock,list:[...lockBy.values()].map(l=>t('{s} bis {d}',{s:l.symbol,d:deDate(l.until)})).join(', ')}));
    lines.push(`${t('Nur Markierung, kein automatischer Kauf.')}${trailNum(cur.trail)>0&&lockNum(cur.trailLock)>0?' '+t('Rückkauf-Sperre: ein Verkauf, bei dem der Trailing-Stop ausgelöst war, sperrt den Titel für die eingestellten Wochen (wie im Backtest).'):''}`);
    for(const ln of lines){const p=document.createElement('div');p.className='hint';p.style.margin='2px 0';p.textContent=ln;sum.append(p);}
    const euNote=d.eu?note(`${universe==='SXXP'?t('STOXX Europe 600: alle Kurse in EUR (Yahoo EURxxx=X, Tagesschluss).'):t('HDAX: Kurse in EUR.')} Benchmark ${UNI_BENCH[universe]}. ${t('Datenreparatur: {list}.',{list:d.eu.repairs?.length?d.eu.repairs.map(r=>`${r.ticker} (${r.fixes}× ${r.types.join('/')})`).join(', '):t('keine nötig')})}${universe==='SXXP'?' '+t('Hinweis: ZEG.L (+353 % 14.11.2023) und ABVX.PA (+510 % 23.07.2025) sind echte, ungeprüfte Kurssprünge — vor einem Kauf prüfen.'):''} ${t('Kaufkurs im Buch in EUR eintragen (Kauf-Button übernimmt den EUR-Kurs).')}${d.coverage?.scanMs!=null?' '+t('Scan {s} s ({c} von {n} aus Cache).',{s:num(d.coverage.scanMs/1000,1),c:d.coverage.fromCache??'?',n:d.coverage.loaded}):''}`):null;
    const rankHead=document.createElement('div');rankHead.dataset.rslRankHead='1';
    rankHead.style.cssText='display:flex;align-items:baseline;flex-wrap:wrap;gap:4px';
    rankHead.append(sect(t('Rangliste (Top {x} von {n} · Ziel N={target})',{x:rankRows.length,n:d.coverage?.ranked??allRows.length,target:slots.n})),topXControl());
    rankHost.replaceChildren(rankHead,sum,rankTable,...(euNote?[euNote]:[]));
  };
  paintRankRef=paintRank;
  paintRank(d.positions);
  if(d.ma?.flagged?.length) ctx.el.append(note(t('M&A-Flag (Holdings ∪ Top max(N+10, X≤50)): ')+d.ma.flagged.join(', ')));
  else if(d.ma) ctx.el.append(note(t('M&A: keine Treffer in Holdings ∪ Top max(N+10, X≤50) (manuell + EDGAR 180d).')));

  // Manual M&A list manager
  const maBox=html('<div style="margin:10px 0;padding:8px;border:1px solid #333;border-radius:4px"></div>');
  maBox.append(note(t('Manuelle Flags immer sichtbar. EDGAR prüft nur Holdings + Top max(N+10, X≤50) (US). data/ma-list.json sync via Seafile; Cache data/cache/ma-edgar.json lokal.')));
  const maForm=html(`<form style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:6px 0">
    <input name="symbol" placeholder="Ticker" required style="width:80px">
    <input name="note" placeholder="${esc(t('Notiz (optional)'))}" style="width:180px">
    <label>${esc(t('Datum'))} <input name="date" type="date" value="${today}"></label>
    <button type="submit">${esc(t('M&A markieren'))}</button></form>`);
  const maReload=async(msg)=>{rslFlash=msg;ctx.go(buildRslScan(universe,cur));};
  maForm.onsubmit=async e=>{
    e.preventDefault();
    const fd=Object.fromEntries(new FormData(maForm));
    try{
      const r=await api.fn('ma',{action:'ADD',symbol:fd.symbol,note:fd.note,date:fd.date});
      await maReload(`✓ ${r.message||t('M&A markiert')}`);
    }catch(err){alert(err.message);}
  };
  maBox.append(maForm);
  let maList={entries:[]};
  try{maList=await api.fn('ma',{action:'LIST'});}catch(_){/* soft */}
  if(maList.entries?.length){
    const maTable=table(maList.entries,[
      col('symbol','Ticker'),{...col('note',t('Notiz')),short:20},col('date',t('Datum')),
      {key:'_x',label:'',html:true,left:true,fmt:(_,r)=>`<button type="button" data-ma-del="${esc(r.symbol)}">${esc(t('Entfernen'))}</button>`},
    ]);
    maTable.addEventListener('click',async e=>{
      const b=e.target.closest('button[data-ma-del]'); if(!b) return;
      e.stopImmediatePropagation();
      try{
        const r=await api.fn('ma',{action:'REMOVE',symbol:b.dataset.maDel});
        await maReload(`✓ ${r.message||t('entfernt')}`);
      }catch(err){alert(err.message);}
    },true);
    maBox.append(maTable);
  } else maBox.append(note(t('Keine manuellen M&A-Einträge.')));
  ctx.el.append(collapsible('ma-list',t('M&A-Liste (manuell, {n} Einträge)',{n:maList.entries?.length||0}),[maBox]));

  if(q.hl) highlightRows(ctx.el,q.hl); // Sprung aus ALERTS: RSL26 SPX HL=MRNA
  diagnostics(ctx,d);
}
const colors={Leading:'#55c989',Weakening:'#e2ba43',Lagging:'#ef6a77',Improving:'#63a9ff'};
function scatter(rows) {
  const points=rows.flatMap(r=>r.trail||[r]), spanX=Math.max(2,...points.map(p=>Math.abs(p.ratio-100)))*1.15,spanY=Math.max(1,...points.map(p=>Math.abs(p.momentum-100)))*1.15;
  const x=v=>300+(v-100)/spanX*250,y=v=>170-(v-100)/spanY*125;
  const trails=rows.map(r=>`<polyline points="${(r.trail||[r]).map(p=>`${x(p.ratio)},${y(p.momentum)}`).join(' ')}" fill="none" stroke="${colors[r.quadrant]}" opacity=".7"/><circle cx="${x(r.ratio)}" cy="${y(r.momentum)}" r="4" fill="${colors[r.quadrant]}"/><text x="${x(r.ratio)+5}" y="${y(r.momentum)-5}" fill="${colors[r.quadrant]}" font-size="11">${esc(r.ticker)}</text>`).join('');
  return html(`<div><svg viewBox="0 0 600 340" role="img" aria-label="Relative rotation graph, SPX benchmark" style="width:100%;max-height:340px;background:var(--chart-bg)"><path d="M50 170H550 M300 30V300" stroke="#888"/><g fill="#aaa" font-size="12"><text x="55" y="30">Improving / Spring</text><text x="370" y="30">Leading / Summer</text><text x="55" y="310">Lagging / Winter</text><text x="365" y="310">Weakening / Autumn</text><text x="255" y="335">RS-Ratio →</text><text x="8" y="160" transform="rotate(-90 8 160)">RS-Momentum →</text><text x="303" y="184">100 / 100</text></g>${trails}</svg></div>`);
}
async function rrg(ctx) {
  const q=keys(ctx.args);
  const saved=await loadToolSettings('RRG',{sector:'',season:'ALL'});
  const sector=q.sector||ctx.args.find(a=>/^XL(K|C|Y|P|E|F|V|I|B|U|RE)$/.test(a))||saved.sector||'';
  const names=['LEADING','WEAKENING','LAGGING','IMPROVING','SUMMER','AUTUMN','WINTER','SPRING','ALL'];
  const season=(q.season||q.quadrant||ctx.args.find(a=>names.includes(a))||saved.season||'ALL').toUpperCase();
  saveToolSettings('RRG',{sector,season});
  const symbols=ctx.args.filter(a=>!a.includes('=') && a!==sector && !names.includes(a)).join(',');
  ctx.el.replaceChildren(note(t('Loading sector / stock rotation against SPX…')));
  const d=await api.fn('rrg',{sector,season,symbols});if(!ctx.live())return;
  const cmd=(s,f)=>`RRG ${symbols||s} ${f}`;
  ctx.el.replaceChildren(sect(`RRG · ${d.mode||t('unavailable')} · ${t('benchmark')} SPX`));
  ctx.el.append(tabs(['ALL','LEADING','WEAKENING','LAGGING','IMPROVING'],season.toUpperCase(),f=>ctx.go(cmd(sector,f))));
  const select=document.createElement('select');select.innerHTML=`<option value="">${esc(t('Sector overview'))}</option>`+(d.sectors||[]).map(s=>`<option value="${esc(s.ticker)}">${esc(s.ticker+' · '+s.name)}</option>`).join('');select.value=sector;select.onchange=()=>ctx.go(`RRG ${select.value} ${season}`);ctx.el.append(select);
  ctx.el.append(note(t('Click a sector row to drill into representative stocks. Filter applies to sectors or stocks. Specific tickers: RRG AAPL MSFT IMPROVING.')),scatter(d.rows||[]),table(d.rows||[],[col('ticker',t('Ticker / sector')),maCol,{...col('name',t('Name')),short:22},col('ratio','RS-Ratio',fmt),col('momentum','RS-Momentum',fmt),qCol('quadrant',t('Quadrant'),qTip()),col('season',t('Season')),col('time',t('As of'))],{onRow:r=>ctx.go(d.mode==='sector ETF proxies'?`RRG ${r.ticker} ${season}`:`${r.ticker} GP`)}),note(d.formula||''));
  diagnostics(ctx,d);
}
async function mput(ctx) {
  const q=keys(ctx.args);
  const saved=await loadToolSettings('MPUT',{universe:'SPX',season:'W2S',ivrMax:30,otm:15});
  const universe=ctx.args.includes('NDX')?'NDX':(ctx.args.includes('SPX')?'SPX':(saved.universe||'SPX'));
  const season=(q.season||ctx.args.find(a=>['W2S','SPRING','OFF'].includes(String(a).toUpperCase()))||saved.season||'W2S').toUpperCase();
  ctx.el.replaceChildren(note(t('Scanne Kursböden, RRG-Saison und 6–12M-Puts (bis ~75 Sekunden)…')));
  const d=await api.fn('mput',{universe,ivrMax:q.ivrmax??saved.ivrMax??30,otm:q.otm??saved.otm??15,season,maxLoss:q.maxloss??saved.maxLoss??'',maxLossPct:q.maxlosspct??saved.maxLossPct??''});if(!ctx.live())return;
  const build=(u,v)=>`MPUT ${u} IVRMAX=${v.ivrMax} OTM=${v.otm} SEASON=${season}`+(v.maxLoss!==''&&v.maxLoss!=null?` MAXLOSS=${v.maxLoss}`:'')+(v.maxLossPct!==''&&v.maxLossPct!=null?` MAXLOSSPCT=${v.maxLossPct}`:'');
  const cur={ivrMax:d.ivrMax,otm:d.otm,maxLoss:d.maxLoss??'',maxLossPct:d.maxLossPct??''};
  ctx.el.replaceChildren(sect(`Married Put · ${d.universeLabel} · ${t('Saison')} ${d.season}`));
  ctx.el.append(tabs(['SPX','NDX'],universe,u=>ctx.go(build(u,cur))));
  saveToolSettings('MPUT',{universe,season,ivrMax:cur.ivrMax,otm:cur.otm,maxLoss:cur.maxLoss,maxLossPct:cur.maxLossPct});
  fields(ctx,cur,v=>build(universe,v));
  const ok=v=>v?'✓':'✗';
  ctx.el.append(note(d.heuristic),table(d.rows,[col('ticker','Ticker'),maCol,col('price',t('Aktie'),px),
   col('avgDollar',t('Liquid: Ø $-Vol'),big),col('drawdown',t('Gefallen % v. Hoch'),pct),col('rebound',t('Boden: Rebound %'),pct),col('bottomAge',t('Tief vor (Tg)'),fmt0),
   col('rrgSeason',t('RRG Saison')),col('rrgTrail',t('RRG Pfad (8W)')),col('rsRatio','RS-Ratio',fmt),col('rsMomentum','RS-Mom',fmt),col('weeksSinceWinter',t('Wo. seit Winter'),fmt0),
   col('ivrProxy','IVR PROXY',v=>fmt(v,1)),col('expiry',t('LP Verfall')),col('dte','DTE',fmt0),col('strike','LP Strike',px),col('otm','OTM %',pct),col('iv','IV %',pct),
   col('ask','Put Ask/sh',px),col('theta',t('Theta $/Tag'),v=>fmt(v,4)),col('thetaPctPerDay',t('Theta %/Tag'),v=>fmt(v,3)),col('oi','OI',big),
   col('divExpected',t('Div. bis Verfall /sh'),px),col('divCount','# Div',fmt0),col('breakEven','Breakeven',px),
   col('maxLoss',t('Max Risiko $/sh'),px),col('maxLoss100',t('Max Risiko /100'),px),col('maxLossPct',t('Max Risiko %'),pct),
   col('asOf',t('Quote-Zeit'),v=>v?new Date(v).toLocaleString(dateLocale(),{timeZone:'Europe/Berlin'})+' Europe/Berlin':'—')],{onRow:r=>ctx.go(`OMON ${r.ticker} ${r.expiry}`)}));
  ctx.el.append(note(t('Max Risiko/Aktie = Aktienkurs + Put-Ask − LP-Strike − erwartete Dividenden bis Verfall. Dividenden projiziert (letzte Dividende im Median-Rhythmus), nicht garantiert.')));
  if(d.excluded?.length) ctx.el.append(html(`<details><summary>${esc(t('{n} ausgeschlossen (Gründe)',{n:d.excluded.length}))}</summary><pre style="white-space:pre-wrap">${esc(d.excluded.map(e=>`${e.ticker}: ${e.reason}`).join('\n'))}</pre></details>`));
  diagnostics(ctx,{...d,excluded:[]});
}

async function rslbt(ctx) {
  const q=keys(ctx.args);
  const argsU=ctx.args.map(a=>String(a).toUpperCase());
  if(argsU.includes('RESET')||argsU.includes('ZURÜCKSETZEN')||argsU.includes('ZURUECKSETZEN')){
    await resetToolSettings('RSL26');
    ctx.el.replaceChildren(note(t('RSL-BT-Einstellungen zurückgesetzt. Profile bleiben erhalten.')));
    ctx.go('RSLBT SPX');
    return;
  }
  const saved=await loadToolSettings('RSL26',{universe:'SPX',years:5,n:5,rrgExit:'RANK',rankTop:25,start:10000,size:'EQUITY',fractional:1,fee:1,maSkip:1,confirmWeeks:1,rsExit:1,trail:20,trailLock:4,ranking:'RSL26',paramMode:'FEST',wfWindow:'expanding',wfRollYears:2,wfPeriod:'yearly',wfGrid:'coarse',wfTransition:'carry'});
  const universe=findUniArg(ctx.args)||(SCAN_UNIS.includes(canonUni(saved.universe))?canonUni(saved.universe):'SPX');
  const savedGlobal=applyUniOverlay(saved,universe);
  const maSkipOn=maSkipVal(q.maskip??saved.maSkip);
  const pick=(explicit, savedVal, fallback)=> explicit!=null&&explicit!=='' ? explicit : (savedVal!=null&&savedVal!==''?savedVal:fallback);
  let cur={
    universe,
    years:pick(q.years, saved.years, 5),
    n:pick(q.n, saved.n, 5),
    rrgExit:(q.rrgexit||saved.rrgExit||'RANK').toUpperCase(),
    rankTop:pick(q.ranktop, saved.rankTop, 25),
    start:pick(q.start||q.startcapital, saved.start, 10000),
    size:pick(q.size, saved.size, 'EQUITY'),
    fractional:rslFlag(q.fractional??saved.fractional??1),
    fee:pick(q.fee, saved.fee, 1),
    confirmWeeks:pick(q.confirmweeks||q.cw, saved.confirmWeeks, 1),
    rsExit:rslFlag(q.rsexit??q.rslExit??saved.rsExit??1),
    trail:trailNum(pick(q.trail, saved.trail, 20)),
    trailLock:lockNum(pick(q.traillock, saved.trailLock, 4)),
    ranking:rankingVal(pick(q.ranking, saved.ranking, 'RSL26')),
    maSkip:maSkipOn,
    topX:topXVal(saved.topX),
    paramMode:'FEST',
    wfWindow:pick(q.wfwindow||q.lookback, saved.wfWindow, 'expanding'),
    wfRollYears:pick(q.wfrollyears||q.rollyears, saved.wfRollYears, 2),
    wfPeriod:pick(q.wfperiod||q.retune, saved.wfPeriod, 'yearly'),
    wfGrid:pick(q.wfgrid||q.grid, saved.wfGrid, 'coarse'),
    wfTransition:pick(q.wftransition||q.transition, saved.wfTransition, 'carry'),
    wfTuneTrail:rslFlag(pick(q.wftunetrail, saved.wfTuneTrail, 0))?1:0,
    wfTuneRanking:rslFlag(pick(q.wftuneranking, saved.wfTuneRanking, 0))?1:0,
    jobId:q.jobid||undefined,
  };
  const run=q.run==='1'||q.backtest==='1'||argsU.includes('RUN')||argsU.includes('START')||argsU.includes('GO');
  const wantWf=['WALKFORWARD','YEARLY','TUNE'].includes(String(q.parammode||q.tune||'').toUpperCase())||!!q.startjob;
  const profiles=await fetchProfiles();
  const labels={SPX:'S&P 500',NDX:'Nasdaq 100',HDAX:'HDAX',SXXP:'STOXX Europe 600 (EUR)'};

  const paintChrome=(d)=>{
    const modes=d?.rrgExitModes||['OFF','DIRECT','DIRECT+RSL','CONFIRM','RANK'];
    const src=d||cur;
    const titleU=d?.universeLabel||labels[universe]||universe;
    ctx.el.append(sect(`Levy RSL26 · Backtest · ${titleU} · ${t('Rangliste')} ${rankingVal(src.ranking||cur.ranking)} · RRGEXIT=${src.rrgExit||cur.rrgExit} · N=${src.n||cur.n}`));
    ctx.el.append(uniTabs(universe,u=>ctx.go(`RSLBT ${u}`)));
    mountProfileBar(ctx.el,{current:{...cur,universe},profiles,onChange:({type,profile})=>{
      if(type==='load'&&profile){
        saveToolSettings('RSL26',{...profilePayload(profile),universe:profile.universe||universe,paramMode:'FEST'});
        ctx.go(buildRslBt(profile.universe||universe, {...cur,...profile}));
      }
    }});
    const form=html('<form style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:8px 0"></form>');
    const fieldLabels={years:t('Jahre'),n:'Top-N',rankTop:'RANKTOP',start:t('Start €'),fee:t('Gebühr pro Trade'),confirmWeeks:'confirmWeeks'};
    const vals={years:src.years??cur.years,n:src.n??cur.n,rankTop:src.rankTop??cur.rankTop,start:src.startCapital??cur.start,fee:src.fee??cur.fee,confirmWeeks:src.confirmWeeks??cur.confirmWeeks};
    for(const [name,value] of Object.entries(vals)) {
      const label=document.createElement('label');label.textContent=`${fieldLabels[name]||name} `;
      const input=document.createElement('input');input.name=name;input.value=value;input.style.width=name==='start'?'90px':'65px';input.type='number';
      if(name==='n'){input.min='1';input.max='500';input.title=t('Anzahl Positionen (Top-N)');}
      if(name==='rankTop'){input.min='0';input.max='500';input.title=t('Rank-Schutz-Band (0=aus).');}
      if(name==='start'){input.min='100';input.step='100';input.title=t('Backtest-Startkapital (Default 10000)');}
      if(name==='fee'){input.min='0';input.step='0.01';input.style.width='70px';input.title=t('Absolute Gebühr je BUY und SELL in $ (Default 1)');}
      if(name==='confirmWeeks'){input.min='1';input.max='8';input.title=t('Nur CONFIRM: Bestätigungswochen innerhalb Rank-Schutz');}
      if(name==='years'){input.min='1';input.max='15';input.title=t('Backtest-Horizont in Jahren');}
      label.append(input);form.append(label);
    }
    const exitLabel=document.createElement('label');exitLabel.textContent='RRGEXIT ';
    const exitSel=document.createElement('select');exitSel.name='rrgExit';
    for(const m of modes) {
      const o=document.createElement('option');o.value=m;o.textContent=m;if(m===(src.rrgExit||cur.rrgExit))o.selected=true;exitSel.append(o);
    }
    exitLabel.append(exitSel);form.append(exitLabel);
    const hideLab=document.createElement('label');hideLab.style.marginLeft='4px';
    hideLab.title=t('Wirkt nur im Scanner (live): Für den Backtest gibt es keine historischen M&A-Daten, er kauft wie bisher alle Ränge. Die Einstellung wird mit Profil und Universum gespeichert.');
    hideLab.innerHTML=`<input name="maSkip" type="checkbox" value="1"${cur.maSkip?' checked':''}> ${esc(t('M&A ignorieren (nur Scanner)'))}`;
    form.append(hideLab);
    const fracLab=document.createElement('label');fracLab.style.marginLeft='4px';
    fracLab.innerHTML=`<input name="fractional" type="checkbox" value="1"${cur.fractional?' checked':''}> ${esc(t('Bruchstücke erlauben'))}`;
    form.append(fracLab);
    const rsLab=document.createElement('label');rsLab.style.marginLeft='4px';
    rsLab.innerHTML=`<input name="rsExit" type="checkbox" value="1"${cur.rsExit?' checked':''}> RSEXIT (RSL&lt;Bench)`;
    form.append(rsLab);
    trailInputs(form, {trail:src.trail??cur.trail, trailLock:src.trailLock??cur.trailLock});
    rankingInput(form, {ranking:src.ranking??cur.ranking});
    const sizeLab=document.createElement('label');sizeLab.textContent=' Budget ';
    const sizeSel=document.createElement('select');sizeSel.name='size';
    for(const [val,lab] of [['EQUITY',t('Kapital=Equity/n')],['START',t('Kapital=Start/n')]]){
      const o=document.createElement('option');o.value=val;o.textContent=lab;if(val===(cur.size||'EQUITY'))o.selected=true;sizeSel.append(o);
    }
    sizeLab.append(sizeSel);form.append(sizeLab);
    const wfWrap=html('<span style="display:inline-flex;gap:6px;align-items:center;flex-wrap:wrap"></span>');
    const winLab=document.createElement('label');winLab.textContent=t('WF-Fenster ');
    const winSel=document.createElement('select');winSel.name='wfWindow';
    for(const [val,lab] of [['expanding','expanding'],['rolling',t('rolling N-Jahre')]]){
      const o=document.createElement('option');o.value=val;o.textContent=lab;if(val===(cur.wfWindow||'expanding'))o.selected=true;winSel.append(o);
    }
    winLab.append(winSel);wfWrap.append(winLab);
    const rollLab=document.createElement('label');rollLab.textContent=t('Roll-Jahre ');
    const rollIn=document.createElement('input');rollIn.name='wfRollYears';rollIn.type='number';rollIn.min='1';rollIn.max='10';rollIn.value=cur.wfRollYears??2;rollIn.style.width='50px';
    rollLab.append(rollIn);wfWrap.append(rollLab);
    const perLab=document.createElement('label');perLab.textContent='Retune ';
    const perSel=document.createElement('select');perSel.name='wfPeriod';
    for(const [val,lab] of [['yearly',t('jährlich')],['semiannual',t('halbjährlich')],['quarterly',t('vierteljährlich')]]){
      const o=document.createElement('option');o.value=val;o.textContent=lab;if(val===(cur.wfPeriod||'yearly'))o.selected=true;perSel.append(o);
    }
    perLab.append(perSel);wfWrap.append(perLab);
    const gridLab=document.createElement('label');gridLab.textContent='Grid ';
    const gridSel=document.createElement('select');gridSel.name='wfGrid';
    for(const val of ['coarse','medium','full']){
      const o=document.createElement('option');o.value=val;o.textContent=val;if(val===(cur.wfGrid||'coarse'))o.selected=true;gridSel.append(o);
    }
    gridLab.append(gridSel);wfWrap.append(gridLab);
    const trLab=document.createElement('label');trLab.textContent=t('Übergang ');
    const trSel=document.createElement('select');trSel.name='wfTransition';
    for(const [val,lab] of [['carry',t('Carry (Holdings)')],['reset',t('Reset (Cash)')]]){
      const o=document.createElement('option');o.value=val;o.textContent=lab;if(val===(cur.wfTransition||'carry'))o.selected=true;trSel.append(o);
    }
    trLab.append(trSel);wfWrap.append(trLab);
    const ttLab=document.createElement('label');ttLab.title=t('Walk-Forward: TRAIL 0 und 20 % als zusätzliche Grid-Dimension mittunen. Aus = fester TRAIL/Sperre aus dem Formular in jedem Tune- und Handelslauf.');
    ttLab.innerHTML=`<input name="wfTuneTrail" type="checkbox" value="1"${rslFlag(cur.wfTuneTrail??0)?' checked':''}> ${esc(t('TRAIL mittunen (0/20)'))}`;wfWrap.append(ttLab);
    const trkLab=document.createElement('label');trkLab.title=t('Walk-Forward: Rangliste RSL26/RSL39/MOM52_4 als Grid-Dimension mittunen. Aus = feste Rangliste aus dem Formular.');
    trkLab.innerHTML=`<input name="wfTuneRanking" type="checkbox" value="1"${rslFlag(cur.wfTuneRanking??0)?' checked':''}> ${esc(t('Rangliste mittunen'))}`;wfWrap.append(trkLab);
    form.append(wfWrap);
    const readForm=()=>{
      const fd=Object.fromEntries(new FormData(form));
      return {
        ...cur, years:fd.years, n:fd.n, rrgExit:fd.rrgExit, rankTop:fd.rankTop,
        start:fd.start||10000, size:fd.size||'EQUITY', fractional:!!fd.fractional,
        fee:fd.fee??1, confirmWeeks:fd.confirmWeeks||1, rsExit:!!fd.rsExit, maSkip:!!fd.maSkip,
        trail:trailNum(fd.trail), trailLock:lockNum(fd.trailLock), ranking:rankingVal(fd.ranking),
        paramMode:'FEST', wfWindow:fd.wfWindow||'expanding', wfRollYears:Number(fd.wfRollYears)||2,
        wfPeriod:fd.wfPeriod||'yearly', wfGrid:fd.wfGrid||'coarse', wfTransition:fd.wfTransition||'carry',
        wfTuneTrail:fd.wfTuneTrail?1:0, wfTuneRanking:fd.wfTuneRanking?1:0,
        universe,
      };
    };
    const persist=(next)=>saveToolSettings('RSL26',{universe, years:next.years, n:next.n, rrgExit:next.rrgExit, rankTop:next.rankTop, start:next.start, size:next.size, fractional:next.fractional?1:0, fee:next.fee, confirmWeeks:next.confirmWeeks, rsExit:next.rsExit?1:0, trail:next.trail, trailLock:next.trailLock, ranking:next.ranking, maSkip:next.maSkip?1:0, paramMode:'FEST', wfWindow:next.wfWindow, wfRollYears:next.wfRollYears, wfPeriod:next.wfPeriod, wfGrid:next.wfGrid, wfTransition:next.wfTransition, wfTuneTrail:next.wfTuneTrail?1:0, wfTuneRanking:next.wfTuneRanking?1:0, topX:topXVal(next.topX??cur.topX), byUniverse:byUniversePatch(savedGlobal,universe,next)});
    const runBtn=document.createElement('button');runBtn.type='submit';runBtn.textContent=t('Backtest starten');runBtn.title=t('Startet den Backtest mit den Einstellungen oben');form.append(runBtn);
    const tuneBtn=document.createElement('button');tuneBtn.type='button';tuneBtn.textContent=t('Parameter neu bestimmen');
    tuneBtn.title=t('Startet einen Walk-Forward-Backtest. Die Formularansicht bleibt stehen.');
    form.append(tuneBtn);
    const scanBtn=document.createElement('button');scanBtn.type='button';scanBtn.textContent=t('Im Scanner verwenden');
    scanBtn.title=t('Übernimmt Liste, Top-N und Exit-Strategie in den RSL-Scanner');
    scanBtn.onclick=()=>{const next=readForm();persist(next);ctx.go(buildRslScan(universe,next));};
    form.append(scanBtn);
    const resetBtn=document.createElement('button');resetBtn.type='button';resetBtn.textContent=t('Zurücksetzen');
    resetBtn.title=t('Einstellungen zurücksetzen (Profile bleiben)');
    resetBtn.onclick=()=>ctx.go('RSLBT RESET');form.append(resetBtn);
    form.onsubmit=e=>{e.preventDefault();const next=readForm();persist(next);ctx.go(buildRslBt(universe,next,'RUN'));};
    ctx.el.append(form);
    if(d?.rules) ctx.el.append(exitInfoPanel(d.rules));
    ctx.el.append(note(t('Der Backtest läuft nur auf Knopfdruck. Fertige Parameter als Profil speichern und im Scanner laden, oder direkt „Im Scanner verwenden“.')));
    return {form, readForm, persist, tuneBtn};
  };

  if(!run && !wantWf){
    ctx.el.replaceChildren();
    paintChrome(null);
    ctx.setCmd?.(`RSLBT ${universe}`); // ohne Parameter: Neuladen liest die gespeicherten Einstellungen
    return;
  }

  ctx.el.replaceChildren(note(t('Berechne Backtest (kann bis ~45 Sekunden dauern)…')));
  const params={
    universe, years:cur.years, n:cur.n, backtest:1, rrgExit:cur.rrgExit, rankTop:cur.rankTop,
    maSkip:cur.maSkip?1:0, start:cur.start, fractional:cur.fractional?1:0, size:cur.size,
    fee:cur.fee, confirmWeeks:cur.confirmWeeks, rsExit:cur.rsExit?1:0,
    trail:cur.trail||undefined, trailLock:cur.trailLock, ranking:cur.ranking,
    paramMode:wantWf?'WALKFORWARD':'FEST',
    wfWindow:cur.wfWindow, wfRollYears:cur.wfRollYears, wfPeriod:cur.wfPeriod,
    wfGrid:cur.wfGrid, wfTransition:cur.wfTransition, jobId:cur.jobId, startJob:q.startjob||undefined,
    wfTuneTrail:cur.wfTuneTrail?1:undefined, wfTuneRanking:cur.wfTuneRanking?1:undefined,
  };
  const d=await api.fn('rsl26',params);if(!ctx.live())return;
  cur={
    ...cur, years:d.years??cur.years, n:d.n, rrgExit:d.rrgExit, rankTop:d.rankTop,
    start:d.startCapital??cur.start, size:d.sizeMode||cur.size, fractional:d.fractional!==false,
    fee:d.fee??cur.fee, confirmWeeks:d.confirmWeeks??cur.confirmWeeks, rsExit:d.rsExit!==false,
    trail:trailNum(d.trail??cur.trail), trailLock:lockNum(d.trailLock??cur.trailLock), ranking:rankingVal(d.ranking??cur.ranking),
    maSkip:!!cur.maSkip, jobId:d.evalJob?.id||d.backtest?.jobId||cur.jobId,
  };
  saveToolSettings('RSL26',{universe, years:cur.years, n:cur.n, rrgExit:cur.rrgExit, rankTop:cur.rankTop, start:cur.start, size:cur.size, fractional:cur.fractional?1:0, fee:cur.fee, confirmWeeks:cur.confirmWeeks, rsExit:cur.rsExit?1:0, trail:cur.trail, trailLock:cur.trailLock, ranking:cur.ranking, maSkip:cur.maSkip?1:0, paramMode:'FEST', wfWindow:cur.wfWindow, wfRollYears:cur.wfRollYears, wfPeriod:cur.wfPeriod, wfGrid:cur.wfGrid, wfTransition:cur.wfTransition, wfTuneTrail:cur.wfTuneTrail?1:0, wfTuneRanking:cur.wfTuneRanking?1:0, topX:topXVal(cur.topX), byUniverse:byUniversePatch(savedGlobal,universe,cur)});
  if(wantWf) ctx.setCmd?.(buildRslBt(universe,{...cur,paramMode:'FEST',jobId:undefined}));
  ctx.el.replaceChildren();
  const ui=paintChrome(d);
  const wfHost=html('<div></div>');
  ctx.el.append(wfHost);
  const showWfJob=(job)=>{
    if(!job?.id)return;
    const box=wfProgressBox(job);
    wfHost.replaceChildren(box);
    if(job.status==='running'||job.status==='pending'||!job.status){
      pollWalkForwardJob(ctx,box,job.id,(done)=>{
        if(!ctx.live())return;
        if(done.status==='done'){
          box.update?.(done);
          const apply=document.createElement('button');apply.type='button';apply.textContent=t('Ergebnis anzeigen');
          apply.onclick=()=>ctx.go(buildRslBt(universe,{...cur,jobId:done.id,paramMode:'WALKFORWARD'},'RUN'));
          wfHost.append(apply);
        }
      });
    }
  };
  if(d.evalJob?.id) showWfJob(d.evalJob);
  else if(d.backtest?.pending && d.backtest?.jobId) showWfJob({id:d.backtest.jobId,status:'running',progress:d.backtest.progress||0,message:d.backtest.message});
  ui.tuneBtn.onclick=async()=>{
    ui.tuneBtn.disabled=true;
    try{
      const next=ui.readForm();
      ui.persist(next);
      const years=Number(next.years)||5;
      const nowY=new Date().getUTCFullYear();
      const firstYear=nowY-years+1;
      const r=await api.post('/api/rsl-eval/jobs',{
        universe,
        from:`${Math.max(1995, firstYear-2)}-01-01`,
        to:`${nowY}-12-31`,
        firstYear,
        wfWindow:next.wfWindow, rollYears:next.wfRollYears, period:next.wfPeriod,
        grid:next.wfGrid, transition:next.wfTransition,
        fee:next.fee, start:next.start, size:next.size, fractional:!!next.fractional,
        // Strategy extras: fixed from the form in every IS/OOS run, or tuned when the checkbox is on.
        trail:next.trail, trailLock:next.trailLock, ranking:next.ranking,
        tuneTrail:next.wfTuneTrail?1:0, tuneRanking:next.wfTuneRanking?1:0,
      });
      showWfJob(r.job||r);
    }catch(e){
      alert(t('Walk-Forward konnte nicht starten: {msg}',{msg:e.message}));
    }finally{
      if(ctx.live()) ui.tuneBtn.disabled=false;
    }
  };
  renderBacktestResults(ctx,d);
  diagnostics(ctx,d);
}

export default [
  {id:'RSL26',name:'Levy RSL26 scanner · holdings, ranking, weekly exits',group:'Kamikaze',needs:false,source:'Yahoo weekly closes; user book data/rsl-watchlist.json; RRG vs universe benchmark',render:rsl},
  {id:'RSLBT',name:'RSL-BT · manual backtest and parameter profiles',group:'Kamikaze',needs:false,source:'Yahoo weekly closes; same engine as RSL26; profiles in data/settings.json',render:rslbt},
  {id:'RRG',name:'Sector rotation vs SPX + stock drill-down / season filter',group:'Kamikaze',needs:false,source:'Yahoo; sector ETF proxies; JdK-style approximation',render:rrg},
  {id:'MPUT',name:'Married-put scanner: bottom + RRG Winter→Spring + 6–12M far-OTM put, dividends, max risk',group:'Kamikaze',needs:false,source:'Yahoo prices; CBOE delayed options; realized-vol IVR proxy, not true IVR',render:mput},
];
