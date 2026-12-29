// Perfiles: crear «Casa playa», datos separados, elegir perfil al entrar.
import { chromium, devices } from 'playwright';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = fileURLToPath(new URL('./out/', import.meta.url));
await mkdir(OUT, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = normalize(join(ROOT, p));
    if (!file.startsWith(ROOT)) throw new Error('fuera');
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' });
    res.end(await readFile(file));
  } catch { res.writeHead(404); res.end('no'); }
}).listen(8768);

const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const dlg = () => page.locator('dialog[open]');
const strip = async (label) => (await page.locator('.strip-cell', { hasText: label }).locator('b').textContent()).trim();
const PASS = 'mi clave de prueba 2026';

await page.goto('http://localhost:8768/');
await page.getByLabel('Nueva contraseña').fill(PASS);
await page.getByLabel('Repite la contraseña').fill(PASS);
await page.getByRole('button', { name: 'Crear y empezar' }).click();
await page.locator('.tabbar').waitFor();
assert.equal(await page.locator('.profile-btn').count(), 0, 'con un solo perfil no hay selector');

// gasto en la casa
const renta = page.getByLabel('Importe de Renta');
await renta.fill('12345.67'); await renta.press('Enter');
await page.waitForTimeout(200);
assert.equal(await strip('Gastos'), '$12,345.67');

// crear perfil playa
await page.getByRole('button', { name: 'Ajustes', exact: true }).click();
await page.locator('section.card', { hasText: 'Perfiles' }).getByRole('button', { name: '+ Nuevo perfil' }).click();
await dlg().getByRole('button', { name: '🏖️' }).click();
await dlg().getByLabel('Nombre').fill('Casa playa');
await dlg().getByRole('button', { name: 'Crear' }).click();
await page.locator('.profile-btn').waitFor();
assert.equal((await page.locator('.profile-btn').textContent()).trim(), '🏖️');
await page.getByRole('button', { name: 'Gastos', exact: true }).click();
assert.equal(await strip('Gastos'), '$0.00', 'la playa empieza vacía');
assert.equal(await page.locator('.cat-fixed .item').count(), 0);
await page.getByRole('button', { name: '+ Añadir gasto fijo' }).click();
await dlg().getByLabel('Nombre').fill('Jardinero');
await dlg().getByLabel('Importe del mes').fill('250');
await dlg().getByRole('button', { name: 'Añadir' }).click();
await page.waitForTimeout(200);
assert.equal(await strip('Gastos'), '$250.00');

// al volver a entrar se elige el perfil
await page.waitForTimeout(800);
await page.reload();
await page.getByLabel('Contraseña').fill(PASS);
await page.getByRole('button', { name: 'Desbloquear', exact: true }).click();

await page.getByText('¿Qué finanzas quieres ver?').waitFor();
await page.screenshot({ path: OUT + 'perfiles-elegir.png' });
await page.locator('.profile-card', { hasText: 'Casa' }).first().click();
await page.locator('.tabbar').waitFor();
assert.equal(await strip('Gastos'), '$12,345.67', 'la casa conserva sus datos');
// cambiar desde el botón de arriba
await page.locator('.profile-btn').click();
await page.locator('.profile-card', { hasText: 'Casa playa' }).click();
assert.equal(await strip('Gastos'), '$250.00');
await page.screenshot({ path: OUT + 'perfiles-playa.png' });

// renombrar y eliminar
await page.getByRole('button', { name: 'Ajustes', exact: true }).click();
await page.locator('section.card', { hasText: 'Perfiles' }).getByRole('button', { name: /Casa playa/ }).click();
await dlg().getByRole('button', { name: 'Eliminar perfil' }).click();
await page.locator('dialog[open]').getByRole('button', { name: 'Eliminar perfil' }).click();
await page.getByText('Perfil eliminado').waitFor();
assert.equal(await page.locator('.profile-btn').count(), 0);
await page.getByRole('button', { name: 'Gastos', exact: true }).click();
assert.equal(await strip('Gastos'), '$12,345.67');

// sección de horas: quitar y volver a añadir (por perfil)
await page.getByRole('button', { name: 'Ingresos', exact: true }).click();
assert.equal(await page.getByRole('button', { name: '+ Añadir empresa' }).count(), 1);
await page.getByRole('button', { name: 'Quitar sección Horas' }).click();
await dlg().getByRole('button', { name: 'Quitar sección' }).click();
await page.getByRole('button', { name: '+ Añadir sección Horas' }).waitFor();
assert.equal(await page.getByRole('button', { name: '+ Añadir empresa' }).count(), 0, 'horas quitadas');
await page.locator('.month-nav').getByRole('button', { name: 'Mes siguiente' }).click();
assert.equal(await page.getByRole('button', { name: '+ Añadir empresa' }).count(), 0, 'también en otros meses');
await page.getByRole('button', { name: '+ Añadir sección Horas' }).click();
assert.equal(await page.getByRole('button', { name: '+ Añadir empresa' }).count(), 1);

assert.deepEqual(errors, []);
console.log('OK perfiles e2e');
await browser.close(); server.close();
