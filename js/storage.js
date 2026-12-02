// storage.js — alles, was lokal gespeichert wird (localStorage, Präfix w1s_).
// Die reinen Teile (Profile, Sicherung) sind unit-getestet; `load`/`save`
// greifen nur über `store()` auf localStorage zu, damit Node-Tests einen
// Ersatz einsetzen können.
import { sanitizeRules, sanitizeOverrides, migrateLegacyTable } from './resists.js';
import { SCHOOLS, DEFAULT_CURVE } from './damage.js';

export const PREFIX = 'w1s_';
export const KEYS = {
  PROFILES: 'profiles',        // [{id, name, school, stats:{<schule>:{damage,flat,pierce}}, critMult}]
  ACTIVE: 'active_profile',    // id
  SETTINGS: 'settings',        // {curve, ...}
  COMBAT: 'combat',            // aktuelle Auswahl im Kampf (Komfort)
  IMPORTED: 'imported_cards',  // {meta, cards} aus dem In-App-Import
  CUSTOM: 'custom_cards',      // eigene Karten/Modifikatoren
  IMAGES: 'card_images',       // {kartenId: dataURL} — eigene Kartenbilder (verkleinert)
  SEEN_VERSION: 'seen_version',// gerätelokal: „Was ist neu“
  DE_NAMES: 'de_names',          // eigene Korrekturen deutscher Kartennamen { id: name }
  HIDDEN: 'hidden_cards',        // vom Nutzer gelöschte Karten (ausgelieferte/importierte), auch für erneute Importe
};

let backend = null;
export function useStore(s) { backend = s; }
function store() { return backend || globalThis.localStorage; }

export function load(key, fallback = null) {
  try { const raw = store().getItem(PREFIX + key); return raw == null ? fallback : JSON.parse(raw); } catch { return fallback; }
}
export function save(key, value) {
  try { store().setItem(PREFIX + key, JSON.stringify(value)); return true; } catch { return false; }
}
export function remove(key) { try { store().removeItem(PREFIX + key); } catch {} }

// ── Profile ─────────────────────────────────────────────────────────────────
const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };

export function emptyStats() {
  return Object.fromEntries(SCHOOLS.map((s) => [s, { damage: 0, flat: 0, pierce: 0 }]));
}

export function newProfile(name = 'Mein Zauberer', school = 'fire', id = 'p' + Date.now().toString(36)) {
  return { id, name, school, stats: emptyStats(), critMult: DEFAULT_CURVE.critMult };
}

/** Unvollständige/fremde Profile reparieren (Import, alte Stände). */
export function sanitizeProfile(p) {
  if (!p || typeof p !== 'object') return null;
  const base = newProfile(String(p.name || 'Zauberer').slice(0, 40), SCHOOLS.includes(p.school) ? p.school : 'fire', String(p.id || 'p' + Math.random().toString(36).slice(2, 8)));
  for (const s of SCHOOLS) {
    const st = (p.stats && p.stats[s]) || {};
    base.stats[s] = { damage: num(st.damage), flat: num(st.flat), pierce: num(st.pierce) };
  }
  base.critMult = num(p.critMult, DEFAULT_CURVE.critMult) || DEFAULT_CURVE.critMult;
  return base;
}

export function loadProfiles() {
  const list = (load(KEYS.PROFILES, []) || []).map(sanitizeProfile).filter(Boolean);
  if (!list.length) list.push(newProfile());
  return list;
}

// ── Einstellungen ───────────────────────────────────────────────────────────
export function defaultSettings() {
  return { curve: JSON.parse(JSON.stringify(DEFAULT_CURVE)), showSteps: false, enemyRules: sanitizeRules(null), enemyOverrides: { mob: {}, boss: {} }, numpad: 'auto', absResist: 0 };
}
export function loadSettings() {
  const s = load(KEYS.SETTINGS, {}) || {};
  const d = defaultSettings();
  const c = s.curve || {};
  return {
    ...d, ...s,
    // Gegner: Formel + manuelle Korrekturen (ältere Stände hatten eine volle Tabelle).
    enemyRules: sanitizeRules(s.enemyRules),
    enemyOverrides: s.enemyOverrides ? sanitizeOverrides(s.enemyOverrides) : migrateLegacyTable(s.enemyTable),
    enemyTable: undefined,
    hpStart: undefined,
    curve: {
      dmg: { ...d.curve.dmg, ...(c.dmg || {}) },
      res: { ...d.curve.res, ...(c.res || {}) },
      critMult: num(c.critMult, d.curve.critMult),
    },
  };
}

// ── Sicherung (Export/Import als Datei) ─────────────────────────────────────
// Die Sicherung enthält ALLES, was die App speichert: jeden Schlüssel mit dem
// Präfix w1s_ (Profile, Einstellungen, eigene Karten, importierte Kartendaten,
// aktuelle Kampf-Auswahl, Diagnoseprotokoll …). Generisch statt einer Liste,
// damit ein neues Datenfeld nie vergessen werden kann.
export const BACKUP_KIND = 'w101-schaden-backup';

function allKeys() {
  const st = store(); const out = [];
  if (typeof st.length === 'number' && typeof st.key === 'function') {
    for (let i = 0; i < st.length; i++) { const k = st.key(i); if (k && k.startsWith(PREFIX)) out.push(k); }
  } else if (st.m instanceof Map) { for (const k of st.m.keys()) if (k.startsWith(PREFIX)) out.push(k); }
  return out.sort();
}

export function collectBackup() {
  const data = {};
  for (const k of allKeys()) {
    const raw = store().getItem(k);
    try { data[k.slice(PREFIX.length)] = JSON.parse(raw); } catch { data[k.slice(PREFIX.length)] = raw; }
  }
  return { kind: BACKUP_KIND, v: 2, exportedAt: new Date().toISOString(), data };
}

/** Sicherung prüfen und einspielen (ersetzt den kompletten Stand). Wirft bei
 *  fremden Dateien. Versteht auch das alte Format v1 (einzelne Felder). */
export function applyBackup(backup) {
  if (!backup || backup.kind !== BACKUP_KIND) throw new Error('keine Sicherung dieser App');
  let data = backup.data;
  if (backup.v === 1 || !data) {
    data = { [KEYS.PROFILES]: backup.profiles, [KEYS.ACTIVE]: backup.active, [KEYS.SETTINGS]: backup.settings, [KEYS.CUSTOM]: backup.custom, [KEYS.IMPORTED]: backup.imported };
  }
  const profiles = (data[KEYS.PROFILES] || []).map(sanitizeProfile).filter(Boolean);
  if (!profiles.length) throw new Error('Sicherung enthält kein Profil');
  for (const k of allKeys()) store().removeItem(k);
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined || v === null || !/^[a-z0-9_]+$/i.test(k)) continue;
    save(k, v);
  }
  save(KEYS.PROFILES, profiles);
  save(KEYS.ACTIVE, profiles.some((p) => p.id === data[KEYS.ACTIVE]) ? data[KEYS.ACTIVE] : profiles[0].id);
  return { profiles: profiles.length, keys: Object.keys(data).length };
}

/** Datei teilen (iOS „In Dateien sichern“) oder herunterladen. */
export async function downloadJson(obj, filename) {
  const blob = new Blob([JSON.stringify(obj, null, 1)], { type: 'application/json' });
  if (navigator.canShare) {
    try {
      const file = new File([blob], filename, { type: 'application/json' });
      if (navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); return; }
    } catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}

export function readFileAsJson(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => { try { resolve(JSON.parse(r.result)); } catch (e) { reject(new Error('keine gültige JSON-Datei')); } };
    r.onerror = () => reject(new Error('Datei nicht lesbar'));
    r.readAsText(file);
  });
}

/**
 * Kartenbild verkleinern (Hochformat, max. 360 px breit, JPEG) — Bilder bleiben
 * so ~20–40 KB und passen zu Dutzenden in localStorage (und in die Sicherung).
 */
export function imageToDataUrl(file, maxW = 360, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxW / img.naturalWidth);
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * scale));
      c.height = Math.max(1, Math.round(img.naturalHeight * scale));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Bild nicht lesbar')); };
    img.src = url;
  });
}
