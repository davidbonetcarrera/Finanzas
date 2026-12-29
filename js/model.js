// Modelo de datos: estado, plantillas y generación de meses.
// Cada mes guarda una COPIA independiente de sus partidas: cambiar un mes
// o una plantilla nunca modifica los meses ya creados.

import { tagKey } from './tags.js';

export const SCHEMA_VERSION = 1;

export const CATS = [
  { key: 'fixed', label: 'Gastos fijos' },
  { key: 'baby', label: 'Gastos del bebé' },
  { key: 'general', label: 'Gastos generales' },
];

// Categorías de gastos configurables por perfil (templates.cats = [{ id, label }]).
// Las tres de base siempre existen (se pueden renombrar); las nuevas tienen
// id «c» + 10 caracteres y se guardan como month[id] / templates[id].
export const BASE_CAT_KEYS = CATS.map((c) => c.key);
export const isCustomCat = (k) => typeof k === 'string' && /^c[a-z0-9]{10}$/.test(k);
export const newCatId = () => 'c' + uid().slice(0, 10);
export const defaultCats = () => CATS.map((c) => ({ id: c.key, label: c.label }));
/** Lista de categorías de gastos del perfil: [{ key, label }]. */
export function catList(state) {
  const list = (state && state.templates && state.templates.cats) || defaultCats();
  return list.map((c) => ({ key: c.id, label: c.label }));
}
/** Claves de categorías de gastos presentes en un mes (base + nuevas). */
export function monthCatKeys(month) {
  if (!month) return BASE_CAT_KEYS;
  return [...BASE_CAT_KEYS, ...Object.keys(month).filter(isCustomCat)];
}
// «Gastos generales» son gastos sueltos (no se repiten); el resto puede repetirse.
export const recurringCat = (k) => k !== 'general';

// Ahorros: sección aparte. No es gasto, pero se resta del saldo del mes.
export const SAVINGS = { key: 'savings', label: 'Ahorros' };

// Reembolsos: pagos que alguien os devolverá. El pago ya está incluido en los
// gastos; cuando se marca como reembolsado, su importe se suma al saldo.
export const REIMB = { key: 'reimb', label: 'Reembolsos' };

export const MONTH_NAMES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio',
  'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

// [nombre, modo] — 'tx' = presupuesto + desglose de transacciones, 'direct' = importe directo
export const FIXED_SEED = [
  ['Renta', 'direct'], ['Inversion', 'direct'], ['Luz', 'tx'], ['Internet', 'direct'],
  ['Super', 'tx'], ['Letra BMW', 'direct'], ['Letra Suzuki', 'direct'], ['IFARU', 'direct'],
  ['Deuda muebles', 'direct'], ['Seguro coche', 'direct'], ['Seguro salud', 'direct'],
  ['Gasolina', 'tx'], ['Panapass', 'tx'], ['Ginecologo', 'tx'], ['Limpieza casa', 'direct'],
];

export function uid() {
  return globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16);
}

export function newState() {
  return {
    v: SCHEMA_VERSION,
    settings: { autoLockMin: 5, theme: 'dark', carryAmounts: true },
    meta: { created: Date.now(), lastBackup: null },
    templates: {
      cats: defaultCats(),
      income: [],
      fixed: FIXED_SEED.map(([name, mode], i) => ({ id: 'fx' + (i + 1), name, mode, amount: 0, budget: 0 })),
      baby: [],
      savings: [],
      jobs: [],
    },
    months: {},
  };
}

export function monthKey(year, month1) {
  return `${year}-${String(month1).padStart(2, '0')}`;
}
export function parseKey(key) {
  const [y, m] = key.split('-').map(Number);
  return { year: y, month: m };
}
export function shiftKey(key, delta) {
  const { year, month } = parseKey(key);
  const d = (year * 12 + (month - 1)) + delta;
  return monthKey(Math.floor(d / 12), (d % 12) + 1);
}
export function keyLabel(key) {
  const { year, month } = parseKey(key);
  return `${MONTH_NAMES[month - 1]} ${year}`;
}
export function yearKeys(year) {
  return Array.from({ length: 12 }, (_, i) => monthKey(year, i + 1));
}
export function isValidKey(key) {
  return typeof key === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(key);
}

export function newItem({ name = '', mode = 'direct', amount = 0, budget = 0, tpl = null, paid = false, date = '', notes = '', tag = '' } = {}) {
  return { id: uid(), tpl, name, mode, amount, paid, budget, date, notes, tag, tx: [] };
}
// tag '' en una transacción = usa el tipo de su partida
export function newTx({ date = '', desc = '', amount = 0, paid = false, tag = '' } = {}) {
  return { id: uid(), date, desc, amount, paid, tag };
}
// Horas trabajadas aparte, agrupadas por empresa/cliente: sólo un contador
// informativo (no cuenta en ningún total).
export function newJob({ name = '', rate = 0, tpl = null } = {}) {
  return { id: uid(), tpl, name, rate, entries: [] };
}
export function newHours({ date = '', minutes = 0, desc = '', paid = false } = {}) {
  return { id: uid(), date, minutes, desc, paid };
}

/**
 * Pasa las horas sin cobrar de un mes al siguiente (con su día real), dentro
 * de la misma empresa (se crea en el mes destino si no existe).
 * Devuelve los minutos movidos.
 */
export function moveUnpaidHours(state, fromKey, toKey, virtual, jobId = null) {
  const from = state.months[fromKey];
  if (!from || !from.jobs) return 0;
  let moved = 0;
  for (const j of from.jobs) {
    if (jobId && j.id !== jobId) continue;
    const unpaid = j.entries.filter((x) => !x.paid);
    if (!unpaid.length) continue;
    const to = ensureMonth(state, toKey, virtual);
    to.jobs = to.jobs || [];
    const norm = (n) => (n || '').trim().toLowerCase();
    let t = (j.tpl && to.jobs.find((y) => y.tpl === j.tpl)) || to.jobs.find((y) => norm(y.name) === norm(j.name));
    if (!t) { t = newJob({ name: j.name, rate: j.rate, tpl: j.tpl }); to.jobs.push(t); }
    if (!t.rate) t.rate = j.rate;
    for (const x of unpaid) { t.entries.push({ ...x, id: uid() }); moved += x.minutes; }
    j.entries = j.entries.filter((x) => x.paid);
  }
  return moved;
}
export const jobMinutes = (j) => j.entries.reduce((a, x) => a + x.minutes, 0);

/** "2:30", "2.5", "2,5", "2h30", "3" -> minutos (null si no es válido). */
export function parseHours(text) {
  const t = String(text || '').trim().toLowerCase().replace(/\s+/g, '');
  let m = t.match(/^(\d{1,2})(?::|h)(\d{1,2})?(?:m|min)?$/);
  let min = null;
  if (m) { if (m[2] !== undefined && Number(m[2]) > 59) return null; min = Number(m[1]) * 60 + Number(m[2] || 0); }
  else if ((m = t.match(/^(\d{1,2})(?:[.,](\d{1,2}))?h?$/))) min = Math.round(Number(m[1] + '.' + (m[2] || '0')) * 60);
  return min !== null && min > 0 && min <= 24 * 60 ? min : null;
}
export function fmtHours(minutes) {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
export const hoursMoney = (minutes, rate) => Math.round((minutes * rate) / 60);

export function newIncome({ name = '', amount = 0, date = '', notes = '', tpl = null } = {}) {
  return { id: uid(), tpl, name, amount, date, notes };
}

/** Mes guardado más reciente anterior a `key` (para arrastrar importes habituales). */
export function latestBefore(state, key) {
  const keys = Object.keys(state.months).filter((k) => k < key).sort();
  return keys.length ? state.months[keys[keys.length - 1]] : null;
}

/**
 * Genera un mes nuevo a partir de las plantillas. Los importes/presupuestos
 * se toman del mes anterior más reciente (si existe) o de la plantilla.
 * Estados de pago y transacciones empiezan siempre vacíos.
 */
export function buildMonth(state, key) {
  const prev = state.settings.carryAmounts === false ? null : latestBefore(state, key);
  const carry = (t, list) => {
    const p = list ? list.find((i) => i.tpl === t.id) : null;
    return newItem({
      tpl: t.id, name: t.name, mode: t.mode, tag: (p && p.tag) || t.tag || '',
      amount: p ? p.amount : (t.amount || 0),
      budget: p ? p.budget : (t.budget || 0),
    });
  };
  return {
    key,
    created: Date.now(),
    incomes: state.templates.income.map((t) => {
      const p = prev ? prev.incomes.find((i) => i.tpl === t.id) : null;
      return newIncome({ tpl: t.id, name: t.name, amount: p ? p.amount : (t.amount || 0) });
    }),
    ...Object.fromEntries(catList(state).map(({ key }) => [key,
      recurringCat(key) ? (state.templates[key] || []).map((t) => carry(t, prev && prev[key])) : []])),
    savings: (state.templates.savings || []).map((t) => carry(t, prev && prev.savings)),
    budgetsClosed: false,
    reimb: [],
    jobs: (state.templates.jobs || []).map((t) => {
      const p = prev && prev.jobs ? prev.jobs.find((j) => j.tpl === t.id) : null;
      return newJob({ tpl: t.id, name: t.name, rate: p ? p.rate : (t.rate || 0) });
    }),
  };
}

/**
 * Devuelve el mes para mostrarlo. Si no existe aún se genera de forma
 * "virtual" (no se guarda hasta que el usuario cambie algo).
 */
export function viewMonth(state, key, virtual) {
  if (state.months[key]) return state.months[key];
  if (!virtual.has(key)) virtual.set(key, buildMonth(state, key));
  return virtual.get(key);
}

/** Devuelve el mes guardado, creándolo (a partir del virtual si existe). */
export function ensureMonth(state, key, virtual) {
  if (!state.months[key]) {
    state.months[key] = (virtual && virtual.get(key)) || buildMonth(state, key);
    if (virtual) virtual.delete(key);
  }
  return state.months[key];
}

/**
 * Icono preestablecido de una partida que se repite cada mes: se guarda en la
 * plantilla (meses nuevos) y se pone en esa misma partida de todos los meses
 * guardados. Devuelve cuántas partidas de meses guardados cambiaron.
 */
export function setTemplateTag(state, cat, tplId, tag) {
  const t = (state.templates[cat] || []).find((q) => q.id === tplId);
  if (!t) return 0;
  t.tag = tag;
  const norm = (n) => (n || '').trim().toLowerCase();
  let changed = 0;
  for (const k of Object.keys(state.months)) {
    for (const x of state.months[k][cat]) {
      const same = x.tpl ? x.tpl === tplId : norm(x.name) === norm(t.name);
      if (same && x.tag !== tag) { x.tag = tag; changed += 1; }
    }
  }
  return changed;
}

export function findItem(month, cat, id) {
  return month[cat].find((i) => i.id === id) || null;
}

// ---------------------------------------------------------------------------
// Normalización: reconstruye el estado sólo con campos conocidos y tipos
// correctos. Se usa al descifrar y al importar copias (evita datos corruptos
// o manipulados, p. ej. claves "__proto__").

const str = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
const cents = (v) => (Number.isFinite(v) ? Math.max(-99_999_999_999, Math.min(99_999_999_999, Math.round(v))) : 0);
const bool = (v) => v === true;
const date = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
const mode = (v) => (v === 'tx' ? 'tx' : 'direct');
const id = (v) => (typeof v === 'string' && /^[\w-]{1,40}$/.test(v) ? v : uid());
const tplId = (v) => (typeof v === 'string' && /^[\w-]{1,40}$/.test(v) ? v : null);
const arr = (v, max = 5000) => (Array.isArray(v) ? v.slice(0, max) : []);

function normTx(t) {
  t = t || {};
  return { id: id(t.id), date: date(t.date), desc: str(t.desc), amount: cents(t.amount), paid: bool(t.paid), tag: tagKey(t.tag) };
}
function normItem(i) {
  i = i || {};
  return {
    id: id(i.id), tpl: tplId(i.tpl), name: str(i.name, 80), mode: mode(i.mode),
    amount: cents(i.amount), paid: bool(i.paid), budget: cents(i.budget),
    date: date(i.date), notes: str(i.notes, 500), tx: arr(i.tx).map(normTx),
    tag: tagKey(i.tag),
    src: i.src === 'leftover' ? 'leftover' : '',
    done: bool(i.done),
    who: str(i.who, 80),
    paidDate: date(i.paidDate),
  };
}
const normEntry = (x) => { x = x || {}; return { id: id(x.id), date: date(x.date), minutes: Math.max(0, Math.min(1440, Math.round(Number(x.minutes) || 0))), desc: str(x.desc, 120), paid: bool(x.paid) }; };
function normJob(j) {
  j = j || {};
  return { id: id(j.id), tpl: tplId(j.tpl), name: str(j.name, 80), rate: Math.max(0, cents(j.rate)), entries: arr(j.entries).map(normEntry) };
}
function normIncome(i) {
  i = i || {};
  return { id: id(i.id), tpl: tplId(i.tpl), name: str(i.name, 80), amount: cents(i.amount), date: date(i.date), notes: str(i.notes, 500) };
}
function normTpl(t, withMode = true) {
  t = t || {};
  const o = { id: id(t.id), name: str(t.name, 80), amount: cents(t.amount) };
  if (withMode) { o.mode = mode(t.mode); o.budget = cents(t.budget); o.tag = tagKey(t.tag); }
  return o;
}

export function normalizeState(raw) {
  if (!raw || typeof raw !== 'object' || raw.v !== SCHEMA_VERSION || !raw.templates || !raw.months) {
    throw new Error('Formato de datos no reconocido');
  }
  const s = newState();
  const set = raw.settings || {};
  s.settings.autoLockMin = [1, 2, 5, 10, 15, 30].includes(set.autoLockMin) ? set.autoLockMin : 5;
  s.settings.theme = set.theme === 'light' ? 'light' : 'dark';
  s.settings.carryAmounts = set.carryAmounts !== false;
  const oldRate = Math.max(0, cents(set.hourRate)); // v1.6
  const meta = raw.meta || {};
  s.meta.created = Number.isFinite(meta.created) ? meta.created : Date.now();
  s.meta.lastBackup = Number.isFinite(meta.lastBackup) ? meta.lastBackup : null;
  s.templates.income = arr(raw.templates.income, 200).map((t) => normTpl(t, false));
  // categorías de gastos: las de base siempre, en su orden guardado; después las nuevas
  const cats = [];
  const seenCat = new Set();
  for (const c of arr(raw.templates.cats, 30)) {
    if (!c || typeof c !== 'object') continue;
    const k = c.id;
    if (seenCat.has(k) || !(BASE_CAT_KEYS.includes(k) || isCustomCat(k))) continue;
    seenCat.add(k);
    cats.push({ id: k, label: str(c.label, 40) || CATS.find((x) => x.key === k)?.label || 'Gastos' });
  }
  for (const c of CATS) if (!seenCat.has(c.key)) cats.splice(CATS.indexOf(c), 0, { id: c.key, label: c.label });
  s.templates.cats = cats;
  const customCats = cats.map((c) => c.id).filter(isCustomCat);
  s.templates.fixed = arr(raw.templates.fixed, 200).map((t) => normTpl(t));
  s.templates.baby = arr(raw.templates.baby, 200).map((t) => normTpl(t));
  for (const k of customCats) s.templates[k] = arr(raw.templates[k], 200).map((t) => normTpl(t));
  s.templates.savings = arr(raw.templates.savings, 200).map((t) => normTpl(t));
  // Sección «Horas» quitada de este perfil (las horas guardadas se conservan)
  if (raw.templates.hoursOff === true) s.templates.hoursOff = true;
  s.templates.jobs = arr(raw.templates.jobs, 100).map((t) => { t = t || {}; return { id: id(t.id), name: str(t.name, 80), rate: Math.max(0, cents(t.rate)) }; });
  // Código del hogar para la sincronización (sólo en este dispositivo; no se sincroniza)
  if (raw.sync && typeof raw.sync.code === 'string' && /^[A-Za-z0-9_-]{43}$/.test(raw.sync.code)) s.sync = { code: raw.sync.code };
  s.months = Object.create(null);
  for (const k of Object.keys(raw.months)) {
    if (!isValidKey(k)) continue;
    const m = raw.months[k] || {};
    s.months[k] = {
      key: k,
      created: Number.isFinite(m.created) ? m.created : Date.now(),
      incomes: arr(m.incomes).map(normIncome),
      fixed: arr(m.fixed).map(normItem),
      baby: arr(m.baby).map(normItem),
      general: arr(m.general).map(normItem),
      savings: arr(m.savings).map(normItem),
      budgetsClosed: bool(m.budgetsClosed),
      reimb: arr(m.reimb).map(normItem),
      jobs: arr(m.jobs, 100).map(normJob),
    };
    for (const ck of customCats) s.months[k][ck] = arr(m[ck]).map(normItem);
    // v1.6 guardaba las horas sin empresa: se pasan a un apartado «Horas»
    if (Array.isArray(m.hours) && m.hours.length && !s.months[k].jobs.length) {
      s.months[k].jobs.push(normJob({ id: 'h-' + k, name: 'Horas', rate: cents(m.hourRate) || oldRate, entries: m.hours }));
    }
  }
  return s;
}

// ---------------------------------------------------------------------------
// Perfiles (v2): varias finanzas separadas (p. ej. casa de la ciudad y casa de
// la playa) dentro de los mismos datos cifrados. Ajustes, contraseña y
// sincronización son comunes; cada perfil tiene sus plantillas y sus meses.

export const ROOT_VERSION = 2;
export const PROFILE_ICONS = ['🏠', '🏖️', '🏢', '🏡', '🌴', '⛰️', '🚗', '💼', '👶', '❤️', '🐾', '⭐'];

export function newProfile(name = 'Casa', icon = '🏠', id = uid()) {
  const b = newState();
  b.templates.fixed = []; // un perfil nuevo empieza sin gastos base
  return { id, name, icon, templates: b.templates, months: b.months };
}

export function newRoot() {
  const b = newState();
  return { v: ROOT_VERSION, settings: b.settings, meta: b.meta, profiles: [{ id: 'main', name: 'Casa', icon: '🏠', templates: b.templates, months: b.months }] };
}

/** Acepta el formato antiguo (v1, un solo perfil) o el de perfiles (v2). */
export function normalizeRoot(raw) {
  if (raw && raw.v === SCHEMA_VERSION) {
    const f = normalizeState(raw);
    const out = { v: ROOT_VERSION, settings: f.settings, meta: f.meta, profiles: [{ id: 'main', name: 'Casa', icon: '🏠', templates: f.templates, months: f.months }] };
    if (f.sync) out.sync = f.sync;
    return out;
  }
  if (!raw || typeof raw !== 'object' || raw.v !== ROOT_VERSION || !Array.isArray(raw.profiles) || !raw.profiles.length) {
    throw new Error('Formato de datos no reconocido');
  }
  let first = null;
  const seen = new Set();
  const profiles = [];
  for (const p of raw.profiles.slice(0, 20)) {
    if (!p || typeof p !== 'object') continue;
    const f = normalizeState({ v: SCHEMA_VERSION, settings: raw.settings, meta: raw.meta, sync: raw.sync, templates: p.templates || {}, months: p.months || {} });
    if (!first) first = f;
    let pid = id(p.id);
    if (seen.has(pid)) pid = uid();
    seen.add(pid);
    profiles.push({ id: pid, name: str(p.name, 40) || 'Perfil', icon: PROFILE_ICONS.includes(p.icon) ? p.icon : '🏠', templates: f.templates, months: f.months });
  }
  if (!first) throw new Error('Formato de datos no reconocido');
  const out = { v: ROOT_VERSION, settings: first.settings, meta: first.meta, profiles };
  if (first.sync) out.sync = first.sync;
  return out;
}

/** Vista de un perfil con la forma de siempre (settings/meta son los comunes). */
export function viewOf(root, profileId) {
  const p = root.profiles.find((x) => x.id === profileId) || root.profiles[0];
  const v = { v: SCHEMA_VERSION, settings: root.settings, meta: root.meta, templates: p.templates, months: p.months };
  Object.defineProperty(v, 'profile', { value: p, enumerable: false });
  Object.defineProperty(v, 'root', { value: root, enumerable: false });
  // el código de sincronización es del conjunto (no se guarda en la vista)
  Object.defineProperty(v, 'sync', {
    enumerable: false, configurable: true,
    get: () => root.sync,
    set: (x) => { if (x === undefined) delete root.sync; else root.sync = x; },
  });
  return v;
}

