import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, newItem, ensureMonth, normalizeState, catList, newCatId } from '../js/model.js';
import { monthCalc, periodCalc } from '../js/calc.js';
import { workbookSheets } from '../js/reports.js';

test('categorías: renombrar y crear nuevas que se repiten y suman', () => {
  const s = newState();
  assert.deepEqual(catList(s).map((c) => c.key), ['fixed', 'baby', 'general']);
  s.templates.cats.find((c) => c.id === 'baby').label = 'Gastos del colegio';
  const key = newCatId();
  s.templates.cats.push({ id: key, label: 'Coche' });
  s.templates[key] = [{ id: 't1', name: 'Seguro', mode: 'direct', tag: 'coche' }];
  const m = ensureMonth(s, '2026-11');
  assert.equal(m[key].length, 1);
  m[key][0].amount = 30000;
  m.general.push(newItem({ name: 'Cena', amount: 5000 }));
  const c = monthCalc(m);
  assert.equal(c.cats[key].committed, 30000);
  assert.equal(c.committed, 35000);
  // se copia al mes siguiente con su importe
  const n = ensureMonth(s, '2026-12');
  assert.equal(n[key][0].amount, 30000);
  // sobrevive a normalizar (p. ej. al restaurar o sincronizar)
  const r = normalizeState(JSON.parse(JSON.stringify(s)));
  assert.equal(catList(r).find((x) => x.key === 'baby').label, 'Gastos del colegio');
  assert.equal(r.months['2026-11'][key][0].amount, 30000);
  const p = periodCalc(r, ['2026-11', '2026-12']);
  assert.equal(p.totals[key], 60000);
  assert.equal(p.cats.length, 4);
  const res = workbookSheets(r, ['2026-11', '2026-12']).find((x) => x.name === 'Resumen');
  assert.ok(JSON.stringify(res.rows).includes('Coche (con presupuesto)'));
  // datos sin categorías (versiones anteriores) obtienen las 3 de siempre; no se pueden perder las base
  const old = normalizeState({ v: 1, templates: { cats: [{ id: 'xx', label: 'x' }] }, months: {} });
  assert.deepEqual(catList(old).map((x) => x.key), ['fixed', 'baby', 'general']);
});
