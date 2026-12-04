// app.js — Vue-3-App (ESM, kein Build-Schritt). Ein reaktives `state` für
// alle Screens; die Rechnung selbst steckt rein in damage.js.
//
// Aufbau (Nutzerwunsch „übersichtlich wie Coop Number Games"):
//   Startbildschirm = SCHNELLRECHNER: Profil wählen, Angriff (Grundschaden
//   ODER Karte), Schnell-Multiplikatoren in 5-%-Schritten, Gegner (HP,
//   Resist/Boost). Ergebnis normal + kritisch steht immer unten, live.
//   Einstellungen (Zahnrad oben rechts) mit Tabs: Profil · Karten · Daten · Formel.
import { createApp, reactive, computed, watch, nextTick } from './vue.esm-browser.prod.js';
import { evaluate, summarize, dotVerdict, dotTotals, absorb, SCHOOLS, DEFAULT_CURVE, finalSchool, PRISM_TO, orderMods, insertMods, moveMod, migrateModOrder, modPhase } from './damage.js';
import { withGerman, mergeImported, KINDS, MOD_SIDE, searchCards, mergeCards, makeCustom, displayName, fetchBundled } from './cards.js';
import { SCHOOL_DE, buildCards } from './wikiparse.js';
import { bookmarklet } from './wikiexport.js';
import * as Store from './storage.js';
import { icon } from './icons.js';
import { log, exportLogToFile } from './debuglog.js';
import { BUILD, CHANGELOG } from './buildinfo.js';
import { newEntries } from './versions.js';
import { checkRegistration, watchRegistration, silentCheck } from './updates.js';
import { enemyResist, cellValue, pairKind, setOverride, clearOverride, overrideCount, DEFAULT_RULES, DEFAULT_RANK, MAX_RANK, clampRank, sanitizeRules } from './resists.js';
import { padWanted, applyKey } from './numpad.js';
import { favoritesFor, toggleFavorite, cleanPct, DEFAULT_FAVORITES, favCardsFirst, toggleFavCard } from './favorites.js';

const { KEYS } = Store;
/** Schnell-Multiplikatoren: Art, Vorzeichen, Seite. */
const QUICK_KINDS = [
  { kind: 'blade', label: 'Klinge', sign: 1, hint: 'Liegt auf dir und verstärkt deinen nächsten Angriff.' },
  { kind: 'trap', label: 'Falle', sign: 1, hint: 'Liegt auf dem Gegner, er nimmt mehr Schaden.' },
  { kind: 'global', label: 'Global', sign: 1, hint: 'Gilt für das ganze Feld (Schul-Global, z. B. +25 %).' },
  { kind: 'aura', label: 'Aura', sign: 1, hint: 'Liegt mehrere Runden auf dir.' },
  { kind: 'shield', label: 'Schild', sign: -1, hint: 'Liegt auf dem Gegner, er nimmt weniger Schaden.' },
  { kind: 'weakness', label: 'Schwäche', sign: -1, hint: 'Liegt auf dir, dein nächster Angriff wird schwächer.' },
];
/** Kurze Erklärung je Kartenart (Formular „Eigene Karte“). */
const KIND_HELP = {
  damage: 'Ein Angriff. Trage den Grundschaden ein, der auf der Karte steht (ohne deine Boni).',
  blade: 'Buff auf dir: +% auf deinen nächsten Angriff.',
  trap: 'Liegt auf dem Gegner: er nimmt +% mehr Schaden.',
  shield: 'Liegt auf dem Gegner: er nimmt −% weniger Schaden.',
  weakness: 'Debuff auf dir: −% auf deinen nächsten Angriff.',
  global: 'Gilt für alle im Kampf: +% auf Zauber einer Schule.',
  aura: 'Liegt mehrere Runden auf dir: +% auf deine Angriffe.',
  enchant: 'Wird auf eine Karte gelegt: fester Bonus (z. B. +100 Schaden).',
};
const NEGATIVE_KINDS = ['shield', 'weakness'];
const QUICK_STEPS = Array.from({ length: 20 }, (_, i) => (i + 1) * 5); // 5 … 100
/** Schnell-Multiplikatoren nur noch nach Richtung (Nutzerfrage „gibt es einen Grund,
 *  Klinge/Falle/… zu unterscheiden?“: für Werte ohne Schule nicht — alles wird
 *  multipliziert, die Art ändert nur die Rundungs-Reihenfolge um 1–2 Punkte).
 *  Gängige Werte groß, der Rest eingeklappt. */
const POS_KINDS = ['blade', 'trap', 'global', 'aura', 'pierce', 'prism'];
const NEG_KINDS = ['shield', 'weakness'];
const STEP_LABEL = {
  base: 'Grundschaden', enchant: 'Verzauberung', gear: 'Ausrüstung (Schaden %)', flat: 'Absoluter Schaden',
  aura: 'Aura', blade: 'Klinge', weakness: 'Schwäche', global: 'Global', targetAura: 'Aura Gegner',
  trap: 'Falle', shield: 'Schild', flatResist: 'Absoluter Resist', quick: 'Schnellwert', resist: 'Resist − Pierce', prism: 'Prisma',
};
const SOURCE_LABEL = { treasure: 'Schatzkarte', item: 'Item-Karte', pet: 'Begleiter', custom: 'Eigene' };
const BROWSE_KINDS = ['damage', 'blade', 'trap', 'shield', 'weakness', 'global', 'aura', 'pierce', 'prism', 'enchant'];
const SETTINGS_TABS = [{ id: 'profile', label: 'Profil' }, { id: 'enemy', label: 'Gegner' }, { id: 'cards', label: 'Karten' }, { id: 'data', label: 'Daten' }, { id: 'formula', label: 'Formel' }];
const fmt = (n) => (n == null ? '–' : Number(n).toLocaleString('de-DE'));

function defaultCombat() {
  return {
    mode: 'quick',          // 'quick' = Grundschaden eintippen, 'card' = Karte aus der Datenbank
    baseMin: '', baseMax: '', useRange: false, cardId: null, school: null, pips: 7, enchant: null,
    mods: [], modOrder: 2, quickSign: 1,
    hp: '', armor: '', armorOn: false, resistMode: 'resist', resistVal: '', 
    enemySchool: null, boss: false, rank: DEFAULT_RANK, resistManual: false, // Resist kommt aus der Gegner-Tabelle, außer überschrieben
  };
}
let legacyAbsResist = 0;
/** Gespeicherte Auswahl laden; ältere Stände (resist als Vorzeichen-Zahl) übernehmen. */
function loadCombat() {
  const c = { ...defaultCombat(), ...(Store.load(KEYS.COMBAT, {}) || {}) };
  if (c.resist !== undefined && c.resistVal === '') {
    const r = Number(c.resist) || 0;
    c.resistMode = r < 0 ? 'boost' : 'resist'; c.resistVal = r ? String(Math.abs(r)) : '';
  }
  delete c.resist;
  c.rank = clampRank(c.rank);
  // Ältere Schnellwerte waren als Klinge/Schild gespeichert → jetzt „quick“ (Tipp-Reihenfolge).
  c.mods = (c.mods || []).map((m) => (!m.cardId && (m.name === 'Verstärkung' || m.name === 'Schwächung') ? { ...m, kind: 'quick', side: 'self' } : m));
  // Seit v0.35 ist die Liste die Rechenreihenfolge (vorher: Karten in Spielreihenfolge).
  if (c.modOrder !== 2) { c.mods = migrateModOrder(c.mods); c.modOrder = 2; }
  if (Number(c.flatResist)) legacyAbsResist = Number(c.flatResist); // früher im Rechner, jetzt Einstellung
  delete c.flatResist;
  if (c.resistManual === false && c.resistVal !== '' && !c.enemySchool && Store.load(KEYS.COMBAT, {})?.resistManual === undefined) c.resistManual = true;
  if (c.cardId && !c.mode) c.mode = 'card';
  if (c.baseMax && c.useRange === undefined) c.useRange = true;
  return c;
}

const state = reactive({
  screen: 'calc',
  settingsTab: 'profile',
  profiles: Store.loadProfiles(),
  activeId: Store.load(KEYS.ACTIVE, null),
  settings: Store.loadSettings(),
  combat: loadCombat(),
  bundled: [], bundledMeta: null,
  imported: Store.load(KEYS.IMPORTED, null),
  hidden: Store.load(KEYS.HIDDEN, []) || [],
  deNames: Store.load(KEYS.DE_NAMES, {}) || {},
  deAuto: { wiki: {}, auto: {} },
  importReport: null,
  custom: Store.load(KEYS.CUSTOM, []) || [],
  images: Store.load(KEYS.IMAGES, {}) || {},
  browse: { query: '', kind: 'damage', school: null },
  picker: null,       // { mode: 'card'|'mod'|'enchant', kind, query, schoolFilter }
  form: null,         // eigene Karte anlegen
  toast: '', toastKey: 0,
  whatsNew: [],
  whatsNewAll: false,  // true = kompletter Verlauf (aus den Einstellungen), sonst nur Neues
  showSteps: false,
  busy: '',
  updateReady: false,
  enemyEdit: { tier: 'mob', school: 'death' }, // Einstellungen ▸ Gegner
  pad: null,         // eigener Ziffernblock: { label, decimal } solange ein Feld aktiv ist
  quickMore: false, // ⋯ = weitere Werte, Favoriten bearbeiten, eigener Wert
  favEdit: false,    // Favoriten der Schnell-Multiplikatoren bearbeiten
  customPct: '',
  ready: false,       // Kartendaten geladen (Tests warten darauf)
});
if (legacyAbsResist && !Number(state.settings.absResist)) state.settings.absResist = legacyAbsResist;
if (!state.profiles.some((p) => p.id === state.activeId)) state.activeId = state.profiles[0].id;

const allCards = computed(() => mergeCards(state.bundled, state.imported?.cards || [], state.custom, state.hidden).map((c) => withGerman(c, state.deNames, state.deAuto)));
const byId = computed(() => new Map(allCards.value.map((c) => [c.id, c])));
const counts = computed(() => {
  const o = {};
  for (const c of allCards.value) o[c.kind] = (o[c.kind] || 0) + 1;
  return o;
});
const profile = computed(() => state.profiles.find((p) => p.id === state.activeId) || state.profiles[0]);
const card = computed(() => (state.combat.mode === 'card' ? byId.value.get(state.combat.cardId) || null : null));
/** Die Schule, deren Werte zählen: bei einer Karte deren Schule (Schatten/Astral
 *  wählbar), im Schnellmodus die gewählte bzw. die Hauptschule des Profils. */
const schoolLocked = computed(() => !!card.value && SCHOOLS.includes(card.value.school));
const school = computed(() => (schoolLocked.value ? card.value.school : card.value ? state.combat.school || profile.value.school : profile.value.school));
const needsSchool = computed(() => !!card.value && !SCHOOLS.includes(card.value.school));
const stats = computed(() => profile.value.stats[school.value] || { damage: 0, flat: 0, pierce: 0 });
const enchant = computed(() => (state.combat.enchant ? byId.value.get(state.combat.enchant) || null : null));
const enchantList = computed(() => allCards.value.filter((c) => c.kind === 'enchant').sort((a, b) => (a.flat || 0) - (b.flat || 0)));
/** Resist aus der Gegner-Tabelle (Boss/Normal × Gegnerschule × eigene Schule). */
/** Schule, mit der der Gegner getroffen wird (nach Prismen). */
const hitSchool = computed(() => finalSchool(state.combat.mods, school.value));
const autoResist = computed(() => enemyResist(state.settings.enemyRules, state.settings.enemyOverrides, state.combat.boss, state.combat.enemySchool, hitSchool.value, state.combat.rank));
// ── Prisma (Schnellknopf): wandelt die Schule in die Gegenschule (Tod → Leben …) ──
const quickPrism = computed(() => state.combat.mods.find((m) => m.kind === 'prism' && !m.cardId) || null);
const prismPossible = computed(() => !!PRISM_TO[school.value]);
function togglePrism() {
  if (quickPrism.value) { removeMod(quickPrism.value.uid); return; }
  if (!prismPossible.value) { toast('Für ' + schoolName(school.value) + ' gibt es kein Prisma'); return; }
  // Zuletzt gespielt wirkt zuerst: das Prisma kommt vor die schon liegenden Fallen.
  state.combat.mods = insertMods(state.combat.mods, [{ uid: uid(), cardId: null, name: 'Prisma', kind: 'prism', from: null, school: 'any', side: 'target' }]);
  log('app', 'Prisma gesetzt', { from: school.value, to: PRISM_TO[school.value] });
}
function stepRank(d) { state.combat.rank = clampRank(state.combat.rank + d); }
const resistValue = computed(() => {
  if (!state.combat.resistManual) return autoResist.value;
  const v = Math.abs(Number(String(state.combat.resistVal).replace(',', '.')) || 0);
  return state.combat.resistMode === 'boost' ? -v : v;
});
const resistShown = computed(() => (state.combat.resistManual ? state.combat.resistVal : autoResist.value ? String(Math.abs(autoResist.value)) : ''));
const resistIsBoost = computed(() => (state.combat.resistManual ? state.combat.resistMode === 'boost' : autoResist.value < 0));
/** Resist UND Boost immer gleichzeitig zeigen (Nutzerwunsch); aktiv ist höchstens einer. */
const resShown = computed(() => (resistIsBoost.value ? '' : resistShown.value));
const boostShown = computed(() => (resistIsBoost.value ? resistShown.value : ''));
/** Die Karte, die gerechnet wird: echte Karte oder der eingetippte Grundschaden. */
const attack = computed(() => {
  if (state.combat.mode === 'card') return card.value;
  const min = Math.max(0, Math.round(Number(state.combat.baseMin) || 0));
  const maxIn = state.combat.useRange ? Math.round(Number(state.combat.baseMax) || 0) : 0;
  if (!min) return null;
  return { id: 'quick', kind: 'damage', school: school.value, min, max: Math.max(min, maxIn || min) };
});
// Die angewendeten Werte als Liste IN RECHENREIHENFOLGE (Nutzerwunsch: größer,
// leichter zu entfernen, per Ziehen umsortierbar — eine später gespielte
// Schwäche wirkt vor den Klingen, ohne alles neu eingeben zu müssen).
const sortedMods = computed(() => orderMods(state.combat.mods));
const canReorder = computed(() => { const n = {}; for (const m of state.combat.mods) n[modPhase(m)] = (n[modPhase(m)] || 0) + 1; return Object.values(n).some((x) => x > 1); });
const MOD_TAG = { aura: 'Aura', blade: 'Klinge', weakness: 'Schwäche', global: 'Global', pierce: 'Pierce', trap: 'Falle', shield: 'Schild', prism: 'Prisma', targetAura: 'Aura Gegner' };
const modTag = (m) => (m.kind === 'quick' ? (m.pct < 0 ? (m.qkind === 'weakness' ? 'Schwäche' : 'Schild') : 'Verstärkung') : MOD_TAG[m.kind] || '');
/** Minus-Schnellwert: Schild (wird von Pierce durchstochen) ⇄ Schwäche (nicht). Start: Schild. */
function toggleQuickKind(m) {
  const target = state.combat.mods.find((x) => x.uid === m.uid); if (!target) return;
  target.qkind = target.qkind === 'weakness' ? 'shield' : 'weakness';
}
/** Wie viel Pierce jeder Eintrag verbraucht hat (aus dem Rechenweg des Ø-Wurfs). */
const piercedBy = computed(() => {
  const out = {};
  for (const st of result.value?.normal?.steps || result.value?.dot?.steps || []) if (st.uid && st.pierced) out[st.uid] = st.pierced;
  return out;
});
const fmtPct = (n) => Number(n).toLocaleString('de-DE', { maximumFractionDigits: 1 });
let modDrag = null;
function modGripDown(e, idx) {
  const row = e.currentTarget.closest('.mod-item');
  const rows = [...row.parentElement.querySelectorAll('.mod-item')];
  const rects = rows.map((r) => r.getBoundingClientRect());
  const gap = rects.length > 1 ? Math.max(0, rects[1].top - rects[0].bottom) : 0;
  const ph = row.dataset.phase;
  const same = rows.map((r, i) => (r.dataset.phase === ph ? i : -1)).filter((i) => i >= 0);
  modDrag = { idx, to: idx, y0: e.clientY, row, rows, rects, gap, lo: same[0], hi: same[same.length - 1], pid: e.pointerId };
  try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ältere Browser */ }
  row.classList.add('dragging');
  navigator.vibrate?.(8);
}
function modGripMove(e) {
  const d = modDrag; if (!d || e.pointerId !== d.pid) return;
  const dy = e.clientY - d.y0;
  const r0 = d.rects[d.idx];
  const lo = d.rects[d.lo].top - r0.top, hi = d.rects[d.hi].bottom - r0.bottom;
  const y = Math.max(lo, Math.min(hi, dy));
  d.row.style.transform = `translateY(${y}px) scale(1.03)`;
  const mid = r0.top + r0.height / 2 + y;
  let to = d.idx;
  for (let i = d.lo; i <= d.hi; i++) if (mid >= d.rects[i].top - d.gap / 2 && mid <= d.rects[i].bottom + d.gap / 2) to = i;
  d.to = to;
  const shift = r0.height + d.gap;
  d.rows.forEach((r, i) => {
    if (i === d.idx) return;
    const s = d.idx < to && i > d.idx && i <= to ? -shift : d.idx > to && i < d.idx && i >= to ? shift : 0;
    r.style.transform = s ? `translateY(${s}px)` : '';
  });
}
function modGripUp(e) {
  const d = modDrag; if (!d || e.pointerId !== d.pid) return;
  modDrag = null;
  d.rows.forEach((r) => { r.style.transform = ''; r.classList.remove('dragging'); });
  if (d.to !== d.idx) {
    state.combat.mods = moveMod(state.combat.mods, d.idx, d.to);
    log('app', 'Reihenfolge geändert', { von: d.idx + 1, nach: d.to + 1 });
    navigator.vibrate?.(12);
    if (!state.settings.dragHintSeen) state.settings.dragHintSeen = true; // Hinweis nur bis zum ersten Umsortieren
  }
}

const result = computed(() => {
  if (!attack.value) return null;
  const ctx = {
    school: school.value,
    enchant: enchant.value?.flat || 0,
    caster: stats.value,
    mods: state.combat.mods,
    target: { resist: resistValue.value, flatResist: Number(state.settings.absResist) || 0 },
    curve: state.settings.curve,
    critMult: profile.value.critMult,
  };
  try { return evaluate(attack.value, ctx, { hp: hpTotal.value, pips: state.combat.pips }); }
  catch (e) { log('error', 'Rechnung fehlgeschlagen', e); return null; }
});

const summary = computed(() => summarize(result.value, hpTotal.value));
const dotSummary = computed(() => dotVerdict(result.value, hpTotal.value));
/** Rüstung (Absorb): Schaden geht erst hinein, der Rest aufs Leben. */
const armorVal = computed(() => (state.combat.armorOn ? Math.max(Number(state.combat.armor) || 0, 0) : 0));
/** Was getroffen werden muss: Leben + Rüstung (ohne Leben kein Urteil). */
const hpTotal = computed(() => { const hp = Number(state.combat.hp) || 0; return hp > 0 ? hp + armorVal.value : 0; });
const armorInfo = computed(() => {
  const a = armorVal.value, r = result.value;
  if (!a || !r) return null;
  const n = r.normal ? r.normal.avg : r.dot ? r.dot.total : 0;
  const k = r.normal ? r.crit.avg : r.dot ? r.dot.critTotal : 0;
  return { armor: a, normal: absorb(n, a), crit: absorb(k, a) };
});
/** Kurz: „Rüstung weg · aufs Leben 17 · Krit 434“ bzw. „Rüstung Rest 100 · Krit …“. */
function armorLine(a) {
  if (!a) return '';
  const n = a.normal, k = a.crit;
  if (n.broken && k.broken) return `Rüstung weg · aufs Leben ${fmt(n.hp)} · Krit ${fmt(k.hp)}`;
  if (k.broken) return `Rüstung Rest ${fmt(n.left)} · Krit: weg, ${fmt(k.hp)} aufs Leben`;
  return `Rüstung Rest ${fmt(n.left)} · Krit Rest ${fmt(k.left)}`;
}
const dotSum = computed(() => dotTotals(result.value));
const fmtFactor = (f) => (f == null ? '' : '×' + f.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

// Favoriten (★ in der Auswahl, settings.favCards) stehen immer oben — auch
// wenn sie sonst hinter der Anzeigegrenze lägen.
const pickerResults = computed(() => {
  const p = state.picker;
  if (!p) return [];
  const opts = p.mode === 'card' ? { kinds: ['damage'], school: p.schoolFilter }
    : p.mode === 'enchant' ? { kinds: ['enchant'] } : { kinds: p.kinds || [p.kind] };
  const all = searchCards(allCards.value, p.query, { ...opts, limit: 100000 });
  return favCardsFirst(all, state.settings.favCards).slice(0, p.mode === 'enchant' ? 60 : 100);
});
const isFavCard = (c) => (state.settings.favCards || []).includes(c.id);
function toggleCardFav(c) {
  state.settings.favCards = toggleFavCard(state.settings.favCards, c.id);
  log('app', 'Karten-Favorit geändert', { count: state.settings.favCards.length });
}
const browseResults = computed(() => searchCards(allCards.value, state.browse.query, { kinds: [state.browse.kind], school: state.browse.school, limit: 300 }));

// ── Persistenz ────────────────────────────────────────────────────────────────
let combatTimer = null;
watch(() => state.combat, () => {
  clearTimeout(combatTimer);
  combatTimer = setTimeout(() => Store.save(KEYS.COMBAT, state.combat), 300);
}, { deep: true });
watch(() => state.profiles, () => Store.save(KEYS.PROFILES, state.profiles), { deep: true });
watch(() => state.activeId, (v) => Store.save(KEYS.ACTIVE, v));
watch(() => state.settings, () => Store.save(KEYS.SETTINGS, state.settings), { deep: true });
watch(() => state.custom, () => Store.save(KEYS.CUSTOM, state.custom), { deep: true });
watch(() => state.hidden, () => Store.save(KEYS.HIDDEN, state.hidden));
watch(() => state.deNames, () => Store.save(KEYS.DE_NAMES, state.deNames), { deep: true });
watch(() => state.images, () => { if (!Store.save(KEYS.IMAGES, state.images)) toast('Speicher voll — Bild nicht gespeichert'); }, { deep: true });
function flushCombat() { clearTimeout(combatTimer); Store.save(KEYS.COMBAT, state.combat); }

// ── Aktionen: Rechner ─────────────────────────────────────────────────────────
function toast(msg) { state.toast = msg; state.toastKey++; const k = state.toastKey; setTimeout(() => { if (state.toastKey === k) state.toast = ''; }, 2600); }
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function setMode(m) { state.combat.mode = m; }
/** Rüstung (selten): kleiner Knopf im Leben-Feld blendet ein eigenes Feld ein. */
function toggleArmor() {
  state.combat.armorOn = !state.combat.armorOn;
  if (!state.combat.armorOn) state.combat.armor = '';
  else nextTick(() => document.querySelector('.armor-input')?.focus());
  log('calc', state.combat.armorOn ? 'Rüstung-Feld an' : 'Rüstung-Feld aus');
}
function toggleRange() { state.combat.useRange = !state.combat.useRange; if (!state.combat.useRange) state.combat.baseMax = ''; }
function selectProfile(id) { state.activeId = id; state.combat.school = null; }
/** Kleiner Effekt: der getippte Wert steigt als Geist aus dem Knopf auf. */
function spawnGhost(ev, text, neg) {
  const el = ev?.currentTarget; if (!el?.getBoundingClientRect || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const r = el.getBoundingClientRect();
  const g = document.createElement('span');
  g.className = 'tap-ghost' + (neg ? ' neg' : '');
  g.textContent = text;
  g.style.left = (r.left + r.width / 2) + 'px'; g.style.top = (r.top + r.height / 2) + 'px';
  document.body.appendChild(g);
  setTimeout(() => g.remove(), 750);
}
function flipSign() { state.combat.quickSign = state.combat.quickSign < 0 ? 1 : -1; }
function addQuick(pct, ev) {
  const sign = state.combat.quickSign < 0 ? -1 : 1;
  spawnGhost(ev, (sign < 0 ? '−' : '+') + pct, sign < 0);
  // Ohne Art: wird in Tipp-Reihenfolge verrechnet (damage.js, kind 'quick').
  state.combat.mods = insertMods(state.combat.mods, [{ uid: uid(), cardId: null, name: sign > 0 ? 'Verstärkung' : 'Schwächung', kind: 'quick', pct: sign * pct, school: 'any', side: 'self' }], true);
}
const favorites = computed(() => favoritesFor(state.settings, state.combat.quickSign));
function toggleFav(v) {
  const key = state.combat.quickSign < 0 ? 'neg' : 'pos';
  const fav = { pos: favoritesFor(state.settings, 1), neg: favoritesFor(state.settings, -1) };
  fav[key] = toggleFavorite(fav[key], v);
  state.settings.favorites = fav;
  log('app', 'Favoriten geändert', { key, count: fav[key].length });
}
function resetFavs() {
  const key = state.combat.quickSign < 0 ? 'neg' : 'pos';
  state.settings.favorites = { pos: favoritesFor(state.settings, 1), neg: favoritesFor(state.settings, -1), [key]: DEFAULT_FAVORITES[key].slice() };
}
function addCustomPct(asFav) {
  const n = cleanPct(state.customPct);
  if (n == null) { toast('Bitte einen Wert zwischen 1 und 500 eingeben'); return; }
  if (asFav) { if (!favorites.value.includes(n)) toggleFav(n); toast('Als Favorit gespeichert'); } else addQuick(n);
  state.customPct = '';
}
function removeMod(id) { state.combat.mods = state.combat.mods.filter((m) => m.uid !== id); }
function modActive(m) { if (m.kind === 'prism') return !m.from || m.from === school.value; const s = m.school ?? 'any'; return s === 'any' || s === school.value || (Array.isArray(s) && s.includes(school.value)); }
function clearMods() { state.combat.mods = []; }
function resetAll() { const rank = state.combat.rank; Object.assign(state.combat, defaultCombat(), { rank }); flushCombat(); toast('Zurückgesetzt'); } // Rang bleibt (hängt am Level)
function toggleResistMode() {
  if (!state.combat.resistManual) { state.combat.resistVal = resistShown.value; state.combat.resistManual = true; state.combat.resistMode = resistIsBoost.value ? 'boost' : 'resist'; }
  state.combat.resistMode = state.combat.resistMode === 'boost' ? 'resist' : 'boost';
}
/** Eingabe in Resist ODER Boost — der jeweils andere Wert fällt dabei weg. */
function onResistInput(e, mode = 'resist') {
  state.combat.resistManual = true; state.combat.resistMode = mode; state.combat.resistVal = e.target.value;
}
function resistAuto() { state.combat.resistManual = false; state.combat.resistVal = ''; }
function pickEnemySchool(s) { state.combat.enemySchool = state.combat.enemySchool === s ? null : s; }


// ── Eigener Ziffernblock (iPad: keine reine Zahlentastatur im System) ──
const PAD_SEL = 'input[inputmode="numeric"], input[inputmode="decimal"], input[data-im]';
const padActive = computed(() => padWanted(state.settings.numpad, navigator));
let padEl = null, padFresh = false, padSyncRaf = 0;
/** Zahlenfelder bekommen inputmode="none" (keine Systemtastatur) bzw. ihren Modus zurück. */
function syncPadInputs() {
  padSyncRaf = 0;
  for (const el of document.querySelectorAll(PAD_SEL)) {
    if (padActive.value) { if (!el.dataset.im) el.dataset.im = el.inputMode; el.inputMode = 'none'; }
    else if (el.dataset.im) { el.inputMode = el.dataset.im; delete el.dataset.im; }
  }
}
const schedulePadSync = () => { if (!padSyncRaf) padSyncRaf = requestAnimationFrame(syncPadInputs); };
function padLabelOf(el) {
  return el.getAttribute('aria-label') || el.closest('label')?.querySelector('span')?.textContent?.trim() || 'Zahl';
}
function onPadFocus(e) {
  const el = e.target;
  if (!padActive.value || !(el instanceof HTMLInputElement) || !el.matches(PAD_SEL)) return;
  padEl = el; padFresh = true;
  // In Fenstern (Formular eigene Karte, Kartenauswahl …) liegt der Block ÜBER dem
  // Fenster — im Fluss der Seite wäre er dahinter verdeckt (gemeldet: auf dem iPad
  // ließ sich beim Anlegen einer eigenen Karte kein Schaden eingeben).
  const overlay = !!el.closest('.sheet-bg, .update-bg');
  state.pad = { label: padLabelOf(el), decimal: (el.dataset.im || el.inputMode) === 'decimal', overlay };
  document.documentElement.classList.toggle('pad-overlay', overlay);
  nextTick(() => {
    const pad = document.querySelector('.numpad');
    if (pad) document.documentElement.style.setProperty('--np-h', pad.offsetHeight + 'px');
    if (overlay) setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 120);
  });
}
function onPadBlur() {
  setTimeout(() => {
    if (padEl && document.activeElement !== padEl) { padEl.dispatchEvent(new Event('change', { bubbles: true })); padEl = null; state.pad = null; document.documentElement.classList.remove('pad-overlay'); }
  }, 0);
}
function padPress(key) {
  if (!padEl) return;
  padEl.value = applyKey(padEl.value, key, { decimal: state.pad?.decimal, fresh: padFresh });
  padFresh = false;
  padEl.dispatchEvent(new Event('input', { bubbles: true }));
}
function padNext() {
  if (!padEl) return;
  const all = [...document.querySelectorAll(PAD_SEL)].filter((el) => el.offsetParent);
  const next = all[all.indexOf(padEl) + 1];
  padEl.dispatchEvent(new Event('change', { bubbles: true }));
  if (next) next.focus(); else padEl.blur();
}
function padDone() { padEl?.blur(); }
function initNumpad() {
  document.addEventListener('focusin', onPadFocus);
  document.addEventListener('focusout', onPadBlur);
  new MutationObserver(schedulePadSync).observe(document.getElementById('app'), { childList: true, subtree: true });
  watch(padActive, (v) => { syncPadInputs(); if (!v) { padEl?.blur(); state.pad = null; } log('app', 'Ziffernblock', { aktiv: v, modus: state.settings.numpad }); }, { immediate: true });
}

// ── Gegner-Tabelle (Einstellungen) ──
const PAIR_LABEL = { own: 'eigene Schule', opp: 'Gegenschule', balance: 'Balance-Schwäche', other: '' };
const enemyRows = computed(() => SCHOOLS.map((mine) => {
  const c = cellValue(state.settings.enemyRules, state.settings.enemyOverrides, state.enemyEdit.tier, state.enemyEdit.school, mine, state.combat.rank);
  const kind = pairKind(state.enemyEdit.school, mine);
  return { mine, abs: Math.abs(c.value), boost: c.value < 0, manual: c.source === 'manual', formula: c.formula, kind, kindLabel: PAIR_LABEL[kind] };
}));
const overrides = computed(() => overrideCount(state.settings.enemyOverrides));
/** Manuelle Korrektur eines Feldes (bleibt, auch wenn die Formel sich ändert). */
function setEnemyValue(mine, abs, boost) {
  state.settings.enemyOverrides = setOverride(state.settings.enemyOverrides, state.enemyEdit.tier, state.enemyEdit.school, mine, abs, boost ? -1 : 1);
}
function resetEnemyCell(mine) { state.settings.enemyOverrides = clearOverride(state.settings.enemyOverrides, state.enemyEdit.tier, state.enemyEdit.school, mine); }
function setRule(key, v) {
  const r = sanitizeRules(state.settings.enemyRules);
  r[state.enemyEdit.tier][key] = v;
  state.settings.enemyRules = sanitizeRules(r);
}
function setRuleMode(mode) { state.settings.enemyRules = sanitizeRules({ ...state.settings.enemyRules, mode }); log('app', 'Gegner-Formel', { mode }); }
function resetEnemyTable() {
  state.settings.enemyRules = sanitizeRules(null); state.settings.enemyOverrides = { mob: {}, boss: {} };
  toast('Formel und Korrekturen zurückgesetzt'); log('app', 'Gegner-Tabelle zurückgesetzt');
}
function clearAllOverrides() { state.settings.enemyOverrides = { mob: {}, boss: {} }; toast('Alle Korrekturen entfernt'); }

function openPicker(mode, kind = null) {
  const kinds = kind === 'pos' ? POS_KINDS : kind === 'neg' ? NEG_KINDS : null;
  state.picker = { mode, kind: kinds ? null : kind, kinds, query: '', schoolFilter: null };
  // Kein Autofokus (Nutzerwunsch): erst die Liste zeigen, die Tastatur kommt nur beim Antippen der Suche.
}
function closePicker() { state.picker = null; }
// Tipp neben/zwischen die Felder eines Fensters (Kartenauswahl, eigene Karte):
// nur die Tastatur bzw. den Ziffernblock schließen — das Fenster bleibt offen
// (Nutzerwunsch: ein versehentlicher Tipp daneben warf die ganze Eingabe weg).
// Geschlossen wird ausschließlich über das X.
const SHEET_INTERACTIVE = 'input, textarea, select, button, label, a, [role=button], .numpad';
function sheetTap(e) {
  if (e.target.closest?.(SHEET_INTERACTIVE)) return;
  const el = document.activeElement;
  if (el && el.matches?.('input, textarea, select')) el.blur();
}
function pickCard(c) { state.combat.mode = 'card'; state.combat.cardId = c.id; closePicker(); }
function pickEnchant(c) { state.combat.enchant = c ? c.id : null; closePicker(); }
/** Modifikator aus einer Karte — „applies two/three …“ legt ihn entsprechend oft an. */
function modsFromCard(c) {
  const base = { cardId: c.id, name: displayName(c), kind: c.kind, pct: c.pct, school: c.school ?? 'any', side: MOD_SIDE[c.kind] };
  if (c.kind === 'prism') Object.assign(base, { from: c.from || null, to: c.to || null, school: 'any' });
  return Array.from({ length: Math.max(1, Math.min(5, Number(c.count) || 1)) }, () => ({ uid: uid(), ...base }));
}
function addModCard(c) {
  state.combat.mods = insertMods(state.combat.mods, modsFromCard(c));
  closePicker();
}
/** Aus der Kartenübersicht direkt in den Rechner übernehmen. */
function useCard(c) {
  if (c.kind === 'damage') { state.combat.mode = 'card'; state.combat.cardId = c.id; }
  else if (c.kind === 'enchant') state.combat.enchant = c.id;
  else state.combat.mods = insertMods(state.combat.mods, modsFromCard(c));
  state.screen = 'calc';
  toast(`${displayName(c)} übernommen`);
}

// ── Eigene Karten ─────────────────────────────────────────────────────────────
function openForm(kind = 'damage') {
  state.form = { id: null, kind, name: '', school: kind === 'damage' ? school.value : 'any', pips: kind === 'damage' ? 4 : 0, perPip: false, dmgMode: 'fixed', min: '', max: '', dot: false, dotTotal: '', dotRounds: 3, pct: '', flat: '', img: null };
  closePicker();
}
function editCustom(c) {
  state.form = {
    id: c.id, kind: c.kind, name: c.name || c.en || '', school: c.school || 'any',
    dmgMode: c.max > c.min ? 'range' : 'fixed', min: c.min || '', max: c.max > c.min ? c.max : '',
    dot: !!c.dot, dotTotal: c.dot ? c.dot.total : '', dotRounds: c.dot ? c.dot.rounds : 3,
    pct: c.pct != null ? Math.abs(c.pct) : '', flat: c.flat || '',
    pips: c.pips === 'X' ? 4 : (c.pips || 0), perPip: !!c.perPip, img: state.images[c.id] || null,
  };
}
function saveForm() {
  const f = state.form;
  const num = (v) => Number(String(v).replace(',', '.'));
  if (!String(f.name).trim()) { toast('Bitte einen Namen eingeben'); return; }
  if (f.kind === 'damage') {
    if (!(num(f.min) > 0) && !(f.dot && num(f.dotTotal) > 0)) { toast('Bitte den Schaden eingeben'); return; }
    if (f.dmgMode === 'range' && num(f.max) < num(f.min)) { toast('„bis“ muss größer als „von“ sein'); return; }
  }
  if (!['damage', 'enchant'].includes(f.kind) && !(Math.abs(num(f.pct)) > 0)) { toast('Bitte einen Prozentwert eingeben'); return; }
  if (f.kind === 'enchant' && !(num(f.flat) > 0)) { toast('Bitte den Bonus eingeben'); return; }
  const sign = NEGATIVE_KINDS.includes(f.kind) ? -1 : 1;
  const c = makeCustom({
    id: f.id || undefined, kind: f.kind, name: f.name, school: f.school,
    min: f.min, max: f.dmgMode === 'range' ? f.max : f.min,
    dotTotal: f.kind === 'damage' && f.dot ? f.dotTotal : '', dotRounds: f.dotRounds,
    pct: sign * Math.abs(num(f.pct) || 0), flat: f.flat, pips: f.pips, perPip: f.kind === 'damage' && f.perPip,
  });
  if (f.img) state.images[c.id] = f.img; else delete state.images[c.id];
  const i = state.custom.findIndex((x) => x.id === c.id);
  if (i >= 0) state.custom.splice(i, 1, c); else state.custom.push(c);
  log('app', i >= 0 ? 'Eigene Karte geändert' : 'Eigene Karte angelegt', { kind: c.kind });
  state.form = null;
  toast(`„${c.name}" gespeichert`);
}
function deleteFormCard() {
  const id = state.form && state.form.id;
  if (!id) return;
  if (!confirm('Eigene Karte löschen?')) return;
  state.custom = state.custom.filter((c) => c.id !== id);
  delete state.images[id];
  if (state.combat.cardId === id) state.combat.cardId = null;
  if (state.combat.enchant === id) state.combat.enchant = null;
  state.form = null;
}
function deleteCustom(id) {
  if (!confirm('Eigene Karte löschen?')) return;
  state.custom = state.custom.filter((c) => c.id !== id);
  if (state.combat.cardId === id) state.combat.cardId = null;
  if (state.combat.enchant === id) state.combat.enchant = null;
}

// ── Kartenbilder (eigene Screenshots, verkleinert, nur lokal) ──────────────
let imageTarget = null;
function cardImg(c) { return (c && state.images[c.id]) || null; }
async function readImage(ev) {
  const file = ev.target.files && ev.target.files[0];
  ev.target.value = '';
  if (!file) return null;
  try { return await Store.imageToDataUrl(file); } catch (e) { log('error', 'Bild nicht lesbar', e); toast('Bild nicht lesbar'); return null; }
}
async function pickFormImage(ev) { const d = await readImage(ev); if (d && state.form) state.form.img = d; }
function chooseImageFor(c) { imageTarget = c.id; document.getElementById('img-input')?.click(); }
async function onImageInput(ev) {
  const d = await readImage(ev);
  if (d && imageTarget) { state.images[imageTarget] = d; log('app', 'Kartenbild gesetzt'); toast('Bild gespeichert'); }
  imageTarget = null;
}
function removeImage(id) { delete state.images[id]; }

// ── Profile ───────────────────────────────────────────────────────────────────
function addProfile() {
  const p = Store.newProfile('Zauberer ' + (state.profiles.length + 1), profile.value.school);
  state.profiles.push(p); state.activeId = p.id;
  toast('Profil angelegt');
}
function deleteProfile(id) {
  if (state.profiles.length < 2) { toast('Mindestens ein Profil bleibt'); return; }
  if (!confirm('Profil wirklich löschen?')) return;
  state.profiles = state.profiles.filter((p) => p.id !== id);
  if (state.activeId === id) state.activeId = state.profiles[0].id;
}
function copyStatsToAll() {
  const src = profile.value.stats[profile.value.school];
  for (const s of SCHOOLS) profile.value.stats[s] = { ...src };
  toast(`Werte von ${schoolName(profile.value.school)} für alle Schulen übernommen`);
}
function numInput(obj, key, ev) { const v = Number(String(ev.target.value).replace(',', '.')); obj[key] = Number.isFinite(v) ? v : 0; }

// ── Daten ─────────────────────────────────────────────────────────────────────
function resetCurve() { state.settings.curve = JSON.parse(JSON.stringify(DEFAULT_CURVE)); toast('Formel-Konstanten zurückgesetzt'); }
async function exportBackup() {
  flushCombat();
  const b = Store.collectBackup();
  log('storage', 'Sicherung exportiert', { keys: Object.keys(b.data).length });
  await Store.downloadJson(b, `w101-schaden-sicherung-${new Date().toISOString().slice(0, 10)}.json`);
}
async function importFile(ev) {
  const file = ev.target.files && ev.target.files[0];
  ev.target.value = '';
  if (!file) return;
  state.busy = 'Datei wird gelesen …';
  const t0 = performance.now();
  try {
    const data = await Store.readFileAsJson(file);
    if (data.kind === Store.BACKUP_KIND) {
      if (!confirm('Sicherung einspielen? Der aktuelle Stand wird komplett ersetzt.')) return;
      const r = Store.applyBackup(data);
      log('storage', 'Sicherung eingespielt', r);
      location.reload();
      return;
    }
    if (data.kind === 'w101-wiki-export') {
      state.busy = `${(data.pages || []).length} Wiki-Seiten werden ausgewertet …`;
      const [de, manual] = await Promise.all([
        fetch('./data/names-de.json').then((r) => r.json()).catch(() => ({ names: [] })),
        fetch('./data/de-map.json').then((r) => r.json()).catch(() => ({})),
      ]);
      const { cards, skipped } = buildCards(data, de.names || [], manual);
      addImported(cards.map(({ deGuess, ...c }) => c), data, skipped.length, t0);
    } else if (Array.isArray(data.cards)) {
      addImported(data.cards, data, 0, t0);
    } else throw new Error('unbekanntes Dateiformat');
  } catch (e) {
    log('error', 'Import fehlgeschlagen', e);
    toast('Import fehlgeschlagen: ' + e.message);
  } finally { state.busy = ''; }
}
/** Neue Karten zum bisherigen Import hinzufügen — ohne Dubletten (Nutzerwunsch). */
function addImported(incoming, data, unreadable, t0) {
  const r = mergeImported(state.imported?.cards || [], incoming, state.hidden);
  state.imported = { meta: { ...(state.imported?.meta || {}), source: data.source, exportedAt: data.exportedAt, importedAt: new Date().toISOString(), files: (state.imported?.meta?.files || 0) + 1 }, cards: r.cards };
  if (!Store.save(KEYS.IMPORTED, state.imported)) toast('Speicher voll — Import gilt nur bis zum Neustart');
  log('storage', 'Kartendaten importiert', { incoming: incoming.length, added: r.added, updated: r.updated, same: r.same, deletedSkipped: r.skipped, unreadable, total: r.cards.length, tookMs: Math.round(performance.now() - t0) });
  const parts = [`${r.added} neu`];
  if (r.updated) parts.push(`${r.updated} aktualisiert`);
  if (r.same) parts.push(`${r.same} schon vorhanden`);
  if (r.skipped) parts.push(`${r.skipped} von dir gelöscht`);
  state.importReport = { ...r, cards: undefined, unreadable, total: r.cards.length };
  toast('Import: ' + parts.join(' · '));
}
/** Einzelne Karte löschen — eigene, importierte und ausgelieferte. */
function deleteCard(c) {
  if (!confirm(`„${displayName(c)}“ löschen?`)) return;
  if (c.custom) { state.custom = state.custom.filter((x) => x.id !== c.id); }
  else {
    if (state.imported?.cards) { state.imported.cards = state.imported.cards.filter((x) => x.id !== c.id); Store.save(KEYS.IMPORTED, state.imported); }
    if (!state.hidden.includes(c.id)) state.hidden = [...state.hidden, c.id];
  }
  log('app', 'Karte gelöscht', { id: c.id, custom: !!c.custom });
  toast('Gelöscht');
}
/** Deutschen Namen einer Karte korrigieren (leer = zurück auf automatisch). */
function renameCard(c) {
  const v = prompt(`Deutscher Name für „${c.en}“ (leer = automatisch):`, c.de || '');
  if (v === null) return;
  const name = v.trim();
  const next = { ...state.deNames };
  if (name) next[c.id] = name; else delete next[c.id];
  state.deNames = next;
  log('app', 'Kartenname korrigiert', { id: c.id, reset: !name });
}
function restoreHidden() {
  state.hidden = []; toast('Gelöschte Karten werden bei ausgelieferten Daten und beim nächsten Import wieder angezeigt');
}
function clearImported() {
  if (!confirm('Importierte Kartendaten löschen?')) return;
  state.imported = null; Store.remove(KEYS.IMPORTED);
}
async function copyBookmarklet() {
  const code = bookmarklet();
  try { await navigator.clipboard.writeText(code); toast('Lesezeichen-Code kopiert'); }
  catch { prompt('Code kopieren:', code); }
}

// ── Update / Was ist neu ──────────────────────────────────────────────────────
let swReg = null;
async function checkForUpdate() {
  if (!swReg) { toast('Update-Prüfung nur in der installierten App möglich'); return; }
  state.busy = 'Suche nach Updates …';
  const t0 = performance.now();
  try {
    const r = await checkRegistration(swReg);
    log('sw', 'Update-Prüfung', { result: r, tookMs: Math.round(performance.now() - t0) });
    if (r === 'ready') state.updateReady = true;
    else toast('Du hast die neueste Version (' + BUILD + ')');
  } catch (e) { log('sw', 'Update-Prüfung fehlgeschlagen', e); toast('Keine Verbindung — später erneut versuchen'); }
  finally { state.busy = ''; }
}
let lastAutoCheck = 0;
async function autoUpdateCheck(reason) {
  const t0 = performance.now();
  const r = await silentCheck(swReg, { last: lastAutoCheck });
  if (r === 'skip') return r;
  lastAutoCheck = Date.now();
  // Minütliche Prüfungen nicht protokollieren, solange nichts passiert (Protokoll bleibt lesbar).
  if (reason !== 'interval' || r !== 'current') log('sw', 'Automatische Update-Prüfung', { reason, result: r, tookMs: Math.round(performance.now() - t0) });
  if (r === 'ready') state.updateReady = true;
  return r;
}
function restartForUpdate() {
  if (!swReg?.waiting) return location.reload();
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
  swReg.waiting.postMessage({ type: 'SKIP_WAITING' });
}
/** Kompletter Änderungsverlauf auf Abruf (Einstellungen ▸ Daten). */
function showChangelog() { state.whatsNewAll = true; state.whatsNew = CHANGELOG.slice(); log('app', 'Änderungsverlauf geöffnet', { entries: CHANGELOG.length }); }
function maybeShowWhatsNew() {
  const seen = Store.load(KEYS.SEEN_VERSION, null);
  state.whatsNew = newEntries(CHANGELOG, seen);
  Store.save(KEYS.SEEN_VERSION, BUILD);
}

// ── Darstellung ───────────────────────────────────────────────────────────────
const schoolName = (s) => (s === 'any' ? 'Alle Schulen' : SCHOOL_DE[s] || s || '–');
const ic = (n, size) => icon(n, { size });
function cardSummary(c) {
  if (!c) return '';
  if (c.kind === 'damage') {
    const parts = [];
    if (c.max) parts.push((c.min === c.max ? fmt(c.min) : `${fmt(c.min)}–${fmt(c.max)}`) + (c.perPip ? ' je Pip' : ''));
    if (c.dot) parts.push(`${fmt(c.dot.total)} über ${c.dot.rounds} Runden`);
    return parts.join(' + ') + (c.note ? ` · ${c.note}` : '');
  }
  if (c.kind === 'enchant') return `+${fmt(c.flat)} Schaden`;
  if (c.kind === 'prism') return `${schoolName(c.from)} → ${schoolName(c.to)}${c.aoe ? ' · alle Gegner' : ''}`;
  const sch = Array.isArray(c.school) ? c.school.map(schoolName).join(' + ') : schoolName(c.school ?? 'any');
  return `${c.count > 1 ? c.count + ' × ' : ''}${c.pct > 0 ? '+' : ''}${c.pct} %${c.kind === 'pierce' ? ' Pierce' : ''} · ${sch}`;
}
/** Verweis „mit DoT“ unter dem Urteil. */
function dotText(d) {
  const k = d.after ?? d.rounds;
  const r = k === 0 ? 'schon ohne DoT' : `nach ${k} ${k === 1 ? 'Runde' : 'Runden'}`;
  if (d.state === 'sure') return `Mit DoT reicht es sicher (${r})`;
  if (d.state === 'maybe') return `Mit DoT reicht es evtl. (${r})`;
  if (d.state === 'crit') return `Mit DoT reicht es nur mit Krit (${r})`;
  return `Auch mit DoT fehlen ${fmt(d.missing.normal)} · Krit ${d.missing.crit ? fmt(d.missing.crit) : 'reicht'}`;
}
function range(r) { return !r ? '–' : r.min === r.max ? fmt(r.min) : `${fmt(r.min)} – ${fmt(r.max)}`; }
function verdictText(v, r) {
  if (!v) return '';
  if (v.state === 'sure') return 'Reicht sicher';
  if (v.state === 'maybe') return `Reicht zu ${Math.round(v.chance * 100)} %`;
  return `Fehlen ${fmt(Number(state.combat.hp) - r.max)}`;
}
function stepText(s) {
  const label = STEP_LABEL[s.key] || s.key;
  if (s.key === 'prism') return { label: 'Prisma', how: `${schoolName(s.from)} → ${schoolName(s.to)}`, value: fmt(s.value) };
  let how = s.factor ? `× ${s.factor.toLocaleString('de-DE', { maximumFractionDigits: 4 })}` : s.add ? `${s.add > 0 ? '+' : '−'} ${fmt(Math.abs(s.add))}` : '';
  if (s.pierced) how += ` (durchstochen ${fmtPct(s.pierced)} %)`;
  if (s.key === 'resist' && s.pierce != null) how += ` (Pierce übrig ${fmtPct(s.pierce)} %)`;
  return { label: s.name && s.name !== label ? `${label}: ${s.name}` : label, how, value: fmt(s.value) };
}
const modLabel = (m) => (m.cardId ? m.name : m.name === 'Verstärkung' || m.name === 'Schwächung' ? m.name : (QUICK_KINDS.find((q) => q.kind === m.kind)?.label || KINDS[m.kind]));

const SCHOOL_COLOR = { fire: '#ff6a3d', ice: '#5ccfff', storm: '#b07cff', myth: '#ffd23d', life: '#4dea8a', death: '#c3c9d6', balance: '#f0a95b', sun: '#ffb347', moon: '#c9b6ff', star: '#ffe36e', shadow: '#9a86c8', any: '#8b97b5' };
const schoolColor = (s) => SCHOOL_COLOR[s] || SCHOOL_COLOR.any;

/** Zahl, die weich auf den neuen Wert zuläuft (nur Text, kein Layout-Sprung). */
const AnimNum = {
  props: { v: { type: Number, default: 0 } },
  data() { return { shown: this.v }; },
  watch: {
    v(to, from) {
      cancelAnimationFrame(this._raf);
      const start = performance.now();
      const a = Number(from) || 0;
      const dur = 320;
      const step = (now) => {
        const t = Math.min(1, (now - start) / dur);
        const e = 1 - Math.pow(1 - t, 3);
        this.shown = Math.round(a + (to - a) * e);
        if (t < 1) this._raf = requestAnimationFrame(step);
      };
      this._raf = requestAnimationFrame(step);
    },
  },
  beforeUnmount() { cancelAnimationFrame(this._raf); },
  template: '<span class="anum">{{ shown.toLocaleString(\'de-DE\') }}</span>',
};

const App = {
  components: { AnimNum },
  setup() {
    return {
      state, profile, card, attack, summary, dotSummary, dotSum, fmtFactor, school, schoolLocked, stats, result, enchant, enchantList, pickerResults, browseResults, counts, sortedMods, canReorder, modTag, toggleArmor, armorInfo, armorLine, toggleQuickKind, piercedBy, fmtPct, modPhase, modGripDown, modGripMove, modGripUp, resistValue,
      SCHOOLS, KINDS, QUICK_KINDS, KIND_HELP, NEGATIVE_KINDS, needsSchool, QUICK_STEPS, SOURCE_LABEL, BROWSE_KINDS, SETTINGS_TABS, BUILD,
      ic, fmt, schoolName, dotText, displayName, cardSummary, range, verdictText, stepText, modLabel,
      isFavCard, toggleCardFav, showChangelog, padActive, padPress, padNext, padDone, autoResist, resistShown, resistIsBoost, onResistInput, resistAuto, resShown, boostShown, pickEnemySchool, enemyRows, setEnemyValue, resetEnemyTable, resetEnemyCell, setRule, setRuleMode, overrides, hitSchool, quickPrism, prismPossible, togglePrism, stepRank, MAX_RANK, PRISM_TO, clearAllOverrides, favorites, toggleFav, resetFavs, addCustomPct, toggleResistMode,
      setMode, selectProfile, addQuick, flipSign, removeMod, modActive, clearMods, resetAll,
      openPicker, closePicker, sheetTap, pickCard, pickEnchant, addModCard, useCard,
      openForm, saveForm, deleteCustom, editCustom, deleteFormCard, toggleRange, cardImg, pickFormImage, chooseImageFor, onImageInput, removeImage, schoolColor, addProfile, deleteProfile, copyStatsToAll, numInput,
      resetCurve, exportBackup, importFile, clearImported, deleteCard, restoreHidden, renameCard, copyBookmarklet, exportLogToFile,
      checkForUpdate, restartForUpdate,
    };
  },
  template: `
<div class="app" :style="{ '--acc': schoolColor(school) }">
  <div class="bg-glow" aria-hidden="true"></div>
  <input id="img-input" type="file" accept="image/*" hidden @change="onImageInput">
  <!-- ═══════════ SCHNELLRECHNER (Startbildschirm) ═══════════ -->
  <section v-if="state.screen==='calc'" class="screen calc">
    <header class="topbar appbar">
      <div class="brand"><img src="./icons/icon-192.png" alt="">
        <div class="brand-text"><b>Schadensrechner</b>
          <small class="prof-tag" :class="'t-' + school"><span v-html="ic(school, 11)"></span>{{ profile.name }} · {{ fmt(stats.damage) }} % · Pierce {{ fmt(stats.pierce) }} %</small>
        </div>
      </div>
      <button class="icon-btn settings-btn" @click="state.screen='settings'" aria-label="Einstellungen" v-html="ic('gear', 20)"></button>
    </header>

    <div class="calc-body">
      <!-- Kampfwerte: alles Wichtige in EINER Zeile (Nutzerwunsch: ohne Scrollen) -->
      <div class="block strip-block">
        <div class="strip-head">
          <div class="seg mini mode-seg">
            <button :class="{ on: state.combat.mode==='quick' }" @click="setMode('quick')">Grundschaden</button>
            <button :class="{ on: state.combat.mode==='card' }" @click="setMode('card')">Karte</button>
          </div>
          <button class="link-btn reset-link" @click="resetAll" aria-label="Alles zurücksetzen"><span v-html="ic('x', 13)"></span>Leeren</button>
        </div>
        <template v-if="state.combat.mode==='card'">
          <button class="card-btn slim" :class="card ? 'has s-' + school : ''" @click="openPicker('card')">
            <template v-if="card">
              <img v-if="cardImg(card)" class="card-thumb" :src="cardImg(card)" alt="">
              <span v-else class="school-dot" :class="'s-' + (card.school || 'any')" v-html="ic(card.school || 'any', 18)"></span>
              <span class="cb-main">
                <span class="cb-name">{{ displayName(card) }}</span>
                <span class="cb-sub">{{ card.pips }} Pips · {{ cardSummary(card) }}</span>
              </span>
            </template>
            <span v-else class="cb-empty"><span v-html="ic('search', 18)"></span>Karte suchen (deutsch oder englisch)</span>
          </button>
          <div v-if="needsSchool" class="chip-row school-row">
            <button v-for="s in SCHOOLS" :key="s" class="chip school-chip" :class="['s-' + s, { on: school===s }]" @click="state.combat.school=s" v-html="ic(s, 16)" :aria-label="schoolName(s)"></button>
          </div>
          <div v-if="card && card.perPip" class="pips-row">
            <span class="row-label">Pips</span>
            <button class="step" @click="state.combat.pips=Math.max(1,state.combat.pips-1)">−</button>
            <b class="pips-val">{{ state.combat.pips }}</b>
            <button class="step" @click="state.combat.pips++">+</button>
          </div>
        </template>
        <div class="enemy-row" role="group" aria-label="Gegner: Schule und Boss">
          <button v-for="s in SCHOOLS" :key="s" class="chip school-chip enemy-chip" :class="['s-' + s, { on: state.combat.enemySchool===s }]" @click="pickEnemySchool(s)" v-html="ic(s, 15)" :aria-label="'Gegner ' + schoolName(s)"></button>
          <span class="enemy-sep" aria-hidden="true"></span>
          <button class="chip boss-chip" :class="{ on: state.combat.boss }" @click="state.combat.boss = !state.combat.boss" :aria-pressed="state.combat.boss">Boss</button>
        </div>
        <div class="strip" :class="[{ armor: state.combat.armorOn }, 'n' + ((state.combat.mode==='quick' ? (state.combat.useRange ? 2 : 1) : 0) + 2 + (state.combat.armorOn ? 1 : 0))]">
          <template v-if="state.combat.mode==='quick'">
            <div class="tile t-dmg">
              <div class="tile-top"><span class="tile-label">{{ state.combat.useRange ? 'Von' : 'Schaden' }}</span><button class="range-toggle" :class="{ on: state.combat.useRange }" @click="toggleRange" :aria-label="state.combat.useRange ? 'Fester Wert' : 'Spanne (von–bis)'">{{ state.combat.useRange ? '1' : '↔' }}</button></div>
              <input inputmode="numeric" v-model="state.combat.baseMin" placeholder="600" class="base-input" aria-label="Grundschaden">
            </div>
            <label v-if="state.combat.useRange" class="tile t-dmg"><span>Bis</span><input inputmode="numeric" v-model="state.combat.baseMax" placeholder="700" class="base-max" aria-label="Grundschaden bis"></label>
          </template>
          <div class="tile t-hp">
            <div class="tile-top"><span class="tile-label">Leben</span><button class="armor-toggle" :class="{ on: state.combat.armorOn }" @click="toggleArmor" :aria-label="state.combat.armorOn ? 'Rüstung entfernen' : 'Rüstung hinzufügen'" :aria-pressed="state.combat.armorOn"><span v-html="ic('shield', 12)"></span><i v-if="!state.combat.armorOn">+</i></button></div>
            <input inputmode="numeric" v-model="state.combat.hp" placeholder="—" class="hp-input" aria-label="Leben des Gegners">
          </div>
          <transition name="tilein">
            <div v-if="state.combat.armorOn" class="tile t-armor">
              <div class="tile-top"><span class="tile-label">Rüstung</span><button class="armor-x" @click="toggleArmor" aria-label="Rüstung entfernen" v-html="ic('x', 11)"></button></div>
              <input inputmode="numeric" v-model="state.combat.armor" placeholder="—" class="armor-input" aria-label="Rüstung des Gegners">
            </div>
          </transition>
          <div class="tile t-res" :class="{ manual: state.combat.resistManual }">
            <div class="tile-top rb-top">
              <span class="tile-label rb-l-res">Resist</span><span class="tile-label rb-l-boost">Boost</span>
              <button v-if="state.combat.resistManual" class="res-tag res-reset" @click="resistAuto" aria-label="Zurück auf automatisch (Gegner-Tabelle)">↺</button>
            </div>
            <div class="rb-pair">
              <label class="rb rb-res" :class="{ on: resShown !== '' }"><input inputmode="decimal" :value="resShown" @input="onResistInput($event, 'resist')" placeholder="0" class="resist-input" aria-label="Resist in Prozent"><em>%</em></label>
              <label class="rb rb-boost" :class="{ on: boostShown !== '' }"><input inputmode="decimal" :value="boostShown" @input="onResistInput($event, 'boost')" placeholder="0" class="boost-input" aria-label="Boost in Prozent"><em>%</em></label>
            </div>
          </div>
        </div>
        <div class="strip-opts">
          <div class="opt rank-opt" :class="{ on: !!state.combat.enemySchool }" role="group" aria-label="Gegner-Rang">
            <button class="rk-step rank-minus" @click="stepRank(-1)" aria-label="Rang niedriger">−</button><span>Rang <b class="rank-val">{{ state.combat.rank }}</b></span><button class="rk-step rank-plus" @click="stepRank(1)" aria-label="Rang höher">+</button>
          </div>
          <button class="opt prism-btn" :class="{ on: !!quickPrism }" :disabled="!prismPossible && !quickPrism" @click="togglePrism"><template v-if="quickPrism">→ {{ schoolName(PRISM_TO[school]) }}</template><template v-else>Prisma</template></button>
          <button class="opt enchant-btn" :class="{ on: !!enchant }" @click="openPicker('enchant')"><span>Verz.</span><b>{{ enchant ? displayName(enchant) + ' +' + enchant.flat : 'keine' }}</b></button>
        </div>
      </div>

      <!-- Schnell-Multiplikatoren: nur Richtung + gängige Werte groß, Rest eingeklappt -->
      <div class="block quick-block">
        <!-- EINE Zeile: Richtung (Umschalter) · Favoriten · Mehr (Nutzerwunsch: platzsparend) -->
        <div class="quick-row" :class="{ neg: state.combat.quickSign < 0 }">
          <button class="sign-toggle" :data-sign="state.combat.quickSign < 0 ? 'neg' : 'pos'" @click="flipSign" :aria-label="state.combat.quickSign < 0 ? 'Schwächung — antippen für Verstärkung' : 'Verstärkung — antippen für Schwächung'">
            <span class="st-sym" :key="state.combat.quickSign">{{ state.combat.quickSign < 0 ? '−' : '+' }}</span>
            <small>{{ state.combat.quickSign < 0 ? 'Schw.' : 'Verst.' }}</small>
          </button>
          <div class="quick-main" :class="{ neg: state.combat.quickSign < 0 }">
            <button v-for="(v, i) in favorites" :key="state.combat.quickSign + ':' + v" class="qv big fav" :style="{ '--i': i }" @click="addQuick(v, $event)">{{ state.combat.quickSign < 0 ? '−' : '+' }}{{ v }}</button>
            <span v-if="!favorites.length" class="muted small">Keine Favoriten — unter ⋯ mit ★ festlegen.</span>
          </div>
          <button class="more-btn" :class="{ on: state.quickMore }" @click="state.quickMore = !state.quickMore" :aria-expanded="state.quickMore" aria-label="Weitere Werte und Favoriten"><span v-if="state.quickMore" class="mb-x" v-html="ic('x', 16)"></span><template v-else><i></i><i></i><i></i></template></button>
        </div>
        <div v-if="state.quickMore" class="more-panel quick-more">
          <div class="fav-bar">
            <button class="chip fav-edit" :class="{ on: state.favEdit }" @click="state.favEdit = !state.favEdit"><span class="star">★</span> {{ state.favEdit ? 'Fertig' : 'Favoriten bearbeiten' }}</button>
            <button v-if="state.favEdit" class="link-btn fav-reset" @click="resetFavs">Standard</button>
          </div>
          <p v-if="state.favEdit" class="kind-hint">Werte antippen, um sie als Favorit oben anzuzeigen oder zu entfernen (je Richtung getrennt).</p>
          <div class="quick-grid" :class="['neg-' + (state.combat.quickSign < 0), { editing: state.favEdit }]">
            <button v-for="v in QUICK_STEPS" :key="v" class="qv" :class="{ isfav: favorites.includes(v) }" @click="state.favEdit ? toggleFav(v) : addQuick(v, $event)">{{ state.combat.quickSign < 0 ? '−' : '+' }}{{ v }}</button>
          </div>
          <div class="custom-pct">
            <input inputmode="decimal" v-model="state.customPct" placeholder="Eigener Wert, z. B. 33" class="custom-pct-input" aria-label="Eigener Prozentwert">
            <span class="unit">%</span>
            <button class="btn small ghost" @click="addCustomPct(false)">Hinzufügen</button>
            <button class="btn small ghost fav-add" @click="addCustomPct(true)" aria-label="Als Favorit speichern">★</button>
          </div>
          <div class="row-actions">
            <button class="link-btn from-cards" @click="openPicker('mod', state.combat.quickSign < 0 ? 'neg' : 'pos')"><span v-html="ic('search', 14)"></span> Aus Kartendaten</button>
            <button v-if="state.combat.mods.length" class="link-btn danger" @click="clearMods">Alle entfernen</button>
          </div>
        </div>
        <transition-group v-if="state.combat.mods.length" tag="ol" name="mlist" class="mod-list" :class="{ teach: canReorder && !state.settings.dragHintSeen }" aria-label="Angewendete Werte in Rechenreihenfolge (oben wirkt zuerst, am Griff ziehen zum Umsortieren)">
          <li v-for="(m, i) in sortedMods" :key="m.uid" class="mod-item" :data-phase="modPhase(m)" :class="['k-' + m.kind, { off: !modActive(m), neg: m.pct < 0, pierced: !!piercedBy[m.uid] }]">
            <span class="mod-grip" :class="{ none: !canReorder }" @touchstart.prevent @contextmenu.prevent @pointerdown.prevent="modGripDown($event, i)" @pointermove="modGripMove" @pointerup="modGripUp" @pointercancel="modGripUp" aria-label="Ziehen zum Umsortieren" v-html="ic('grip', 16)"></span>
            <span class="mod-n">{{ i + 1 }}</span>
            <span v-if="m.kind==='prism'" class="mod-pct prism-pct">→ {{ schoolName(m.to || PRISM_TO[school] || school) }}</span>
            <span v-else-if="piercedBy[m.uid]" class="mod-pct neg pierced-pct" :key="'p' + piercedBy[m.uid]">−{{ fmtPct(-m.pct - piercedBy[m.uid]) }} %<s>{{ m.pct }}</s></span>
            <span v-else class="mod-pct" :class="{ neg: m.pct < 0 }">{{ m.pct > 0 ? '+' : '' }}{{ m.pct }} %</span>
            <button v-if="m.kind==='quick' && m.pct < 0" class="mod-name mod-kind" :class="{ weak: m.qkind === 'weakness' }" @click="toggleQuickKind(m)" :aria-label="modTag(m) + ' — antippen zum Umschalten Schild/Schwäche'">{{ modTag(m) }}<span class="mk-swap">⇄</span></button>
            <span v-else class="mod-name">{{ m.cardId ? modLabel(m) : modTag(m) }}</span>
            <span v-if="piercedBy[m.uid]" class="pierce-chip" :title="'Durchstochen: ' + fmtPct(piercedBy[m.uid]) + ' % Pierce'"><span v-html="ic('pierce', 12)"></span>{{ fmtPct(piercedBy[m.uid]) }}</span>
            <button class="mod-del" @click="removeMod(m.uid)" :aria-label="modLabel(m) + ' entfernen'" v-html="ic('x', 15)"></button>
          </li>
        </transition-group>
      </div>

    </div>

    <!-- Ergebnis — EINE Anzeige: Spanne, Urteil, Krit, Faktor, DoT (Nutzerwunsch) -->
    <footer class="result" :class="[{ empty: !result }, summary.state ? 'v-' + summary.state : '']">
      <span v-if="summary.state" :key="'fx-' + summary.state" class="res-flash" aria-hidden="true"></span>
      <template v-if="result && result.normal">
        <div class="res-grid">
          <div class="res-left">
            <div class="res-head"><span class="res-label">Schaden</span><span v-if="summary.factor" class="res-factor">{{ fmtFactor(summary.factor) }}</span></div>
            <div class="res-val res-normal"><template v-if="result.normal.min === result.normal.max"><anim-num :v="result.normal.min" /></template><template v-else><anim-num :v="result.normal.min" /><span class="dash"> – </span><anim-num :v="result.normal.max" /></template></div>
            <div class="res-sub">Ø <b><anim-num :v="result.normal.avg" /></b><span v-if="result.dot"> · DoT <b class="res-dot">{{ fmt(result.dot.perRound) }}×{{ result.dot.rounds }}</b></span><button class="steps-toggle" :class="{ on: state.showSteps }" @click="state.showSteps=!state.showSteps" :aria-expanded="state.showSteps">Rechenweg <i>▾</i></button></div>
          </div>
          <div class="res-right">
            <span class="rline crit">Krit <b class="res-crit">{{ range(result.crit) }}</b></span>
            <span v-if="summary.state" class="res-verdict"><i class="vdot"></i>{{ summary.text }}</span>
            <span v-if="summary.missing && (summary.missing.normal.best || summary.missing.crit.best)" class="res-missing">
              fehlt <b class="miss-normal">{{ summary.missing.normal.best ? fmt(summary.missing.normal.best) : '–' }}</b> · Krit <b class="miss-crit">{{ summary.missing.crit.best ? fmt(summary.missing.crit.best) : 'reicht' }}</b>
            </span>
            <span v-if="dotSum" class="res-dottotal">Gesamt mit DoT <b class="dot-sum">{{ range(dotSum.normal) }}</b> · Krit <b class="dot-sum-crit">{{ range(dotSum.crit) }}</b></span>
        <span v-if="dotSummary" class="res-dotverdict" :class="'dv-' + dotSummary.state">{{ dotText(dotSummary) }}</span>
          </div>
        </div>
        <div v-if="armorInfo" class="res-armor"><i v-html="ic('shield', 11)"></i>{{ armorLine(armorInfo) }}</div>
      </template>
      <div v-else-if="result && result.dot" class="res-main">
        <div class="res-top"><span class="res-label">Schaden über Zeit</span></div>
        <div class="res-val"><anim-num :v="result.dot.perRound" /><span class="dash"> je Runde</span></div>
        <div class="res-chips"><span class="rchip">gesamt <b>{{ fmt(result.dot.total) }}</b></span><span class="rchip crit">Krit gesamt <b>{{ fmt(result.dot.critTotal) }}</b></span></div>
        <span v-if="armorInfo" class="res-armor"><i v-html="ic('shield', 11)"></i>{{ armorLine(armorInfo) }}</span>
        <span v-if="dotSummary" class="res-dotverdict" :class="'dv-' + dotSummary.state">{{ dotText(dotSummary) }}</span>
      </div>
      <div v-if="!result" class="res-empty">Grundschaden eingeben oder Karte wählen.</div>
      <button v-if="result && !result.normal" class="steps-toggle solo" :class="{ on: state.showSteps }" @click="state.showSteps=!state.showSteps" :aria-expanded="state.showSteps">Rechenweg <i>▾</i></button>
      <ol v-if="result && state.showSteps" class="steps">
        <li v-for="(s,i) in (result.normal ? result.normal.steps : result.dot.steps)" :key="i">
          <span class="st-label">{{ stepText(s).label }}</span><span class="st-how">{{ stepText(s).how }}</span><b class="st-val">{{ stepText(s).value }}</b>
        </li>
        <li v-if="armorInfo && result.normal" class="st-armor"><span class="st-label">Rüstung</span><span class="st-how">−{{ fmt(armorInfo.normal.used) }} von {{ fmt(armorInfo.armor) }}</span><b class="st-val">{{ fmt(armorInfo.normal.hp) }} aufs Leben</b></li>
        <template v-if="result.normal && result.dot">
          <li class="st-sec">Schaden über Zeit (ohne Schilde)</li>
          <li v-for="(s,i) in result.dot.steps" :key="'d' + i">
            <span class="st-label">{{ stepText(s).label }}</span><span class="st-how">{{ stepText(s).how }}</span><b class="st-val">{{ stepText(s).value }}</b>
          </li>
        </template>
        <li class="st-note">Durchschnittswurf, nach jedem Schritt abgerundet.</li>
      </ol>
    </footer>
  </section>

  <!-- ═══════════ EINSTELLUNGEN ═══════════ -->
  <section v-else class="screen settings">
    <header class="topbar">
      <button class="icon-btn back-btn" @click="state.screen='calc'" aria-label="Zurück" v-html="ic('back')"></button>
      <h1>Einstellungen</h1><span class="icon-btn"></span>
    </header>
    <nav class="tabs">
      <button v-for="t in SETTINGS_TABS" :key="t.id" class="tab" :class="['tab-' + t.id, { on: state.settingsTab===t.id }]" @click="state.settingsTab=t.id">{{ t.label }}</button>
    </nav>

    <!-- Profil -->
    <template v-if="state.settingsTab==='profile'">
      <div class="block">
        <div class="block-title">Deine Profile</div>
        <div class="list">
          <div v-for="p in state.profiles" :key="p.id" class="prof-row" :class="{ on: p.id===state.activeId }">
            <button class="prof-pick" @click="state.activeId=p.id"><span class="school-dot" :class="'s-' + p.school" v-html="ic(p.school, 18)"></span>{{ p.name }}</button>
            <button class="icon-btn small" @click="deleteProfile(p.id)" aria-label="Profil löschen" v-html="ic('trash', 18)"></button>
          </div>
        </div>
        <button class="btn ghost add-profile" @click="addProfile"><span v-html="ic('plus', 16)"></span> Profil hinzufügen</button>
      </div>
      <div class="block">
        <div class="block-title">Bearbeiten: {{ profile.name }}</div>
        <label class="field"><span>Name</span><input v-model="profile.name" maxlength="40" class="name-input"></label>
        <div class="field"><span>Hauptschule</span>
          <div class="chip-row">
            <button v-for="s in SCHOOLS" :key="s" class="chip school-chip" :class="['s-' + s, { on: profile.school===s }]" @click="profile.school=s" v-html="ic(s, 18)" :aria-label="schoolName(s)"></button>
          </div>
        </div>
        <p class="muted small">Werte aus deinem Charakterfenster (Statistik). Gespeichert wird sofort.</p>
        <table class="stat-table">
          <thead><tr><th>Schule</th><th>Schaden %</th><th>Pierce %</th><th>Absolut</th></tr></thead>
          <tbody>
            <tr v-for="s in SCHOOLS" :key="s" :class="'row-' + s">
              <td><span class="t-cell" :class="'t-' + s"><span v-html="ic(s, 16)"></span>{{ schoolName(s) }}</span></td>
              <td><input inputmode="decimal" :value="profile.stats[s].damage" @change="numInput(profile.stats[s],'damage',$event)" :class="'dmg-' + s"></td>
              <td><input inputmode="decimal" :value="profile.stats[s].pierce" @change="numInput(profile.stats[s],'pierce',$event)" :class="'pierce-' + s"></td>
              <td><input inputmode="numeric" :value="profile.stats[s].flat" @change="numInput(profile.stats[s],'flat',$event)"></td>
            </tr>
          </tbody>
        </table>
        <button class="btn ghost" @click="copyStatsToAll">Werte der Hauptschule für alle übernehmen</button>
        <label class="field"><span>Krit-Multiplikator (PvE meist 2)</span><input inputmode="decimal" :value="profile.critMult" @change="numInput(profile,'critMult',$event)" class="crit-input"></label>
      </div>
    </template>

    <!-- Karten -->
    <template v-else-if="state.settingsTab==='cards'">
      <div class="block">
        <div class="block-title">Kartenübersicht <span class="hint">{{ fmt(state.bundled.length + (state.imported ? state.imported.cards.length : 0) + state.custom.length) }} Karten</span></div>
        <label class="picker-search"><span v-html="ic('search', 18)"></span><input v-model="state.browse.query" placeholder="Suchen (deutsch oder englisch)" class="browse-search"></label>
        <div class="chip-row">
          <button v-for="k in BROWSE_KINDS" :key="k" class="chip" :class="['bk-' + k, { on: state.browse.kind===k }]" @click="state.browse.kind=k">{{ KINDS[k] }} <small>{{ counts[k] || 0 }}</small></button>
        </div>
        <div class="chip-row">
          <button v-for="s in SCHOOLS" :key="s" class="chip school-chip" :class="['s-' + s, { on: state.browse.school===s }]" @click="state.browse.school = state.browse.school===s ? null : s" v-html="ic(s, 16)" :aria-label="schoolName(s)"></button>
        </div>
        <div class="browse-list">
          <div v-for="c in browseResults" :key="c.id" class="pick browse-row">
            <img v-if="cardImg(c)" class="card-thumb sm" :src="cardImg(c)" alt="">
            <span v-else class="school-dot" :class="'s-' + (c.school || 'any')" v-html="ic(c.school || 'any', 18)"></span>
            <span class="pick-main">
              <span class="pick-name">{{ displayName(c) }}<small v-if="c.source && c.source!=='spell'" class="badge">{{ SOURCE_LABEL[c.source] }}</small><small v-if="c.deSource==='auto'" class="badge auto-badge" title="automatisch übersetzt">übersetzt</small></span>
              <span class="pick-sub"><span v-if="c.de && c.en && c.de!==c.en">{{ c.en }} · </span><span v-if="c.kind==='damage'">{{ c.pips }} Pips · </span>{{ cardSummary(c) }}</span>
            </span>
            <button class="icon-btn small" @click="useCard(c)" aria-label="Im Rechner verwenden" v-html="ic('plus', 18)"></button>
            <button v-if="c.custom" class="icon-btn small edit-btn" @click="editCustom(c)" aria-label="Bearbeiten" v-html="ic('edit', 16)"></button>
            <button v-if="!c.custom" class="icon-btn small rename-btn" @click="renameCard(c)" :aria-label="'Deutschen Namen für ' + c.en + ' ändern'" v-html="ic('edit', 16)"></button>
            <button v-if="!c.custom" class="icon-btn small img-btn" @click="chooseImageFor(c)" :aria-label="cardImg(c) ? 'Bild ersetzen' : 'Bild hinzufügen'" v-html="ic('image', 16)"></button>
            <button class="icon-btn small del-btn" @click="deleteCard(c)" :aria-label="displayName(c) + ' löschen'" v-html="ic('trash', 16)"></button>
          </div>
          <div v-if="!browseResults.length" class="empty">
            <p>Keine Karten in dieser Auswahl.</p>
            <p v-if="!state.bundled.length && !state.imported" class="muted small">Es sind noch keine Kartendaten geladen — siehe „Kartendaten importieren“ unten.</p>
          </div>
        </div>
      </div>
      <div class="block">
        <div class="block-title">Eigene Karte anlegen</div>
        <p class="muted small">Für alles, was in den Daten fehlt: Schadenskarte (mit Spanne und Schaden über Zeit), Klinge, Falle, Schild, Schwäche, Global, Aura oder Verzauberung.</p>
        <button class="btn" @click="openForm(state.browse.kind)"><span v-html="ic('plus', 16)"></span> Eigene Karte anlegen</button>
      </div>
      <div class="block">
        <div class="block-title">Kartendaten importieren</div>
        <p class="muted small">Ausgeliefert: {{ state.bundled.length }} · Importiert: {{ state.imported ? state.imported.cards.length : 0 }}<span v-if="state.imported && state.imported.meta"> (Stand {{ (state.imported.meta.exportedAt || state.imported.meta.importedAt || '').slice(0,10) }})</span> · Eigene: {{ state.custom.length }}</p>
        <ol class="howto-steps">
          <li>„Lesezeichen kopieren“ antippen.</li>
          <li>In Safari irgendeine Seite als Lesezeichen sichern (Teilen → Lesezeichen hinzufügen).</li>
          <li>Lesezeichen öffnen → „Bearbeiten“ → das neue Lesezeichen antippen → Adresse komplett löschen und den kopierten Code einfügen → Name z. B. „W101 Export“.</li>
          <li>wiki.wizard101central.com öffnen, dann das Lesezeichen „W101 Export“ antippen.</li>
          <li>Im Kasten deine Schulen ankreuzen (oder einzelne Karten auf Englisch eintragen) → „Starten“. Es holt nur Zauberkarten mit Schaden, Klingen, Fallen, Schilden, Global, Aura — etwa 2–5 Minuten je Schule. Bildschirm anlassen.</li>
          <li>Sperrt das Wiki zwischendurch: 15–30 Minuten warten, Seite neu laden, Lesezeichen erneut antippen → „Weitermachen“.</li>
          <li>Am Ende „Herunterladen“ (oder „Teilen / In Dateien sichern“).</li>
          <li>Hier „Datei importieren“ antippen und die gesicherte Datei wählen.</li>
        </ol>
        <div class="btn-row">
          <button class="btn ghost" @click="copyBookmarklet"><span v-html="ic('copy', 16)"></span> Lesezeichen kopieren</button>
          <label class="btn"><span v-html="ic('upload', 16)"></span> Datei importieren<input type="file" accept="application/json,.json" @change="importFile" hidden class="import-input"></label>
        </div>
        <p v-if="state.importReport" class="import-report">Letzter Import: <b>{{ state.importReport.added }}</b> neu<span v-if="state.importReport.updated"> · {{ state.importReport.updated }} aktualisiert</span><span v-if="state.importReport.same"> · {{ state.importReport.same }} schon vorhanden</span><span v-if="state.importReport.skipped"> · {{ state.importReport.skipped }} von dir gelöscht</span><span v-if="state.importReport.unreadable"> · {{ state.importReport.unreadable }} nicht lesbar</span> — jetzt {{ state.importReport.total }} importierte Karten.</p>
        <p class="kind-hint">Mehrere Exportdateien einfach nacheinander importieren: Karten, die es schon gibt, werden nicht doppelt angelegt.</p>
        <button v-if="state.hidden.length" class="btn ghost restore-hidden" @click="restoreHidden">Gelöschte Karten wiederherstellen ({{ state.hidden.length }})</button>
        <button v-if="state.imported" class="btn ghost" @click="clearImported">Importierte Daten löschen</button>
      </div>
    </template>

    <!-- Daten -->
    <template v-else-if="state.settingsTab==='data'">
      <div class="block">
        <div class="block-title">Zahleneingabe</div>
        <div class="seg mini numpad-mode">
          <button :class="{ on: state.settings.numpad==='auto' }" @click="state.settings.numpad='auto'">Auto (iPad)</button>
          <button :class="{ on: state.settings.numpad==='on' }" @click="state.settings.numpad='on'">Eigener Block</button>
          <button :class="{ on: state.settings.numpad==='off' }" @click="state.settings.numpad='off'">Systemtastatur</button>
        </div>
        <p class="kind-hint">Das iPad hat keine reine Zahlentastatur. „Auto“ zeigt dort einen eigenen Ziffernblock, auf dem iPhone die Zahlentastatur des Systems.</p>
      </div>
      <div class="block">
        <div class="block-title">Sicherung</div>
        <p class="muted small">Die Sicherung enthält alles: Profile, Einstellungen, eigene Karten, importierte Kartendaten, die aktuelle Auswahl im Rechner und das Diagnoseprotokoll. Einspielen ersetzt den kompletten Stand.</p>
        <div class="btn-row">
          <button class="btn" @click="exportBackup"><span v-html="ic('download', 16)"></span> Sicherung exportieren</button>
          <label class="btn ghost"><span v-html="ic('upload', 16)"></span> Sicherung einspielen<input type="file" accept="application/json,.json" @change="importFile" hidden class="backup-input"></label>
        </div>
      </div>
      <div class="block">
        <div class="block-title">Diagnose</div>
        <button class="btn ghost" @click="exportLogToFile()">Diagnoseprotokoll exportieren</button>
      </div>
      <div class="block about">
        <button class="version" @click="checkForUpdate">Version {{ BUILD }} — auf Update prüfen</button>
        <button class="btn ghost changelog-btn" @click="showChangelog"><span v-html="ic('sparkle', 16)"></span> Alle Änderungen anzeigen</button>
        <p class="muted small">Inoffizielles Fan-Werkzeug. Wizard101 ist eine Marke von KingsIsle Entertainment. Kartendaten: Wizard101 Central Wiki, deutsche Namen: wizard101freak-Wiki. Formel: Final Bastion.</p>
      </div>
    </template>

    <!-- Gegner -->
    <template v-else-if="state.settingsTab==='enemy'">
      <div class="block">
        <div class="block-title">Gegner: Resist &amp; Boost</div>
        <p class="kind-hint">Im Rechner wird der Wert automatisch gesetzt, sobald du die Gegnerschule antippst. Grundlage ist eine Formel; einzelne Felder kannst du darunter korrigieren.</p>
        <div class="seg mini enemy-tier">
          <button :class="{ on: state.enemyEdit.tier==='mob' }" @click="state.enemyEdit.tier='mob'">Normaler Gegner</button>
          <button :class="{ on: state.enemyEdit.tier==='boss' }" @click="state.enemyEdit.tier='boss'">Boss</button>
        </div>
        <div class="seg mini rule-mode">
          <button :class="{ on: state.settings.enemyRules.mode==='rank' }" @click="setRuleMode('rank')">Nach Rang</button>
          <button :class="{ on: state.settings.enemyRules.mode==='fixed' }" @click="setRuleMode('fixed')">Feste Werte</button>
        </div>
        <div v-if="state.settings.enemyRules.mode==='rank'" class="rule-grid">
          <label class="rule"><span>Je Rang über 1 <i>(Resist eigene Schule = Boost Gegenschule)</i></span><span class="rule-in"><input inputmode="numeric" :value="state.settings.enemyRules[state.enemyEdit.tier].perRank" @change="setRule('perRank', $event.target.value)" class="rule-perrank"><em>%</em></span></label>
          <p class="kind-hint">Rang {{ state.combat.rank }} → {{ Math.min(100, state.settings.enemyRules[state.enemyEdit.tier].perRank * (state.combat.rank - 1)) }} %. Balance-Gegner verteilen den Boost auf Tod, Mythos und Leben (je ein Drittel). Den Rang stellst du im Rechner ein.</p>
        </div>
        <div v-else class="rule-grid">
          <label class="rule"><span>Eigene Schule <b class="neg">Resist</b></span><span class="rule-in"><input inputmode="numeric" :value="state.settings.enemyRules[state.enemyEdit.tier].own" @change="setRule('own', $event.target.value)" class="rule-own"><em>%</em></span></label>
          <label class="rule"><span>Gegenschule <b class="pos">Boost</b></span><span class="rule-in"><input inputmode="numeric" :value="state.settings.enemyRules[state.enemyEdit.tier].opp" @change="setRule('opp', $event.target.value)" class="rule-opp"><em>%</em></span></label>
          <label class="rule"><span>Balance-Gegner: Tod/Mythos/Leben <b class="pos">Boost</b></span><span class="rule-in"><input inputmode="numeric" :value="state.settings.enemyRules[state.enemyEdit.tier].balance" @change="setRule('balance', $event.target.value)" class="rule-bal"><em>%</em></span></label>
          <label class="rule"><span>Alle anderen <i>(+ Resist / − Boost)</i></span><span class="rule-in"><input inputmode="numeric" :value="state.settings.enemyRules[state.enemyEdit.tier].other" @change="setRule('other', $event.target.value)" class="rule-other"><em>%</em></span></label>
        </div>
        <p class="muted small">Quelle: Foren/Community (keine offizielle Tabelle): Rang-n-Gegner und -Bosse 10 % · (n − 1); von dir bestätigt: Rang 3 → 20 %, Rang 4 → 30 %. Gegenschulen: Feuer↔Eis, Sturm↔Mythos, Leben↔Tod.</p>
      </div>

      <div class="block">
        <div class="block-title">Absoluter Resist</div>
        <label class="field"><span>Gegner zieht vom Schaden ab <i>(fester Wert, kein %)</i></span><input inputmode="numeric" v-model="state.settings.absResist" placeholder="0" class="abs-resist"></label>
        <p class="kind-hint">Gibt es als Wert auf Ausrüstung und Juwelen von Zauberern (vor allem PvP). Für Gegner im PvE sind keine Werte bekannt — normalerweise 0 lassen.</p>
      </div>

      <div class="block">
        <div class="block-title">Tabelle <span class="hint">{{ overrides ? overrides + ' korrigiert' : 'alles aus der Formel' }}</span></div>
        <div class="chip-row enemy-edit-schools">
          <span class="row-label">Gegner</span>
          <button v-for="s in SCHOOLS" :key="s" class="chip school-chip" :class="['s-' + s, { on: state.enemyEdit.school===s }]" @click="state.enemyEdit.school=s" v-html="ic(s, 16)" :aria-label="schoolName(s)"></button>
        </div>
        <div class="enemy-table">
          <div class="et-head"><span>Dein Zauber</span><span>gegen {{ schoolName(state.enemyEdit.school) }}{{ state.enemyEdit.tier==='boss' ? '-Boss' : '' }}<template v-if="state.settings.enemyRules.mode==='rank'"> · Rang {{ state.combat.rank }}</template></span></div>
          <div v-for="r in enemyRows" :key="r.mine" class="et-row" :class="['s-' + r.mine, 'k-' + r.kind, { manual: r.manual }]">
            <span class="et-school"><span v-html="ic(r.mine, 16)"></span><span class="et-name">{{ schoolName(r.mine) }}<small v-if="r.kindLabel">{{ r.kindLabel }}</small></span></span>
            <button class="et-sign" :class="{ boost: r.boost }" @click="setEnemyValue(r.mine, r.abs, !r.boost)">{{ r.boost ? 'Boost' : 'Resist' }}</button>
            <input inputmode="decimal" :value="r.abs" @change="setEnemyValue(r.mine, $event.target.value, r.boost)" class="et-input" :aria-label="schoolName(r.mine) + ' Prozent'"><em>%</em>
            <button v-if="r.manual" class="et-src manual" @click="resetEnemyCell(r.mine)" :aria-label="'Korrektur entfernen, Formel: ' + r.formula">↺</button>
            <span v-else class="et-src" title="aus der Formel">f</span>
          </div>
        </div>
        <p class="kind-hint">„f“ = aus der Formel, passt sich an. Ein geänderter Wert bleibt als Korrektur stehen; ↺ nimmt sie zurück.</p>
        <div class="row-actions">
          <button v-if="overrides" class="link-btn clear-overrides" @click="clearAllOverrides">Alle Korrekturen entfernen</button>
          <button class="link-btn danger" @click="resetEnemyTable">Alles auf Standard</button>
        </div>
      </div>
    </template>

    <!-- Formel -->
    <template v-else>
      <div class="block">
        <div class="block-title">Rechenweg</div>
        <ol class="howto-steps small">
          <li>Grundschaden (+ Verzauberung)</li>
          <li>× dein Schaden % (Grenzkurve) + absoluter Schaden</li>
          <li>× Aura → × Klingen/Schwächen (zuletzt gespielt zuerst) → × Global</li>
          <li>× Fallen/Schilde (zuletzt gespielt zuerst) − absoluter Resist des Gegners</li>
          <li>× (Resist − Pierce, Grenzkurve) bzw. × Boost</li>
          <li>Kritisch: × Krit-Multiplikator</li>
        </ol>
        <p class="muted small">Nach jedem Schritt wird abgerundet (355,1 → 355 · 355,9 → 355).</p>
      </div>
      <div class="block">
        <div class="block-title">Grenzkurve</div>
        <p class="muted small">Schaden und Resist wirken bis zum Knick 1:1, danach abnehmend (Stand: Final-Bastion-Analyse). Ändert KingsIsle die Werte, hier anpassen.</p>
        <div class="curve-grid">
          <span></span><b>Grenze L</b><b>k0</b><b>n0</b>
          <span>Schaden</span>
          <input inputmode="decimal" :value="state.settings.curve.dmg.L" @change="numInput(state.settings.curve.dmg,'L',$event)">
          <input inputmode="decimal" :value="state.settings.curve.dmg.k0" @change="numInput(state.settings.curve.dmg,'k0',$event)">
          <input inputmode="decimal" :value="state.settings.curve.dmg.n0" @change="numInput(state.settings.curve.dmg,'n0',$event)">
          <span>Resist</span>
          <input inputmode="decimal" :value="state.settings.curve.res.L" @change="numInput(state.settings.curve.res,'L',$event)">
          <input inputmode="decimal" :value="state.settings.curve.res.k0" @change="numInput(state.settings.curve.res,'k0',$event)">
          <input inputmode="decimal" :value="state.settings.curve.res.n0" @change="numInput(state.settings.curve.res,'n0',$event)">
        </div>
        <button class="btn ghost" @click="resetCurve">Standardwerte</button>
      </div>
    </template>
  </section>

  <!-- ═══════════ AUSWAHL (Bottom-Sheet) ═══════════ -->
  <div v-if="state.picker" class="sheet-bg" @click="sheetTap">
    <div class="sheet picker">
      <div class="sheet-head">
        <b>{{ state.picker.mode==='card' ? 'Karte wählen' : state.picker.mode==='enchant' ? 'Verzauberung' : KINDS[state.picker.kind] + ' wählen' }}</b>
        <button class="icon-btn small" @click="closePicker" aria-label="Schließen" v-html="ic('x')"></button>
      </div>
      <label class="picker-search"><span v-html="ic('search', 18)"></span><input v-model="state.picker.query" placeholder="Suchen (deutsch oder englisch)" enterkeyhint="search"></label>
      <div v-if="state.picker.mode==='card'" class="chip-row school-filter">
        <button v-for="s in SCHOOLS" :key="s" class="chip school-chip" :class="['s-' + s, { on: state.picker.schoolFilter===s }]" @click="state.picker.schoolFilter = state.picker.schoolFilter===s ? null : s" v-html="ic(s, 16)" :aria-label="schoolName(s)"></button>
      </div>
      <div class="pick-list">
        <button v-if="state.picker.mode==='enchant'" class="pick" @click="pickEnchant(null)"><span class="pick-name">Keine Verzauberung</span></button>
        <div v-for="(c, i) in pickerResults" :key="c.id" class="pick" :class="{ isfav: isFavCard(c), 'fav-end': isFavCard(c) && !(pickerResults[i + 1] && isFavCard(pickerResults[i + 1])) }" role="button" tabindex="0" @click="state.picker.mode==='card' ? pickCard(c) : state.picker.mode==='enchant' ? pickEnchant(c) : addModCard(c)" @keydown.enter.self="$event.target.click()">
          <img v-if="cardImg(c)" class="card-thumb sm" :src="cardImg(c)" alt="">
          <span v-else class="school-dot" :class="'s-' + (c.school || 'any')" v-html="ic(c.school || 'any', 18)"></span>
          <span class="pick-main">
            <span class="pick-name">{{ displayName(c) }}<small v-if="c.source && c.source!=='spell'" class="badge">{{ SOURCE_LABEL[c.source] }}</small></span>
            <span class="pick-sub"><span v-if="c.de && c.en && c.de!==c.en">{{ c.en }} · </span>{{ cardSummary(c) }}</span>
          </span>
          <span class="pick-pips" v-if="c.kind==='damage'">{{ c.pips }}</span>
          <button class="pick-star" :class="{ on: isFavCard(c) }" @click.stop="toggleCardFav(c)" :aria-label="isFavCard(c) ? 'Aus Favoriten entfernen' : 'Als Favorit oben anzeigen'">{{ isFavCard(c) ? '★' : '☆' }}</button>
        </div>
        <div v-if="!pickerResults.length" class="empty">
          <p>Nichts gefunden.</p>
          <p v-if="!state.bundled.length && !state.imported" class="muted small">Noch keine Kartendaten — Einstellungen ▸ Karten ▸ Kartendaten importieren.</p>
          <button class="btn ghost" @click="openForm(state.picker.mode==='card' ? 'damage' : state.picker.mode==='enchant' ? 'enchant' : state.picker.kind)">Eigene Karte anlegen</button>
        </div>
      </div>
    </div>
  </div>

  <!-- Eigene Karte (anlegen / bearbeiten) -->
  <div v-if="state.form" class="sheet-bg" @click="sheetTap">
    <div class="sheet form">
      <div class="sheet-head"><b>{{ state.form.id ? 'Karte bearbeiten' : 'Eigene Karte' }}</b><button class="icon-btn small" @click="state.form=null" v-html="ic('x')" aria-label="Schließen"></button></div>
      <div class="form-body">
        <div class="chip-row wrap kind-chips">
          <button v-for="k in BROWSE_KINDS" :key="k" class="chip" :class="['fk-' + k, { on: state.form.kind===k }]" @click="state.form.kind=k">{{ KINDS[k] }}</button>
        </div>
        <p class="kind-hint">{{ KIND_HELP[state.form.kind] }}</p>
        <label class="field"><span>Name</span><input v-model="state.form.name" maxlength="50" class="form-name" :placeholder="state.form.kind==='damage' ? 'z. B. Feuerdrache' : 'z. B. Feuerklinge'"></label>
        <div class="form-row2">
          <label v-if="state.form.kind!=='enchant'" class="field"><span>Schule</span>
            <select v-model="state.form.school"><option v-if="state.form.kind!=='damage'" value="any">alle Schulen</option><option v-for="s in SCHOOLS" :key="s" :value="s">{{ schoolName(s) }}</option></select></label>
          <div class="field pips-field"><span>Pips</span>
            <div class="pips-stepper" :class="{ x: state.form.perPip }">
              <button class="step" @click="state.form.pips=Math.max(0,(+state.form.pips||0)-1)" :disabled="state.form.perPip" aria-label="Pips minus">−</button>
              <b class="form-pips">{{ state.form.perPip ? 'X' : state.form.pips }}</b>
              <button class="step" @click="state.form.pips=Math.min(14,(+state.form.pips||0)+1)" :disabled="state.form.perPip" aria-label="Pips plus">+</button>
            </div>
          </div>
        </div>
        <label v-if="state.form.kind==='damage'" class="check xpip-toggle"><input type="checkbox" v-model="state.form.perPip"> X-Pip-Zauber (Schaden je Pip, z. B. Tempest)</label>
        <div class="field img-field"><span>Kartenbild <i>(optional, z. B. Screenshot)</i></span>
          <div class="img-row">
            <img v-if="state.form.img" class="card-thumb lg" :src="state.form.img" alt="">
            <label class="btn ghost small img-pick">{{ state.form.img ? 'Bild ersetzen' : 'Bild wählen' }}<input type="file" accept="image/*" hidden @change="pickFormImage" class="form-img"></label>
            <button v-if="state.form.img" class="btn ghost small danger" @click="state.form.img=null">Entfernen</button>
          </div>
        </div>

        <template v-if="state.form.kind==='damage'">
          <div class="form-group">
            <div class="seg mini dmg-mode">
              <button :class="{ on: state.form.dmgMode==='fixed' }" @click="state.form.dmgMode='fixed'">Fester Schaden</button>
              <button :class="{ on: state.form.dmgMode==='range' }" @click="state.form.dmgMode='range'">Spanne</button>
            </div>
            <div class="two" :class="{ one: state.form.dmgMode==='fixed' }">
              <label class="field"><span>{{ state.form.dmgMode==='range' ? 'von' : 'Schaden' }}</span><input inputmode="numeric" v-model="state.form.min" class="form-min" placeholder="z. B. 405"></label>
              <label v-if="state.form.dmgMode==='range'" class="field"><span>bis</span><input inputmode="numeric" v-model="state.form.max" class="form-max" placeholder="z. B. 465"></label>
            </div>
            <p class="kind-hint">Steht auf der Karte „405–465“, nimm „Spanne“. Steht dort eine Zahl, „Fester Schaden“.</p>
          </div>
          <div class="form-group">
            <label class="check dot-toggle"><input type="checkbox" v-model="state.form.dot"> Macht zusätzlich Schaden über mehrere Runden</label>
            <template v-if="state.form.dot">
              <div class="two">
                <label class="field"><span>Gesamt über Zeit</span><input inputmode="numeric" v-model="state.form.dotTotal" class="form-dot" placeholder="z. B. 300"></label>
                <label class="field"><span>verteilt auf Runden</span><input inputmode="numeric" v-model="state.form.dotRounds" placeholder="3"></label>
              </div>
              <p class="kind-hint">Beispiel Feuerdrache: sofort 240–280, danach 300 verteilt auf 3 Runden. Nur für solche Karten — normale Angriffe brauchen das nicht.</p>
            </template>
          </div>
        </template>
        <label v-else-if="state.form.kind==='enchant'" class="field"><span>Bonus (fester Schaden)</span><input inputmode="numeric" v-model="state.form.flat" class="form-flat" placeholder="z. B. 100"></label>
        <label v-else class="field"><span>Stärke in % <i v-if="NEGATIVE_KINDS.includes(state.form.kind)">(wird abgezogen)</i></span>
          <div class="pct-wrap"><b class="pct-sign" :class="{ neg: NEGATIVE_KINDS.includes(state.form.kind) }">{{ NEGATIVE_KINDS.includes(state.form.kind) ? '−' : '+' }}</b><input inputmode="decimal" v-model="state.form.pct" class="form-pct" placeholder="z. B. 35"><span class="unit">%</span></div>
        </label>
      </div>
      <button class="btn save-form" @click="saveForm">Speichern</button>
      <button v-if="state.form.id" class="btn ghost danger delete-form" @click="deleteFormCard">Karte löschen</button>
    </div>
  </div>

  <!-- Was ist neu / Update -->
  <div v-if="state.whatsNew.length" class="sheet-bg" @click.self="state.whatsNew=[]; state.whatsNewAll=false">
    <div class="sheet news">
      <div class="sheet-head"><b>{{ state.whatsNewAll ? 'Alle Änderungen' : 'Was ist neu' }}</b><button class="icon-btn small" @click="state.whatsNew=[]; state.whatsNewAll=false" v-html="ic('x')" aria-label="Schließen"></button></div>
      <div v-for="e in state.whatsNew" :key="e.version" class="news-entry"><b>Version {{ e.version }}</b> <span class="muted small">{{ e.date }}</span><ul><li v-for="(c,i) in e.changes" :key="i">{{ c }}</li></ul></div>
    </div>
  </div>
  <transition name="fade">
    <div v-if="state.updateReady" class="update-bg" @click.self="state.updateReady=false">
      <div class="update-banner" role="alertdialog" aria-label="Neue Version">
        <span class="ub-ic" v-html="ic('sparkle', 26)"></span>
        <b class="ub-text">Neue Version bereit</b>
        <p class="ub-sub">Neu starten, um sie zu nutzen. Deine Eingaben bleiben erhalten.</p>
        <button class="btn primary ub-go" @click="restartForUpdate">Neu starten</button>
        <button class="link-btn ub-later" @click="state.updateReady=false">Später</button>
      </div>
    </div>
  </transition>
  <div v-if="state.pad" class="numpad" :class="{ 'np-overlay': state.pad.overlay }" @pointerdown.prevent @mousedown.prevent role="group" :aria-label="'Ziffernblock: ' + state.pad.label">
    <div class="np-head"><span>{{ state.pad.label }}</span><button class="np-next" @click="padNext">Weiter ›</button></div>
    <div class="np-keys">
      <button v-for="k in ['1','2','3','4','5','6','7','8','9']" :key="k" class="np-key" @click="padPress(k)">{{ k }}</button>
      <button class="np-key np-comma" :disabled="!state.pad.decimal" @click="padPress(',')">{{ state.pad.decimal ? ',' : '' }}</button>
      <button class="np-key" @click="padPress('0')">0</button>
      <button class="np-key np-back" @click="padPress('back')" aria-label="Löschen">⌫</button>
    </div>
    <button class="btn primary np-done" @click="padDone">Fertig</button>
  </div>
  <div v-if="state.busy" class="busy"><div class="spinner"></div><p>{{ state.busy }}</p></div>
  <transition name="fade"><div v-if="state.toast" class="toast" :key="state.toastKey">{{ state.toast }}</div></transition>
</div>`,
};

// ── Start ─────────────────────────────────────────────────────────────────────
function initDiagnostics() {
  window.addEventListener('error', (e) => log('error', 'Unbehandelter Fehler', { message: e.message, name: 'Error' }));
  window.addEventListener('unhandledrejection', (e) => log('error', 'Unbehandelte Ablehnung', e.reason));
  window.addEventListener('pagehide', flushCombat);
  // Kein Kontextmenü/keine Markierung beim langen Drücken außerhalb von Eingabefeldern.
  const editable = (t) => t?.closest?.('input, textarea, [contenteditable="true"]');
  document.addEventListener('contextmenu', (e) => { if (!editable(e.target)) e.preventDefault(); });
  document.addEventListener('selectstart', (e) => { if (!editable(e.target)) e.preventDefault(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushCombat(); });
}

async function init() {
  const t0 = performance.now();
  initDiagnostics();
  initNumpad();
  // Den vollständigen Stand einmal festschreiben, damit die Sicherung auch
  // Standardwerte (Profil, aktives Profil, Formel) enthält.
  Store.save(KEYS.PROFILES, state.profiles); Store.save(KEYS.ACTIVE, state.activeId); Store.save(KEYS.SETTINGS, state.settings);
  log('app', 'Start', { build: BUILD, standalone: matchMedia('(display-mode: standalone)').matches });
  fetch('./data/de-auto.json').then((r) => r.json()).then((d) => { state.deAuto = { wiki: d.wiki || {}, auto: d.auto || {} }; }).catch((e) => log('app', 'Deutsche Namen nicht geladen', e));
  const { cards, meta } = await fetchBundled();
  state.bundled = cards; state.bundledMeta = meta; state.ready = true;
  log('app', 'Kartendaten geladen', { bundled: cards.length, imported: state.imported?.cards?.length || 0, tookMs: Math.round(performance.now() - t0) });
  maybeShowWhatsNew();
  if ('serviceWorker' in navigator && !/^(localhost|127\.)/.test(location.hostname)) {
    try {
      swReg = await navigator.serviceWorker.register('./sw.js');
      log('sw', 'Service Worker registriert');
      // Eine im Hintergrund fertig geladene Version meldet sich selbst (Hinweis
      // oben, nie ein erzwungener Neustart).
      watchRegistration(swReg, () => !!navigator.serviceWorker.controller, () => {
        state.updateReady = true;
        log('sw', 'Neue Version bereit');
      });
      // Auch ohne manuelle Prüfung: beim Start, beim Zurückkehren in die App
      // und bei offener App jede Minute still nachsehen (Hinweis in der
      // Bildschirmmitte). Nur sichtbar — im Hintergrund wird nicht abgefragt.
      autoUpdateCheck('start');
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') autoUpdateCheck('visible'); });
      setInterval(() => { if (document.visibilityState === 'visible' && !state.updateReady) autoUpdateCheck('interval'); }, 60 * 1000);
    } catch (e) { log('sw', 'Service Worker fehlgeschlagen', e); }
  }
}

const app = createApp(App);
app.config.errorHandler = (err) => { log('error', 'Vue-Fehler', err); console.error(err); };
app.mount('#app');
document.getElementById('splash')?.classList.add('fade-out');
setTimeout(() => document.getElementById('splash')?.remove(), 500);
init();

if (/^(localhost|127\.)/.test(location.hostname)) {
  window.__w1s = { state, result, card, attack, school, allCards, Store, checkForUpdate, autoUpdateCheck, setSwReg: (r) => { swReg = r; } };
}
