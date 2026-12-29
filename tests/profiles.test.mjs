import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, newRoot, newProfile, normalizeRoot, viewOf, ensureMonth, newItem } from '../js/model.js';
import { merge3 } from '../js/sync.js';
import { monthCalc } from '../js/calc.js';

test('Datos antiguos (v1) pasan a un perfil «Casa» sin perder nada', () => {
  const s = newState();
  const m = ensureMonth(s, '2026-12');
  m.fixed[0].amount = 100000;
  s.sync = { code: 'a'.repeat(43) };
  const r = normalizeRoot(JSON.parse(JSON.stringify(s)));
  assert.equal(r.v, 2);
  assert.equal(r.profiles.length, 1);
  assert.equal(r.profiles[0].name, 'Casa');
  assert.equal(r.profiles[0].months['2026-12'].fixed[0].amount, 100000);
  assert.equal(r.sync.code, 'a'.repeat(43));
  assert.equal(r.settings.autoLockMin, 5);
});

test('Los perfiles están separados y la vista escribe en su perfil', () => {
  const r = newRoot();
  r.profiles.push(newProfile('Casa playa', '🏖️', 'playa'));
  const casa = viewOf(r, 'main');
  const playa = viewOf(r, 'playa');
  ensureMonth(casa, '2026-12').fixed[0].amount = 50000;
  const pm = ensureMonth(playa, '2026-12');
  assert.equal(pm.fixed.length, 0, 'el perfil nuevo empieza sin gastos base');
  pm.general.push(newItem({ name: 'Jardinero', amount: 8000 }));
  playa.templates.fixed.push({ id: 't1', name: 'Luz playa', mode: 'direct', amount: 0, budget: 0, tag: '' });
  assert.equal(monthCalc(casa.months['2026-12']).real, 50000);
  assert.equal(monthCalc(playa.months['2026-12']).real, 8000);
  assert.equal(r.profiles[1].templates.fixed[0].name, 'Luz playa');
  assert.equal(r.profiles[0].templates.fixed.some((t) => t.name === 'Luz playa'), false);
  // los ajustes son comunes
  playa.settings.theme = 'light';
  assert.equal(r.settings.theme, 'light');
  // normalizar ida y vuelta
  const n = normalizeRoot(JSON.parse(JSON.stringify(r)));
  const n2 = normalizeRoot(JSON.parse(JSON.stringify(n)));
  assert.deepEqual(JSON.parse(JSON.stringify(n2)), JSON.parse(JSON.stringify(n)));
  assert.equal(n.profiles[1].name, 'Casa playa');
  assert.equal(n.profiles[1].icon, '🏖️');
  assert.equal(n.profiles[1].months['2026-12'].general[0].name, 'Jardinero');
  assert.throws(() => normalizeRoot({ v: 2, profiles: [] }));
});

test('Sincronizar: un perfil creado en un móvil y cambios en otro se combinan', () => {
  const base = newRoot();
  ensureMonth(viewOf(base, 'main'), '2026-12');
  const A = JSON.parse(JSON.stringify(base));
  const B = JSON.parse(JSON.stringify(base));
  A.profiles.push(newProfile('Casa playa', '🏖️', 'playa'));
  B.profiles[0].months['2026-12'].fixed[0].amount = 777;
  const m = normalizeRoot(merge3(base, A, B));
  assert.equal(m.profiles.length, 2);
  assert.equal(m.profiles[0].months['2026-12'].fixed[0].amount, 777);
});
