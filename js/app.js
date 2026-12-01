// app.js — Vue-3-App (ESM, kein Build-Schritt). Ein reaktives `state` für
// alle Screens; die Rechnung selbst steckt rein in damage.js.
import { createApp, reactive, computed, watch, nextTick } from './vue.esm-browser.prod.js';
import { evaluate, SCHOOLS, DEFAULT_CURVE } from './damage.js';
import { KINDS, MOD_SIDE, searchCards, mergeCards, makeCustom, displayName, fetchBundled } from './cards.js';
import { SCHOOL_DE, buildCards } from './wikiparse.js';
import { bookmarklet } from './wikiexport.js';
import * as Store from './storage.js';
import { icon } from './icons.js';
import { log, exportLogToFile } from './debuglog.js';
import { BUILD, CHANGELOG } from './buildinfo.js';
import { newEntries } from './versions.js';

const { KEYS } = Store;
const SIDE_KINDS = { self: ['blade', 'weakness', 'aura'], field: ['global'], target: ['trap', 'shield', 'targetAura'] };
const SIDE_TITLE = { self: 'Bei dir', field: 'Global', target: 'Gegner' };
const STEP_LABEL = {
  base: 'Grundschaden', enchant: 'Verzauberung', gear: 'Ausrüstung (Schaden %)', flat: 'Flacher Schaden',
  aura: 'Aura', blade: 'Klinge', weakness: 'Schwäche', global: 'Global', targetAura: 'Aura Gegner',
  trap: 'Falle', shield: 'Schild', flatResist: 'Flacher Resist', resist: 'Resist − Pierce',
};
const SOURCE_LABEL = { treasure: 'Schatzkarte', item: 'Item-Karte', pet: 'Begleiter', custom: 'Eigene' };
const fmt = (n) => (n == null ? '–' : Number(n).toLocaleString('de-DE'));

function defaultCombat() {
  return { cardId: null, school: null, pips: 7, enchant: null, mods: [], hp: '', resist: '', flatResist: '' };
}

const state = reactive({
  screen: 'calc',
  profiles: Store.loadProfiles(),
  activeId: Store.load(KEYS.ACTIVE, null),
  settings: Store.loadSettings(),
  combat: { ...defaultCombat(), ...(Store.load(KEYS.COMBAT, {}) || {}) },
  bundled: [], bundledMeta: null,
  imported: Store.load(KEYS.IMPORTED, null),
  custom: Store.load(KEYS.CUSTOM, []) || [],
  picker: null,       // { mode: 'card'|'mod'|'enchant', side, query, kind, pct, school }
  form: null,         // eigene Karte anlegen
  toast: '', toastKey: 0,
  whatsNew: [],
  showSteps: false,
  busy: '',
  editSchool: null,
  updateReady: false,
  ready: false,      // Kartendaten geladen (Tests warten darauf)
});
if (!state.profiles.some((p) => p.id === state.activeId)) state.activeId = state.profiles[0].id;

const allCards = computed(() => mergeCards(state.bundled, state.imported?.cards || [], state.custom));
const byId = computed(() => new Map(allCards.value.map((c) => [c.id, c])));
const profile = computed(() => state.profiles.find((p) => p.id === state.activeId) || state.profiles[0]);
const card = computed(() => byId.value.get(state.combat.cardId) || null);
/** Die Schule, deren Werte zählen: die der Karte; Schatten/Astral = wählbar. */
const school = computed(() => {
  const c = card.value;
  if (c && SCHOOLS.includes(c.school)) return c.school;
  return state.combat.school || profile.value.school;
});
const needsSchoolChoice = computed(() => !!card.value && !SCHOOLS.includes(card.value.school));
const stats = computed(() => profile.value.stats[school.value] || { damage: 0, flat: 0, pierce: 0 });
const enchant = computed(() => (state.combat.enchant ? byId.value.get(state.combat.enchant) || null : null));
const enchantList = computed(() => allCards.value.filter((c) => c.kind === 'enchant').sort((a, b) => (a.flat || 0) - (b.flat || 0)));

const result = computed(() => {
  if (!card.value) return null;
  const ctx = {
    school: school.value,
    enchant: enchant.value?.flat || 0,
    caster: stats.value,
    mods: state.combat.mods,
    target: { resist: Number(state.combat.resist) || 0, flatResist: Number(state.combat.flatResist) || 0 },
    curve: state.settings.curve,
    critMult: profile.value.critMult,
  };
  try { return evaluate(card.value, ctx, { hp: Number(state.combat.hp) || 0, pips: state.combat.pips }); }
  catch (e) { log('error', 'Rechnung fehlgeschlagen', e); return null; }
});

const pickerResults = computed(() => {
  const p = state.picker;
  if (!p) return [];
  if (p.mode === 'card') return searchCards(allCards.value, p.query, { kinds: ['damage'], school: p.schoolFilter, limit: 80 });
  if (p.mode === 'enchant') return searchCards(allCards.value, p.query, { kinds: ['enchant'], limit: 40 });
  return searchCards(allCards.value, p.query, { kinds: SIDE_KINDS[p.side], school: p.allSchools ? null : school.value, limit: 80 });
});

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
function flushCombat() { clearTimeout(combatTimer); Store.save(KEYS.COMBAT, state.combat); }

// ── Aktionen ──────────────────────────────────────────────────────────────────
function toast(msg) { state.toast = msg; state.toastKey++; const k = state.toastKey; setTimeout(() => { if (state.toastKey === k) state.toast = ''; }, 2600); }

function openPicker(mode, side = null) {
  state.picker = { mode, side, query: '', kind: side ? SIDE_KINDS[side][0] : null, pct: '', school: 'any', allSchools: false, schoolFilter: null };
  nextTick(() => document.querySelector('.picker-search input')?.focus());
}
function closePicker() { state.picker = null; }

function pickCard(c) {
  state.combat.cardId = c.id;
  if (c.perPip && !state.combat.pips) state.combat.pips = 7;
  closePicker();
}
function pickEnchant(c) { state.combat.enchant = c ? c.id : null; closePicker(); }
function addMod(c) {
  const side = state.picker?.side;
  state.combat.mods.push({ uid: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), cardId: c.id, name: displayName(c), kind: c.kind, pct: c.pct, school: c.school ?? 'any', side: side || MOD_SIDE[c.kind] });
  closePicker();
}
function addCustomMod() {
  const p = state.picker;
  const pct = Number(String(p.pct).replace(',', '.'));
  if (!pct) { toast('Bitte einen Prozentwert eingeben'); return; }
  const kind = p.kind;
  state.combat.mods.push({ uid: Date.now().toString(36), cardId: null, name: `${KINDS[kind]} ${pct > 0 ? '+' : ''}${pct} %`, kind, pct, school: p.school, side: p.side });
  closePicker();
}
function removeMod(uid) { state.combat.mods = state.combat.mods.filter((m) => m.uid !== uid); }
function modsOf(side) { return state.combat.mods.filter((m) => (m.side || MOD_SIDE[m.kind]) === side); }
function modActive(m) { const s = m.school ?? 'any'; return s === 'any' || s === school.value || (Array.isArray(s) && s.includes(school.value)); }
function clearRound() { state.combat.mods = []; toast('Buffs geleert'); }
function resetAll() { Object.assign(state.combat, defaultCombat()); flushCombat(); }

function openForm() { state.form = { kind: 'damage', name: '', school: school.value, min: '', max: '', dotTotal: '', dotRounds: 3, pct: '', flat: '' }; closePicker(); }
function saveForm() {
  const c = makeCustom(state.form);
  state.custom.push(c);
  log('app', 'Eigene Karte angelegt', { kind: c.kind });
  if (c.kind === 'damage') state.combat.cardId = c.id;
  else if (c.kind === 'enchant') state.combat.enchant = c.id;
  state.form = null;
  toast('Gespeichert');
}
function deleteCustom(id) {
  state.custom = state.custom.filter((c) => c.id !== id);
  if (state.combat.cardId === id) state.combat.cardId = null;
  if (state.combat.enchant === id) state.combat.enchant = null;
}

// Profile
function addProfile() {
  const p = Store.newProfile('Zauberer ' + (state.profiles.length + 1), profile.value.school);
  state.profiles.push(p); state.activeId = p.id; state.editSchool = p.school;
}
function deleteProfile(id) {
  if (state.profiles.length < 2) { toast('Mindestens ein Profil bleibt'); return; }
  if (!confirm('Profil wirklich löschen?')) return;
  state.profiles = state.profiles.filter((p) => p.id !== id);
  if (state.activeId === id) state.activeId = state.profiles[0].id;
}
function copyStatsToAll() {
  const src = profile.value.stats[state.editSchool || profile.value.school];
  for (const s of SCHOOLS) profile.value.stats[s] = { ...src };
  toast('Werte für alle Schulen übernommen');
}
function numInput(obj, key, ev) { const v = Number(String(ev.target.value).replace(',', '.')); obj[key] = Number.isFinite(v) ? v : 0; }

// Einstellungen / Daten
function resetCurve() { state.settings.curve = JSON.parse(JSON.stringify(DEFAULT_CURVE)); toast('Formel-Konstanten zurückgesetzt'); }
async function exportBackup() {
  flushCombat();
  log('storage', 'Sicherung exportiert');
  await Store.downloadJson(Store.collectBackup(), `w101-schaden-sicherung-${new Date().toISOString().slice(0, 10)}.json`);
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
      Store.applyBackup(data);
      log('storage', 'Sicherung eingespielt');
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
      const clean = cards.map(({ deGuess, ...c }) => c);
      state.imported = { meta: { source: data.source, exportedAt: data.exportedAt, importedAt: new Date().toISOString(), skipped: skipped.length }, cards: clean };
      if (!Store.save(KEYS.IMPORTED, state.imported)) toast('Speicher voll — Import gilt nur bis zum Neustart');
      log('storage', 'Wiki-Export importiert', { cards: clean.length, skipped: skipped.length, tookMs: Math.round(performance.now() - t0) });
      toast(`${clean.length} Karten importiert`);
    } else if (Array.isArray(data.cards)) {
      state.imported = { meta: { source: data.source, exportedAt: data.exportedAt, importedAt: new Date().toISOString() }, cards: data.cards };
      Store.save(KEYS.IMPORTED, state.imported);
      log('storage', 'Kartendatei importiert', { cards: data.cards.length });
      toast(`${data.cards.length} Karten importiert`);
    } else throw new Error('unbekanntes Dateiformat');
  } catch (e) {
    log('error', 'Import fehlgeschlagen', e);
    toast('Import fehlgeschlagen: ' + e.message);
  } finally { state.busy = ''; }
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

// Update / Was ist neu
let swReg = null;
async function checkForUpdate() {
  if (!swReg) { toast('Kein Service Worker aktiv'); return; }
  try {
    await swReg.update();
    if (swReg.waiting) { state.updateReady = true; return; }
    toast('Aktuelle Version: ' + BUILD);
  } catch (e) { log('sw', 'Update-Prüfung fehlgeschlagen', e); toast('Keine Verbindung'); }
}
function restartForUpdate() {
  if (!swReg?.waiting) return location.reload();
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
  swReg.waiting.postMessage({ type: 'SKIP_WAITING' });
}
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
    return parts.join(' + ');
  }
  if (c.kind === 'enchant') return `+${fmt(c.flat)} Schaden`;
  return `${c.pct > 0 ? '+' : ''}${c.pct} % · ${schoolName(c.school ?? 'any')}`;
}
function range(r) { return !r ? '–' : r.min === r.max ? fmt(r.min) : `${fmt(r.min)} – ${fmt(r.max)}`; }
function verdictText(v, r) {
  if (!v) return '';
  if (v.state === 'sure') return 'Reicht sicher';
  if (v.state === 'maybe') return `Reicht zu ${Math.round(v.chance * 100)} %`;
  return `Reicht nicht (fehlen ${fmt(Number(state.combat.hp) - r.max)})`;
}
function stepText(s) {
  const label = STEP_LABEL[s.key] || s.key;
  const how = s.factor ? `× ${s.factor.toLocaleString('de-DE', { maximumFractionDigits: 4 })}` : s.add ? `${s.add > 0 ? '+' : '−'} ${fmt(Math.abs(s.add))}` : '';
  return { label: s.name ? `${label}: ${s.name}` : label, how, value: fmt(s.value) };
}

const App = {
  setup() {
    return {
      state, profile, card, school, stats, result, enchant, enchantList, pickerResults, needsSchoolChoice,
      SCHOOLS, KINDS, SIDE_KINDS, SIDE_TITLE, SOURCE_LABEL, BUILD,
      ic, fmt, schoolName, displayName, cardSummary, range, verdictText, stepText,
      openPicker, closePicker, pickCard, pickEnchant, addMod, addCustomMod, removeMod, modsOf, modActive, clearRound, resetAll,
      openForm, saveForm, deleteCustom, addProfile, deleteProfile, copyStatsToAll, numInput,
      resetCurve, exportBackup, importFile, clearImported, copyBookmarklet, exportLogToFile,
      checkForUpdate, restartForUpdate,
    };
  },
  template: `
<div class="app" :data-school="school">
  <!-- ═══════════ RECHNER ═══════════ -->
  <section v-if="state.screen==='calc'" class="screen calc">
    <header class="topbar">
      <button class="profile-chip" @click="state.screen='profiles'; state.editSchool=school" aria-label="Profil">
        <span class="pc-ic" v-html="ic('user', 18)"></span>
        <span class="pc-name">{{ profile.name }}</span>
        <span class="pc-stats">{{ stats.damage }} % · Pierce {{ stats.pierce }} %</span>
      </button>
      <button class="icon-btn" @click="state.screen='settings'" aria-label="Einstellungen" v-html="ic('gear')"></button>
    </header>

    <div class="calc-body">
      <!-- Karte -->
      <div class="block">
        <div class="block-title"><span v-html="ic('sword', 16)"></span>Karte</div>
        <button class="card-btn" :class="card ? 'has s-' + school : ''" @click="openPicker('card')">
          <template v-if="card">
            <span class="school-dot" :class="'s-' + (card.school || 'any')" v-html="ic(card.school || 'any', 22)"></span>
            <span class="cb-main">
              <span class="cb-name">{{ displayName(card) }}</span>
              <span class="cb-sub"><span v-if="card.de && card.en && card.de!==card.en">{{ card.en }} · </span>{{ card.pips === 'X' ? 'X' : card.pips }} Pips<span v-if="card.source && card.source!=='spell'"> · {{ SOURCE_LABEL[card.source] }}</span></span>
              <span class="cb-dmg">{{ cardSummary(card) }}</span>
            </span>
          </template>
          <span v-else class="cb-empty"><span v-html="ic('search', 20)"></span>Karte wählen (deutsch oder englisch)</span>
        </button>
        <div v-if="needsSchoolChoice" class="chip-row">
          <span class="row-label">Schule</span>
          <button v-for="s in SCHOOLS" :key="s" class="chip school-chip" :class="['s-' + s, { on: school===s }]" @click="state.combat.school=s" v-html="ic(s, 16)" :aria-label="schoolName(s)"></button>
        </div>
        <div v-if="card && card.perPip" class="pips-row">
          <span class="row-label">Pips</span>
          <button class="step" @click="state.combat.pips=Math.max(1,state.combat.pips-1)">−</button>
          <b class="pips-val">{{ state.combat.pips }}</b>
          <button class="step" @click="state.combat.pips++">+</button>
        </div>
        <div class="chip-row enchant-row">
          <span class="row-label">Verzauberung</span>
          <button class="chip" :class="{ on: !enchant }" @click="state.combat.enchant=null">keine</button>
          <button v-for="e in enchantList.slice(0,6)" :key="e.id" class="chip" :class="{ on: enchant && enchant.id===e.id }" @click="state.combat.enchant=e.id">{{ displayName(e) }} +{{ e.flat }}</button>
          <button class="chip ghost" @click="openPicker('enchant')" aria-label="Weitere Verzauberungen" v-html="ic('plus', 16)"></button>
        </div>
      </div>

      <!-- Buffs -->
      <div class="block" v-for="side in ['self','field','target']" :key="side">
        <div class="block-title"><span v-html="ic(side==='self' ? 'user' : side==='field' ? 'globe' : 'target', 16)"></span>{{ SIDE_TITLE[side] }}
          <span v-if="side==='self'" class="hint">zuletzt gespielt wirkt zuerst</span></div>
        <div class="mod-row">
          <button v-for="m in modsOf(side)" :key="m.uid" class="mod" :class="['k-' + m.kind, { off: !modActive(m) }]" @click="removeMod(m.uid)" :title="modActive(m) ? '' : 'Wirkt nicht auf ' + schoolName(school)">
            <span class="mod-pct">{{ m.pct > 0 ? '+' : '' }}{{ m.pct }} %</span>
            <span class="mod-name">{{ m.name }}</span>
            <span class="mod-x" v-html="ic('x', 14)"></span>
          </button>
          <button class="mod add" @click="openPicker('mod', side)" :aria-label="SIDE_TITLE[side] + ' hinzufügen'" v-html="ic('plus', 18)"></button>
        </div>
        <div v-if="side==='target'" class="enemy-grid">
          <label class="field"><span>Leben</span><input inputmode="numeric" v-model="state.combat.hp" placeholder="z. B. 12500" class="hp-input"></label>
          <label class="field"><span>Resist % <i>(− = Boost)</i></span><input inputmode="text" v-model="state.combat.resist" placeholder="0" class="resist-input"></label>
          <label class="field"><span>Flacher Resist</span><input inputmode="numeric" v-model="state.combat.flatResist" placeholder="0"></label>
        </div>
      </div>

      <div class="round-actions">
        <button class="btn ghost" @click="clearRound">Buffs leeren</button>
        <button class="btn ghost" @click="resetAll">Alles zurücksetzen</button>
      </div>
    </div>

    <!-- Ergebnis -->
    <footer class="result" :class="{ empty: !result }">
      <template v-if="result && result.normal">
        <div class="res-cols">
          <div class="res-col" :class="result.hp ? 'v-' + result.hp.normal.state : ''">
            <div class="res-label">Normal</div>
            <div class="res-val res-normal">{{ range(result.normal) }}</div>
            <div class="res-avg">Ø {{ fmt(result.normal.avg) }}</div>
            <div v-if="result.hp" class="res-verdict">{{ verdictText(result.hp.normal, result.normal) }}</div>
          </div>
          <div class="res-col crit" :class="result.hp ? 'v-' + result.hp.crit.state : ''">
            <div class="res-label">Kritisch ×{{ String(result.crit.mult).replace('.', ',') }}</div>
            <div class="res-val res-crit">{{ range(result.crit) }}</div>
            <div class="res-avg">Ø {{ fmt(result.crit.avg) }}</div>
            <div v-if="result.hp" class="res-verdict">{{ verdictText(result.hp.crit, result.crit) }}</div>
          </div>
        </div>
      </template>
      <div v-if="result && result.dot" class="res-dot">
        Über Zeit: <b>{{ fmt(result.dot.perRound) }}</b> je Runde × {{ result.dot.rounds }} = {{ fmt(result.dot.total) }}
        <span class="muted">(krit. {{ fmt(result.dot.critPerRound) }} je Runde)</span>
      </div>
      <div v-if="!result" class="res-empty">Karte wählen — das Ergebnis erscheint hier.</div>
      <button v-if="result" class="steps-toggle" @click="state.showSteps=!state.showSteps">{{ state.showSteps ? 'Rechenweg ausblenden' : 'Rechenweg zeigen' }}</button>
      <ol v-if="result && state.showSteps" class="steps">
        <li v-for="(s,i) in (result.normal ? result.normal.steps : result.dot.steps)" :key="i">
          <span class="st-label">{{ stepText(s).label }}</span><span class="st-how">{{ stepText(s).how }}</span><b class="st-val">{{ stepText(s).value }}</b>
        </li>
        <li class="st-note">Durchschnittswurf, nach jedem Schritt abgerundet.</li>
      </ol>
    </footer>
  </section>

  <!-- ═══════════ PROFILE ═══════════ -->
  <section v-else-if="state.screen==='profiles'" class="screen profiles">
    <header class="topbar"><button class="icon-btn" @click="state.screen='calc'" aria-label="Zurück" v-html="ic('back')"></button><h1>Profile</h1><span></span></header>
    <div class="list">
      <div v-for="p in state.profiles" :key="p.id" class="prof-row" :class="{ on: p.id===state.activeId }">
        <button class="prof-pick" @click="state.activeId=p.id"><span class="school-dot" :class="'s-' + p.school" v-html="ic(p.school, 18)"></span>{{ p.name }}</button>
        <button class="icon-btn small" @click="deleteProfile(p.id)" aria-label="Profil löschen" v-html="ic('trash', 18)"></button>
      </div>
      <button class="btn ghost" @click="addProfile"><span v-html="ic('plus', 16)"></span> Profil hinzufügen</button>
    </div>
    <div class="block">
      <label class="field"><span>Name</span><input v-model="profile.name" maxlength="40" class="name-input"></label>
      <div class="chip-row"><span class="row-label">Hauptschule</span>
        <button v-for="s in SCHOOLS" :key="s" class="chip school-chip" :class="['s-' + s, { on: profile.school===s }]" @click="profile.school=s" v-html="ic(s, 16)" :aria-label="schoolName(s)"></button>
      </div>
    </div>
    <div class="block">
      <div class="block-title">Werte je Schule <span class="hint">aus deinem Charakterfenster</span></div>
      <div class="chip-row school-tabs">
        <button v-for="s in SCHOOLS" :key="s" class="chip school-chip" :class="['s-' + s, { on: (state.editSchool||profile.school)===s }]" @click="state.editSchool=s">
          <span v-html="ic(s, 16)"></span><small>{{ profile.stats[s].damage }}</small>
        </button>
      </div>
      <div class="stat-grid" v-for="s in [state.editSchool || profile.school]" :key="s">
        <div class="stat-title" :class="'t-' + s">{{ schoolName(s) }}</div>
        <label class="field"><span>Schaden %</span><input inputmode="decimal" :value="profile.stats[s].damage" @change="numInput(profile.stats[s],'damage',$event)" class="dmg-input"></label>
        <label class="field"><span>Pierce %</span><input inputmode="decimal" :value="profile.stats[s].pierce" @change="numInput(profile.stats[s],'pierce',$event)" class="pierce-input"></label>
        <label class="field"><span>Flacher Schaden</span><input inputmode="numeric" :value="profile.stats[s].flat" @change="numInput(profile.stats[s],'flat',$event)"></label>
      </div>
      <button class="btn ghost" @click="copyStatsToAll">Diese Werte für alle Schulen übernehmen</button>
      <label class="field"><span>Krit-Multiplikator (PvE meist 2)</span><input inputmode="decimal" :value="profile.critMult" @change="numInput(profile,'critMult',$event)"></label>
    </div>
  </section>

  <!-- ═══════════ EINSTELLUNGEN ═══════════ -->
  <section v-else-if="state.screen==='settings'" class="screen settings">
    <header class="topbar"><button class="icon-btn" @click="state.screen='calc'" aria-label="Zurück" v-html="ic('back')"></button><h1>Einstellungen</h1><span></span></header>

    <div class="block">
      <div class="block-title">Kartendaten</div>
      <p class="muted">Ausgeliefert: {{ state.bundled.length }} · Importiert: {{ state.imported ? state.imported.cards.length : 0 }} · Eigene: {{ state.custom.length }}</p>
      <p v-if="state.imported && state.imported.meta" class="muted small">Import vom {{ (state.imported.meta.exportedAt || state.imported.meta.importedAt || '').slice(0,10) }}</p>
      <details class="howto">
        <summary>Kartendaten aus dem Wiki holen</summary>
        <ol>
          <li>„Lesezeichen kopieren“ antippen.</li>
          <li>In Safari ein beliebiges Lesezeichen anlegen, bearbeiten und als Adresse den kopierten Code einfügen.</li>
          <li>wiki.wizard101central.com öffnen und das Lesezeichen antippen. Es sammelt alle Karten (dauert 1–2 Minuten).</li>
          <li>Datei sichern und hier mit „Datei importieren“ einlesen.</li>
        </ol>
        <button class="btn ghost" @click="copyBookmarklet"><span v-html="ic('copy', 16)"></span> Lesezeichen kopieren</button>
      </details>
      <div class="btn-row">
        <label class="btn"><span v-html="ic('upload', 16)"></span> Datei importieren<input type="file" accept="application/json,.json" @change="importFile" hidden class="import-input"></label>
        <button v-if="state.imported" class="btn ghost" @click="clearImported">Import löschen</button>
      </div>
      <button class="btn ghost" @click="openForm"><span v-html="ic('plus', 16)"></span> Eigene Karte / eigener Buff</button>
      <div v-if="state.custom.length" class="custom-list">
        <div v-for="c in state.custom" :key="c.id" class="custom-row"><span>{{ c.name }} · {{ KINDS[c.kind] }} · {{ cardSummary(c) }}</span><button class="icon-btn small" @click="deleteCustom(c.id)" v-html="ic('trash', 16)" aria-label="Löschen"></button></div>
      </div>
    </div>

    <div class="block">
      <div class="block-title">Formel</div>
      <p class="muted small">Nach jedem Rechenschritt wird abgerundet. Schaden und Resist laufen über die Grenzkurve von KingsIsle (Stand: Final-Bastion-Analyse). Ändert KingsIsle die Werte, kannst du sie hier anpassen.</p>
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

    <div class="block">
      <div class="block-title">Daten</div>
      <div class="btn-row">
        <button class="btn ghost" @click="exportBackup"><span v-html="ic('download', 16)"></span> Sicherung exportieren</button>
        <label class="btn ghost"><span v-html="ic('upload', 16)"></span> Sicherung einspielen<input type="file" accept="application/json,.json" @change="importFile" hidden></label>
      </div>
      <button class="btn ghost" @click="exportLogToFile()">Diagnoseprotokoll exportieren</button>
    </div>

    <div class="block about">
      <button class="version" @click="checkForUpdate">Version {{ BUILD }}</button>
      <p class="muted small">Inoffizielles Fan-Werkzeug. Wizard101 ist eine Marke von KingsIsle Entertainment. Kartendaten: Wizard101 Central Wiki und wizard101freak-Wiki (DE). Formel: Final Bastion.</p>
    </div>
  </section>

  <!-- ═══════════ AUSWAHL ═══════════ -->
  <div v-if="state.picker" class="sheet-bg" @click.self="closePicker">
    <div class="sheet picker">
      <div class="sheet-head">
        <b>{{ state.picker.mode==='card' ? 'Karte wählen' : state.picker.mode==='enchant' ? 'Verzauberung' : SIDE_TITLE[state.picker.side] }}</b>
        <button class="icon-btn small" @click="closePicker" aria-label="Schließen" v-html="ic('x')"></button>
      </div>
      <label class="picker-search"><span v-html="ic('search', 18)"></span><input v-model="state.picker.query" placeholder="Suchen (deutsch oder englisch)" enterkeyhint="search"></label>
      <div v-if="state.picker.mode==='card'" class="chip-row school-filter">
        <button v-for="s in SCHOOLS" :key="s" class="chip school-chip" :class="['s-' + s, { on: state.picker.schoolFilter===s }]" @click="state.picker.schoolFilter = state.picker.schoolFilter===s ? null : s" v-html="ic(s, 16)" :aria-label="schoolName(s)"></button>
      </div>
      <div v-if="state.picker.mode==='mod'" class="custom-mod">
        <div class="chip-row">
          <button v-for="k in SIDE_KINDS[state.picker.side]" :key="k" class="chip" :class="{ on: state.picker.kind===k }" @click="state.picker.kind=k">{{ KINDS[k] }}</button>
        </div>
        <div class="cm-line">
          <input inputmode="text" v-model="state.picker.pct" placeholder="z. B. 35 oder -50" class="pct-input">
          <span>%</span>
          <select v-model="state.picker.school"><option value="any">alle Schulen</option><option v-for="s in SCHOOLS" :key="s" :value="s">{{ schoolName(s) }}</option></select>
          <button class="btn small" @click="addCustomMod">Hinzufügen</button>
        </div>
        <label class="check"><input type="checkbox" v-model="state.picker.allSchools"> auch andere Schulen zeigen</label>
      </div>
      <div class="pick-list">
        <button v-if="state.picker.mode==='enchant'" class="pick" @click="pickEnchant(null)"><span class="pick-name">Keine Verzauberung</span></button>
        <button v-for="c in pickerResults" :key="c.id" class="pick" @click="state.picker.mode==='card' ? pickCard(c) : state.picker.mode==='enchant' ? pickEnchant(c) : addMod(c)">
          <span class="school-dot" :class="'s-' + (c.school || 'any')" v-html="ic(c.school || 'any', 18)"></span>
          <span class="pick-main">
            <span class="pick-name">{{ displayName(c) }}<small v-if="c.source && c.source!=='spell'" class="badge">{{ SOURCE_LABEL[c.source] }}</small></span>
            <span class="pick-sub"><span v-if="c.de && c.en && c.de!==c.en">{{ c.en }} · </span>{{ cardSummary(c) }}</span>
          </span>
          <span class="pick-pips" v-if="c.kind==='damage'">{{ c.pips }}</span>
        </button>
        <div v-if="!pickerResults.length" class="empty">
          <p>Nichts gefunden.</p>
          <p v-if="!state.bundled.length && !state.imported" class="muted small">Noch keine Kartendaten geladen — unter Einstellungen ▸ Kartendaten importieren oder eine eigene Karte anlegen.</p>
          <button class="btn ghost" @click="openForm">Eigene Karte anlegen</button>
        </div>
      </div>
    </div>
  </div>

  <!-- Eigene Karte -->
  <div v-if="state.form" class="sheet-bg" @click.self="state.form=null">
    <div class="sheet form">
      <div class="sheet-head"><b>Eigene Karte / Buff</b><button class="icon-btn small" @click="state.form=null" v-html="ic('x')" aria-label="Schließen"></button></div>
      <div class="chip-row wrap">
        <button v-for="(label,k) in KINDS" :key="k" class="chip" :class="{ on: state.form.kind===k }" @click="state.form.kind=k">{{ label }}</button>
      </div>
      <label class="field"><span>Name</span><input v-model="state.form.name" maxlength="50" class="form-name"></label>
      <label v-if="state.form.kind!=='enchant'" class="field"><span>Schule</span>
        <select v-model="state.form.school"><option v-if="state.form.kind!=='damage'" value="any">alle Schulen</option><option v-for="s in SCHOOLS" :key="s" :value="s">{{ schoolName(s) }}</option></select></label>
      <template v-if="state.form.kind==='damage'">
        <div class="two"><label class="field"><span>Schaden von</span><input inputmode="numeric" v-model="state.form.min" class="form-min"></label><label class="field"><span>bis</span><input inputmode="numeric" v-model="state.form.max" class="form-max"></label></div>
        <div class="two"><label class="field"><span>Über Zeit gesamt</span><input inputmode="numeric" v-model="state.form.dotTotal"></label><label class="field"><span>Runden</span><input inputmode="numeric" v-model="state.form.dotRounds"></label></div>
      </template>
      <label v-else-if="state.form.kind==='enchant'" class="field"><span>Bonus (flach)</span><input inputmode="numeric" v-model="state.form.flat"></label>
      <label v-else class="field"><span>Prozent (− für Schilde/Schwächen)</span><input inputmode="text" v-model="state.form.pct" class="form-pct"></label>
      <button class="btn" @click="saveForm">Speichern</button>
    </div>
  </div>

  <!-- Was ist neu / Update -->
  <div v-if="state.whatsNew.length" class="sheet-bg" @click.self="state.whatsNew=[]">
    <div class="sheet news">
      <div class="sheet-head"><b>Was ist neu</b><button class="icon-btn small" @click="state.whatsNew=[]" v-html="ic('x')" aria-label="Schließen"></button></div>
      <div v-for="e in state.whatsNew" :key="e.version" class="news-entry"><b>Version {{ e.version }}</b> <span class="muted small">{{ e.date }}</span><ul><li v-for="(c,i) in e.changes" :key="i">{{ c }}</li></ul></div>
    </div>
  </div>
  <div v-if="state.updateReady" class="sheet-bg"><div class="sheet"><p>Eine neue Version ist bereit.</p><div class="btn-row"><button class="btn ghost" @click="state.updateReady=false">Später</button><button class="btn" @click="restartForUpdate">Neu starten</button></div></div></div>

  <div v-if="state.busy" class="busy"><div class="spinner"></div><p>{{ state.busy }}</p></div>
  <transition name="fade"><div v-if="state.toast" class="toast" :key="state.toastKey">{{ state.toast }}</div></transition>
</div>`,
};

// ── Start ─────────────────────────────────────────────────────────────────────
function initDiagnostics() {
  window.addEventListener('error', (e) => log('error', 'Unbehandelter Fehler', { message: e.message, name: 'Error' }));
  window.addEventListener('unhandledrejection', (e) => log('error', 'Unbehandelte Ablehnung', e.reason));
  window.addEventListener('pagehide', flushCombat);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushCombat(); });
}

async function init() {
  const t0 = performance.now();
  initDiagnostics();
  log('app', 'Start', { build: BUILD, standalone: matchMedia('(display-mode: standalone)').matches });
  const { cards, meta } = await fetchBundled();
  state.bundled = cards; state.bundledMeta = meta; state.ready = true;
  log('app', 'Kartendaten geladen', { bundled: cards.length, imported: state.imported?.cards?.length || 0, tookMs: Math.round(performance.now() - t0) });
  maybeShowWhatsNew();
  if ('serviceWorker' in navigator && !/^(localhost|127\.)/.test(location.hostname)) {
    try {
      swReg = await navigator.serviceWorker.register('./sw.js');
      log('sw', 'Service Worker registriert');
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
  window.__w1s = { state, result, card, school, allCards, Store };
}
