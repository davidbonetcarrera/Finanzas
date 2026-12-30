// Cálculos financieros (puros, sin DOM). Todos los importes en centavos.
//
// Reglas:
//  - Partida "directa": gasto real = importe; pagado = importe si está marcada.
//  - Los presupuestos se RESERVAN: el saldo libre resta el presupuesto completo
//    (o el gasto real si lo supera) desde el inicio del mes. Al "finalizar" una
//    partida deja de reservar: sólo cuenta lo gastado y el sobrante vuelve al saldo.
//    (Los meses cerrados con la versión antigua, "budgetsClosed", tampoco reservan.)
//  - Partida "con desglose": gasto real = suma de transacciones; pagado = suma
//    de transacciones pagadas. El presupuesto NUNCA cuenta como gasto real.
//  - Pendiente = gasto real − pagado.
//  - Restante = presupuesto − gasto real (negativo = exceso).

import { monthCatKeys, catList } from './model.js';

const sumOf = (cats, f) => Object.values(cats).reduce((a, c) => a + c[f], 0);

export function itemCalc(item) {
  if (item.mode === 'tx') {
    let real = 0, paid = 0;
    for (const t of item.tx) { real += t.amount; if (t.paid) paid += t.amount; }
    const budget = item.budget || 0;
    const hasBudget = budget > 0;
    return {
      mode: 'tx', real, paid, pending: real - paid, budget, hasBudget,
      remaining: hasBudget ? budget - real : null,
      over: hasBudget && real > budget ? real - budget : 0,
      count: item.tx.length,
      done: !!item.done,
      reserved: !item.done && hasBudget && budget > real ? budget - real : 0,
      committed: !item.done && hasBudget && budget > real ? budget : real, // gasto que cuenta: presupuesto completo hasta finalizar
      allPaid: item.tx.length > 0 && paid === real && item.tx.every((t) => t.paid),
    };
  }
  const real = item.amount || 0;
  const paid = item.paid ? real : 0;
  return {
    mode: 'direct', real, paid, pending: real - paid, budget: 0, hasBudget: false,
    remaining: null, over: 0, count: 0, done: false, reserved: 0, committed: real, allPaid: !!item.paid,
  };
}

export function categoryCalc(items) {
  const r = { real: 0, paid: 0, pending: 0, budget: 0, budgetReal: 0, remaining: 0, unspent: 0, reserved: 0, over: 0, count: items.length };
  for (const it of items) {
    const c = itemCalc(it);
    r.real += c.real; r.paid += c.paid; r.pending += c.pending;
    if (c.hasBudget) {
      r.budget += c.budget; r.budgetReal += c.real; r.remaining += c.remaining;
      if (c.remaining > 0) r.unspent += c.remaining;
      r.reserved += c.reserved;
      r.over += c.over;
    }
  }
  return r;
}

export function monthCalc(month) {
  const income = month ? month.incomes.reduce((a, i) => a + (i.amount || 0), 0) : 0;
  const cats = {};
  for (const key of monthCatKeys(month)) cats[key] = categoryCalc(month && month[key] ? month[key] : []);
  const real = sumOf(cats, 'real');
  const paid = sumOf(cats, 'paid');
  const pending = real - paid;
  const budget = sumOf(cats, 'budget');
  const budgetReal = sumOf(cats, 'budgetReal');
  const unspent = sumOf(cats, 'unspent');
  const over = sumOf(cats, 'over');
  // Ahorros: no son gasto; se restan aparte. "Apartado" = ya transferido/guardado.
  const sv = categoryCalc(month && month.savings ? month.savings : []);
  const savings = sv.real, savingsDone = sv.paid, savingsPending = sv.pending;
  // Reembolsos: "paid" = ya nos lo devolvieron.
  const rb = categoryCalc(month && month.reimb ? month.reimb : []);
  const reimb = rb.real, reimbDone = rb.paid, reimbPending = rb.pending;
  const closed = !!(month && month.budgetsClosed);
  // presupuesto aún sin gastar de partidas no finalizadas, ya restado del saldo
  const reserved = closed ? 0 : sumOf(cats, 'reserved');
  for (const key of Object.keys(cats)) cats[key].committed = cats[key].real + (closed ? 0 : cats[key].reserved);
  const committed = real + reserved;          // gastos reales + presupuesto reservado
  return {
    income, cats, real, paid, pending,
    savings, savingsDone, savingsPending, savingsCat: sv,
    reserved, committed, budgetsClosed: closed,
    reimb, reimbDone, reimbPending,
    net: committed - reimbDone,                   // gastos menos lo ya reembolsado (lo que de verdad te costó)
    spendBalance: income - real,                  // ingresos − gastos reales (informativo)
    // Lo reembolsable ya está incluido en los gastos; al cobrarlo vuelve al saldo.
    balance: income - committed - savings + reimbDone, // saldo libre: ingresos − gastos − reservado − ahorro + reembolsos cobrados
    cashNow: income - paid - savingsDone + reimbDone,  // dinero que queda tras lo pagado y apartado, más lo ya reembolsado
    budget, budgetReal, budgetRemaining: budget - budgetReal, unspent, over,
    hasData: income !== 0 || real !== 0 || savings !== 0,
  };
}

/**
 * Gasto por tipo (icono) de un mes. Suma lo mismo que «Gastos»: importes
 * directos, transacciones (con el tipo de su partida) y el presupuesto
 * aún por gastar de partidas no finalizadas (con el tipo de la partida).
 * Devuelve { [tag]: { committed, real } } ('' = sin tipo).
 */
export function tagCalc(month, into = {}) {
  if (!month) return into;
  const closed = !!month.budgetsClosed;
  const add = (tag, committed, real) => {
    const e = into[tag] || (into[tag] = { committed: 0, real: 0 });
    e.committed += committed; e.real += real;
  };
  for (const key of monthCatKeys(month)) {
    for (const it of month[key] || []) {
      const tag = it.tag || '';
      if (it.mode !== 'tx') { if (it.amount) add(tag, it.amount, it.amount); continue; }
      for (const t of it.tx) if (t.amount) add(tag, t.amount, t.amount); // las compras van con el icono de su partida
      const c = itemCalc(it);
      if (!closed && c.reserved) add(tag, c.reserved, 0);
    }
  }
  return into;
}

/** Lista ordenada de mayor a menor para mostrar. */
export function tagList(byTag) {
  return Object.entries(byTag).filter(([, e]) => e.committed !== 0)
    .map(([tag, e]) => ({ tag, ...e })).sort((a, b) => (a.tag === '') - (b.tag === '') || b.committed - a.committed);
}

const norm = (s) => s.trim().toLowerCase();

/** Resumen de varios meses (año completo o selección). Sólo usa meses guardados. */
export function periodCalc(state, keys) {
  const sorted = [...keys].sort();
  const months = sorted.map((key) => ({ key, ...monthCalc(state.months[key] || null) }));
  const withData = months.filter((m) => m.hasData);
  const n = withData.length;
  const tot = { income: 0, real: 0, paid: 0, pending: 0, balance: 0, savings: 0, savingsDone: 0, spendBalance: 0, reserved: 0, committed: 0, reimb: 0, reimbDone: 0, reimbPending: 0, net: 0, budget: 0, budgetReal: 0, unspent: 0, over: 0, fixed: 0, baby: 0, general: 0 };
  for (const m of months) {
    tot.income += m.income; tot.real += m.real; tot.paid += m.paid; tot.pending += m.pending;
    tot.balance += m.balance; tot.savings += m.savings; tot.savingsDone += m.savingsDone; tot.spendBalance += m.spendBalance; tot.reserved += m.reserved; tot.committed += m.committed; tot.reimb += m.reimb; tot.reimbDone += m.reimbDone; tot.reimbPending += m.reimbPending; tot.net += m.net;
    tot.budget += m.budget; tot.budgetReal += m.budgetReal;
    tot.unspent += m.unspent; tot.over += m.over;
    for (const key of Object.keys(m.cats)) tot[key] = (tot[key] || 0) + m.cats[key].committed; // con presupuesto por gastar
  }
  const avg = {};
  const cl = catList(state);
  for (const { key } of cl) if (tot[key] === undefined) tot[key] = 0;
  for (const k of ['income', 'real', 'paid', 'pending', 'balance', 'savings', 'reserved', 'committed', 'net', ...cl.map((c) => c.key)]) {
    avg[k] = n ? Math.round(tot[k] / n) : 0;
  }

  // Presupuesto frente a gasto real por partida (sólo meses con presupuesto asignado)
  const byItem = new Map();
  for (const key of sorted) {
    const month = state.months[key];
    if (!month) continue;
    for (const { key: cat, label } of cl) {
      for (const it of month[cat] || []) {
        const c = itemCalc(it);
        if (!c.hasBudget) continue;
        const k = cat + '|' + norm(it.name);
        if (!byItem.has(k)) byItem.set(k, { cat, catLabel: label, name: it.name.trim(), budget: 0, real: 0, months: 0, monthsOver: 0 });
        const e = byItem.get(k);
        e.budget += c.budget; e.real += c.real; e.months += 1; if (c.over > 0) e.monthsOver += 1;
      }
    }
  }
  const budgets = [...byItem.values()].map((e) => ({ ...e, diff: e.budget - e.real }))
    .sort((a, b) => a.diff - b.diff);

  // Gasto real por partida en el período (para ver dónde se gasta más)
  const spend = new Map();
  for (const key of sorted) {
    const month = state.months[key];
    if (!month) continue;
    for (const { key: cat, label } of cl) {
      for (const it of month[cat] || []) {
        const c = itemCalc(it);
        if (!c.real) continue;
        const k = cat + '|' + norm(it.name);
        if (!spend.has(k)) spend.set(k, { cat, catLabel: label, name: it.name.trim(), real: 0, months: 0 });
        const e = spend.get(k); e.real += c.real; e.months += 1;
      }
    }
  }
  const topItems = [...spend.values()].map((e) => ({ ...e, avg: n ? Math.round(e.real / n) : 0 }))
    .sort((a, b) => b.real - a.real);

  const byTag = {};
  for (const key of sorted) tagCalc(state.months[key] || null, byTag);

  return { months, monthsWithData: n, totals: tot, avg, budgets, topItems, byTag: tagList(byTag), cats: cl };
}

/** Fin de mes: el presupuesto sin gastar pasa a Ahorros y deja de reservarse. */
export function closeBudgets(month, makeItem) {
  const c = monthCalc(month);
  if (month.budgetsClosed || c.unspent <= 0) return 0;
  month.savings.push(Object.assign(makeItem({ name: 'Sobrante de presupuestos', amount: c.unspent }), { src: 'leftover' }));
  month.budgetsClosed = true;
  return c.unspent;
}

/** Deshace closeBudgets: quita el sobrante de Ahorros y vuelve a reservar el presupuesto. */
export function reopenBudgets(month) {
  month.savings = month.savings.filter((i) => i.src !== 'leftover');
  month.budgetsClosed = false;
}

/** Reembolsos pendientes de cobro en todos los meses anteriores a `key`. */
export function pendingReimbBefore(state, key) {
  const out = [];
  for (const k of Object.keys(state.months).filter((x) => x < key).sort()) {
    for (const it of state.months[k].reimb || []) if (!it.paid && it.amount > 0) out.push({ key: k, item: it });
  }
  return out;
}
