import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, newItem, newTx, ensureMonth, buildMonth, normalizeState } from '../js/model.js';
import { monthCalc, periodCalc, tagCalc, tagList } from '../js/calc.js';
import { guessTag, tagKey } from '../js/tags.js';

test('Por tipo de gasto suma lo mismo que «Gastos» (presupuesto incluido)', () => {
  const s = newState();
  const m = ensureMonth(s, '2026-12');
  const sup = m.fixed.find((i) => i.name === 'Super');
  sup.budget = 60000; sup.tag = 'super';
  sup.tx.push(newTx({ amount: 20000 }), newTx({ amount: 5000, tag: 'comida' }));
  const renta = m.fixed.find((i) => i.name === 'Renta'); renta.amount = 100000; renta.tag = 'hogar';
  m.general.push(newItem({ name: 'Golf', amount: 8000, tag: 'golf' }), newItem({ name: 'Varios', amount: 1000 }));
  const by = tagCalc(m);
  assert.deepEqual(by.super, { committed: 55000, real: 20000 }); // 200 gastado + 350 por gastar
  assert.deepEqual(by.comida, { committed: 5000, real: 5000 });
  assert.equal(by[''].committed, 1000);
  const sum = Object.values(by).reduce((a, e) => a + e.committed, 0);
  assert.equal(sum, monthCalc(m).committed);
  // Finalizar: el sobrante deja de contar
  sup.done = true;
  assert.equal(tagCalc(m).super.committed, 20000);
  // lista ordenada, «sin tipo» al final
  const l = tagList(tagCalc(m));
  assert.equal(l[0].tag, 'hogar');
  assert.equal(l[l.length - 1].tag, '');
  // período
  const p = periodCalc(s, ['2026-12']);
  assert.equal(p.byTag.reduce((a, e) => a + e.committed, 0), p.totals.committed);
});

test('El tipo se conserva al normalizar y pasa a los meses nuevos', () => {
  const s = newState();
  s.templates.fixed[0].tag = 'hogar';
  const m = ensureMonth(s, '2026-11');
  m.fixed[4].tag = 'super';
  m.fixed[4].tx.push(newTx({ amount: 100, tag: 'golf' }));
  m.fixed[1].tag = 'inválido';
  const n = normalizeState(JSON.parse(JSON.stringify(s)));
  assert.equal(n.months['2026-11'].fixed[4].tag, 'super');
  assert.equal(n.months['2026-11'].fixed[4].tx[0].tag, 'golf');
  assert.equal(n.months['2026-11'].fixed[1].tag, '');
  assert.equal(n.templates.fixed[0].tag, 'hogar');
  const next = buildMonth(n, '2026-12');
  assert.equal(next.fixed[0].tag, 'hogar');
  assert.equal(next.fixed[4].tag, 'super'); // del mes anterior
});

test('Sugerencias por nombre', () => {
  assert.equal(guessTag('Super'), 'super');
  assert.equal(guessTag('Gasolina'), 'gasolina');
  assert.equal(guessTag('Ginecologo'), 'salud');
  assert.equal(guessTag('Seguro coche'), 'seguros');
  assert.equal(guessTag('Letra BMW'), 'deudas');
  assert.equal(guessTag('Clases de golf'), 'golf');
  assert.equal(guessTag('xyz'), '');
  assert.equal(tagKey('__proto__'), '');
});

test('Copiar iconos de un mes a los demás y a las plantillas', async () => {
  const { copyTags } = await import('../js/model.js');
  const s = newState();
  const oct = ensureMonth(s, '2026-10');
  const nov = ensureMonth(s, '2026-11');
  nov.fixed.push(newItem({ name: 'Gimnasio' }));
  oct.fixed.push(newItem({ name: 'gimnasio ' }));
  const dic = ensureMonth(s, '2026-12');
  dic.fixed.find((i) => i.name === 'Renta').tag = 'hogar';
  dic.fixed.find((i) => i.name === 'Super').tag = 'super';
  dic.fixed.push(newItem({ name: 'Gimnasio', tag: 'deporte' }));
  oct.fixed.find((i) => i.name === 'Super').tag = 'comida';
  const n = copyTags(s, '2026-12', 'fixed');
  assert.equal(n, 6); // Renta, Super y Gimnasio en octubre y noviembre
  assert.equal(oct.fixed.find((i) => i.name === 'Super').tag, 'super');
  assert.equal(nov.fixed.find((i) => i.name === 'Renta').tag, 'hogar');
  assert.equal(oct.fixed.find((i) => i.name.trim() === 'gimnasio').tag, 'deporte');
  assert.equal(nov.fixed.find((i) => i.name === 'Luz').tag, '');
  assert.equal(s.templates.fixed.find((t) => t.name === 'Renta').tag, 'hogar');
  assert.equal(buildMonth(s, '2027-01').fixed.find((i) => i.name === 'Super').tag, 'super');
});
