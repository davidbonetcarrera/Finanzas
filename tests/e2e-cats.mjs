// Categorías de gastos: renombrar una base y crear una nueva desde Ajustes.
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
}).listen(8769);

const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const dlg = () => page.locator('dialog[open]');
const strip = async (label) => (await page.locator('.strip-cell', { hasText: label }).locator('b').textContent()).trim();
const PASS = 'mi clave de prueba 2026';
await page.goto('http://localhost:8769/');
await page.getByLabel('Nueva contraseña').fill(PASS);
await page.getByLabel('Repite la contraseña').fill(PASS);
await page.getByRole('button', { name: 'Crear y empezar' }).click();
await page.locator('.tabbar').waitFor();

await page.getByRole('button', { name: 'Ajustes', exact: true }).click();
const card = page.locator('section.card', { hasText: 'Categorías de gastos' });
await card.getByRole('button', { name: /Gastos del bebé/ }).click();
await dlg().getByLabel('Nombre').fill('Gastos del colegio');
await dlg().getByRole('button', { name: 'Guardar' }).click();
await card.getByRole('button', { name: '+ Nueva categoría' }).click();
await dlg().getByLabel('Nombre').fill('Coche');
await dlg().getByRole('button', { name: 'Crear' }).click();
await card.getByRole('button', { name: /Coche/ }).waitFor();
// la nueva aparece en Partidas que se repiten
await page.locator('section.card', { hasText: 'Partidas que se repiten' }).getByText('Coche').first().waitFor();
await page.screenshot({ path: OUT + 'cats-ajustes.png', fullPage: true });

await page.getByRole('button', { name: 'Gastos', exact: true }).click();
assert.ok(await page.locator('.cat-title', { hasText: 'Gastos del colegio' }).count(), 'renombrada');
assert.equal(await page.locator('.cat-title', { hasText: 'Gastos del bebé' }).count(), 0);
await page.getByRole('button', { name: '+ Añadir en Coche' }).click();
await dlg().getByLabel('Nombre').fill('Gasolina');
await dlg().getByLabel('Importe del mes').fill('1500');
await dlg().getByRole('button', { name: 'Añadir' }).click();
await page.waitForTimeout(300);
assert.equal(await strip('Gastos'), '$1,500.00');
await page.screenshot({ path: OUT + 'cats-gastos.png', fullPage: true });

// no se puede eliminar con gastos dentro
await page.getByRole('button', { name: 'Ajustes', exact: true }).click();
await card.getByRole('button', { name: /Coche/ }).click();
await dlg().getByRole('button', { name: 'Eliminar categoría' }).click();
await dlg().getByText('No se puede eliminar todavía').waitFor();
await dlg().getByRole('button', { name: 'Entendido' }).click();

// totales y recarga
await page.waitForTimeout(800);
await page.reload();
await page.getByLabel('Contraseña').fill(PASS);
await page.getByRole('button', { name: /Entrar|Desbloquear/ }).first().click();
await page.locator('.tabbar').waitFor();
await page.getByRole('button', { name: 'Totales', exact: true }).click();
await page.getByText('Coche').first().waitFor();
await page.getByRole('button', { name: 'Gastos', exact: true }).click();
assert.ok(await page.locator('.cat-title', { hasText: 'Coche' }).count(), 'persiste tras recargar');
assert.deepEqual(errors, []);
console.log('e2e categorías OK');
await browser.close(); server.close();
