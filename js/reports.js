// Datos de informes (mensual / anual / varios meses) y libro Excel.
// Regla: en partidas con desglose, el gasto real ES la suma de sus
// transacciones; las hojas lo indican para no sumar dos veces.

import { catList, SAVINGS, keyLabel, parseKey, MONTH_NAMES } from './model.js';
import { itemCalc, monthCalc, periodCalc, tagCalc, tagList } from './calc.js';
import { tagInfo } from './tags.js';
import { toNumber } from './money.js';

export function itemStatus(c) {
  if (c.real === 0) return c.mode === 'tx' ? 'Sin gasto' : 'Sin importe';
  if (c.pending === 0) return 'Pagado';
  if (c.paid === 0) return 'Pendiente';
  return 'Pago parcial';
}

export function savingStatus(c) {
  if (c.real === 0) return 'Sin importe';
  if (c.pending === 0) return 'Apartado';
  if (c.paid === 0) return 'Por apartar';
  return 'Apartado en parte';
}

export function periodTitle(keys) {
  const sorted = [...keys].sort();
  if (sorted.length === 1) return `Informe mensual · ${keyLabel(sorted[0])}`;
  const years = [...new Set(sorted.map((k) => parseKey(k).year))];
  if (years.length === 1 && sorted.length === 12) return `Informe anual ${years[0]}`;
  if (sorted.length <= 4) return `Informe · ${sorted.map((k) => keyLabel(k)).join(', ')}`;
  return `Informe · ${keyLabel(sorted[0])} a ${keyLabel(sorted[sorted.length - 1])} (${sorted.length} meses)`;
}

/** Nombre del perfil para los informes (sólo si hay más de uno). */
export function profileName(state) {
  return state && state.root && state.root.profiles.length > 1 && state.profile ? state.profile.name : '';
}
const slugify = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function fileSlug(keys, state = null) {
  const p = profileName(state);
  const base = fileSlugBase(keys);
  return p && slugify(p) ? `${base}-${slugify(p)}` : base;
}

function fileSlugBase(keys) {
  const sorted = [...keys].sort();
  if (sorted.length === 1) return `finanzas-${sorted[0]}`;
  const years = [...new Set(sorted.map((k) => parseKey(k).year))];
  if (years.length === 1 && sorted.length === 12) return `finanzas-anual-${years[0]}`;
  return `finanzas-${sorted[0]}_a_${sorted[sorted.length - 1]}`;
}

export function reportData(state, keys) {
  const sorted = [...keys].sort();
  const months = sorted.map((key) => {
    const month = state.months[key] || null;
    const calc = monthCalc(month);
    const cats = catList(state).map(({ key: cat, label }) => ({
      key: cat, label,
      items: month && month[cat] ? month[cat].map((it) => {
        const c = itemCalc(it);
        return { name: it.name, tag: it.tag || '', mode: it.mode, date: it.date, notes: it.notes, calc: c, status: itemStatus(c),
          tx: it.mode === 'tx' ? [...it.tx].sort((a, b) => (a.date || '').localeCompare(b.date || '')) : [] };
      }) : [],
      calc: calc.cats[cat] || { real: 0, paid: 0, pending: 0, budget: 0, budgetReal: 0, remaining: 0, unspent: 0, reserved: 0, over: 0, count: 0, committed: 0 },
    }));
    const mapItem = (it) => {
      const c = itemCalc(it);
      return { name: it.name, mode: it.mode, date: it.date, notes: it.notes, calc: c, status: savingStatus(c),
        tx: it.mode === 'tx' ? [...it.tx].sort((a, b) => (a.date || '').localeCompare(b.date || '')) : [] };
    };
    const savings = { key: SAVINGS.key, label: SAVINGS.label, items: month && month.savings ? month.savings.map(mapItem) : [], calc: calc.savingsCat };
    const reimb = (month && month.reimb ? month.reimb : []).map((it) => ({ name: it.name, who: it.who, date: it.date, paidDate: it.paidDate, notes: it.notes, amount: it.amount, paid: it.paid }));
    return { reimb, savings, key, label: keyLabel(key), short: MONTH_NAMES[parseKey(key).month - 1].slice(0, 3) + ' ' + String(parseKey(key).year).slice(2), month, calc, cats,
      incomes: month ? month.incomes : [], byTag: tagCalc(month) };
  });
  const pname = profileName(state);
  return { keys: sorted, single: sorted.length === 1, title: periodTitle(sorted) + (pname ? ` · ${pname}` : ''), months, period: periodCalc(state, sorted) };
}

const M = (cents) => ({ v: toNumber(cents), t: 'money' });
const MB = (cents) => ({ v: toNumber(cents), t: 'money', bold: true });

function colLetter(i) { let s = ''; i += 1; while (i > 0) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); } return s; }

export function workbookSheets(state, keys, now = new Date()) {
  const r = reportData(state, keys);
  const sheets = [];

  // --- Resumen ---
  const cl = r.period.cats;
  const head = ['Mes', 'Ingresos', ...cl.map((c) => `${c.label} (con presupuesto)`), 'Gasto real total',
    'Pagado', 'Pendiente de pago', 'Presupuesto por gastar (reservado)', 'Ahorro', 'Reembolsos cobrados', 'Gasto neto (gastos con presupuesto − reembolsos cobrados)', 'Saldo libre (ingresos − gastos − reservado − ahorro + reembolsos cobrados)', 'Disponible tras pagos y ahorro (+ reembolsos cobrados)', 'Reembolsos por cobrar',
    'Presupuesto asignado', 'Gasto real en partidas con presupuesto', 'Presupuesto restante (− = exceso)'];
  const rows = [
    [{ v: r.title, title: true }],
    [`Generado el ${now.toLocaleDateString('es-PA')} · importes en USD`],
    ['El gasto real de las partidas con desglose es la suma de sus transacciones (hoja Transacciones). Los presupuestos no se cuentan como gasto. El saldo libre resta el presupuesto completo: lo que aún no se ha gastado aparece como «Presupuesto por gastar (reservado)» hasta finalizar la partida; entonces el sobrante vuelve al saldo. El ahorro no es gasto, pero también se resta. Los reembolsos ya están incluidos en los gastos: al cobrarlos se restan del gasto neto y se suman al saldo.'],
    [],
    head,
  ];
  const first = rows.length + 1;
  for (const m of r.months) {
    const c = m.calc;
    rows.push([m.label, M(c.income), ...cl.map((x) => M(c.cats[x.key] ? c.cats[x.key].committed : 0)), M(c.real),
      M(c.paid), M(c.pending), M(c.reserved), M(c.savings), M(c.reimbDone), M(c.net), M(c.balance), M(c.cashNow), M(c.reimbPending), M(c.budget), M(c.budgetReal), M(c.budgetRemaining)]);
  }
  const last = rows.length;
  const t = r.period.totals;
  const totVals = [t.income, ...cl.map((x) => t[x.key] || 0), t.real, t.paid, t.pending, t.reserved, t.savings, t.reimbDone, t.net, t.balance, t.income - t.paid - t.savingsDone + t.reimbDone, t.reimbPending, t.budget, t.budgetReal, t.budget - t.budgetReal];
  rows.push([{ v: 'TOTAL', bold: true }, ...totVals.map((v, i) => ({ f: `SUM(${colLetter(i + 1)}${first}:${colLetter(i + 1)}${last})`, v: toNumber(v), t: 'money', bold: true }))]);
  if (!r.single) {
    const a = r.period.avg;
    rows.push([{ v: `Promedio mensual (${r.period.monthsWithData} meses con datos)`, bold: true },
      MB(a.income), ...cl.map((x) => MB(a[x.key] || 0)), MB(a.real), MB(a.paid), MB(a.pending), MB(a.reserved), MB(a.savings), null, MB(a.net), MB(a.balance)]);
  }
  sheets.push({ name: 'Resumen', rows, header: 4, widths: [30, 14, ...cl.map(() => 16), 16, 14, 16, 18, 14, 16, 18, 24, 24, 16, 18, 22, 22] });

  // --- Ingresos ---
  const inc = [['Mes', 'Descripción', 'Fecha', 'Importe', 'Observaciones']];
  for (const m of r.months) for (const i of m.incomes) inc.push([m.key, i.name, i.date, M(i.amount), i.notes]);
  sheets.push({ name: 'Ingresos', rows: inc, header: 0, filter: true, widths: [10, 30, 12, 14, 40] });

  // --- Gastos (una fila por partida) ---
  const g = [['Mes', 'Categoría', 'Tipo de gasto', 'Partida', 'Tipo', 'Presupuesto', 'Gasto real', 'Pagado', 'Pendiente',
    'Restante (− = exceso)', 'Nº transacciones', 'Estado', 'Fecha', 'Observaciones']];
  for (const m of r.months) for (const cat of m.cats) for (const it of cat.items) {
    const c = it.calc;
    g.push([m.key, cat.label, it.tag ? tagInfo(it.tag).label : '', it.name, it.mode === 'tx' ? 'Con desglose' : 'Importe directo',
      c.hasBudget ? M(c.budget) : null, M(c.real), M(c.paid), M(c.pending),
      c.hasBudget ? M(c.remaining) : null, it.mode === 'tx' ? c.count : null, it.status, it.date, it.notes]);
  }
  sheets.push({ name: 'Gastos', rows: g, header: 0, filter: true, widths: [10, 18, 18, 24, 16, 14, 14, 14, 14, 18, 10, 14, 12, 30] });

  // --- Ahorros ---
  const sv = [['Mes', 'Partida', 'Tipo', 'Meta', 'Ahorro', 'Apartado', 'Por apartar', 'Estado', 'Fecha', 'Observaciones']];
  for (const m of r.months) for (const it of m.savings.items) {
    const c = it.calc;
    sv.push([m.key, it.name, it.mode === 'tx' ? 'Con desglose' : 'Importe directo', c.hasBudget ? M(c.budget) : null,
      M(c.real), M(c.paid), M(c.pending), it.status, it.date, it.notes]);
  }
  sheets.push({ name: 'Ahorros', rows: sv, header: 0, filter: true, widths: [10, 24, 16, 14, 14, 14, 14, 16, 12, 30] });

  // --- Reembolsos ---
  const rb = [['Mes', 'Concepto', 'Quién lo devuelve', 'Fecha del pago', 'Importe', 'Reembolsado', 'Fecha de cobro', 'Por cobrar', 'Observaciones']];
  for (const m of r.months) for (const it of m.reimb) {
    rb.push([m.key, it.name, it.who, it.date, M(it.amount), it.paid ? 'Sí' : 'No', it.paidDate, M(it.paid ? 0 : it.amount), it.notes]);
  }
  sheets.push({ name: 'Reembolsos', rows: rb, header: 0, filter: true, widths: [10, 26, 20, 12, 14, 12, 12, 14, 30] });

  // --- Horas (informativo; no cuenta en los totales) ---
  const hr = [['Mes', 'Empresa / cliente', 'Día', 'Descripción', 'Horas', 'Tarifa por hora', 'Importe', 'Cobrado']];
  for (const m of r.months) for (const j of (m.month && m.month.jobs) || []) {
    for (const x of [...j.entries].sort((p, q) => (p.date || '').localeCompare(q.date || ''))) {
      hr.push([m.key, j.name, x.date, x.desc, { v: Math.round((x.minutes / 60) * 100) / 100 }, j.rate ? M(j.rate) : null, j.rate ? M(Math.round((x.minutes * j.rate) / 60)) : null, x.paid ? 'Sí' : 'No']);
    }
  }
  if (hr.length > 1 && !state.templates.hoursOff) sheets.push({ name: 'Horas', rows: hr, header: 0, filter: true, widths: [10, 22, 12, 30, 10, 16, 14, 10] });

  // --- Transacciones ---
  const tx = [['Mes', 'Categoría', 'Tipo de gasto', 'Partida', 'Fecha', 'Descripción', 'Importe', 'Pagado']];
  for (const m of r.months) for (const cat of [...m.cats, m.savings]) for (const it of cat.items) for (const x of it.tx) {
    const tg = cat.key === 'savings' ? '' : (it.tag || '');
    tx.push([m.key, cat.label, tg ? tagInfo(tg).label : '', it.name, x.date, x.desc, M(x.amount), x.paid ? 'Sí' : 'No']);
  }
  sheets.push({ name: 'Transacciones', rows: tx, header: 0, filter: true, widths: [10, 18, 18, 20, 12, 30, 14, 9] });

  // --- Por tipo de gasto (iconos): total del período y cada mes ---
  const tags = r.period.byTag;
  if (tags.length) {
    const tot = r.period.totals.committed;
    const tg = [['Tipo de gasto', 'Total (con presupuesto)', 'Gastado de verdad', '% de los gastos', ...(r.single ? [] : r.months.map((m) => m.short))]];
    for (const e of tags) {
      tg.push([tagInfo(e.tag).label, M(e.committed), M(e.real), { v: tot ? Math.round((e.committed / tot) * 1000) / 10 : 0 },
        ...(r.single ? [] : r.months.map((m) => (m.byTag[e.tag] ? M(m.byTag[e.tag].committed) : null)))]);
    }
    tg.push(['Total gastos', MB(tot), MB(r.period.totals.real), { v: 100 }, ...(r.single ? [] : r.months.map((m) => M(m.calc.committed)))]);
    sheets.push({ name: 'Por tipo de gasto', rows: tg, header: 0, widths: [24, 20, 18, 14, ...r.months.map(() => 12)] });
  }

  // --- Presupuesto vs real ---
  const b = [['Categoría', 'Partida', 'Meses con presupuesto', 'Presupuesto acumulado', 'Gasto real', 'Diferencia (+ ahorro / − exceso)', 'Meses con exceso']];
  for (const e of r.period.budgets) b.push([e.catLabel, e.name, e.months, M(e.budget), M(e.real), M(e.diff), e.monthsOver]);
  sheets.push({ name: 'Presupuesto vs real', rows: b, header: 0, filter: true, widths: [18, 24, 12, 18, 14, 22, 12] });

  // --- Por partida (comparación) ---
  const p = [['Categoría', 'Partida', 'Gasto real del período', 'Promedio mensual', 'Meses con gasto']];
  for (const e of r.period.topItems) p.push([e.catLabel, e.name, M(e.real), M(e.avg), e.months]);
  sheets.push({ name: 'Por partida', rows: p, header: 0, filter: true, widths: [18, 24, 18, 16, 12] });

  return sheets;
}
