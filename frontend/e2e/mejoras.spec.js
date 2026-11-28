// FUNCIONALES de las pantallas de configuración: recetas de insumos y edición de datos.
import { test, expect } from '@playwright/test';
import { ADMIN, RECEPCION, iniciarSesion } from './apoyo.js';

test('RF-06 Recetas: el administrador define la receta de un procedimiento desde la pantalla', async ({ page }) => {
  await iniciarSesion(page, ADMIN);
  await page.getByRole('link', { name: 'Procedimientos' }).click();

  const fila = page.getByRole('row', { name: /Prótesis total/ });
  await expect(fila).toContainText('Sin receta');

  await fila.getByRole('button', { name: 'Editar receta' }).click();
  await page.getByLabel('Insumo 1', { exact: true }).selectOption({ label: 'Yeso (g)' });
  await page.getByLabel('Cantidad del insumo 1').fill('30');
  await page.getByLabel('Cómo se gasta el insumo 1').selectOption('fijo');
  await page.getByRole('button', { name: 'Guardar receta' }).click();

  await expect(fila).toContainText('Yeso: 30 g por orden');
});

test('RF-07 Recetas: no deja guardar una cantidad en cero', async ({ page }) => {
  await iniciarSesion(page, ADMIN);
  await page.getByRole('link', { name: 'Procedimientos' }).click();
  await page.getByRole('row', { name: /Puente/ }).getByRole('button', { name: 'Editar receta' }).click();
  await page.getByLabel('Insumo 1', { exact: true }).selectOption({ label: 'Cerámica (g)' });
  await page.getByLabel('Cantidad del insumo 1').fill('0');
  await page.getByRole('button', { name: 'Guardar receta' }).click();

  // El formulario lo impide (mínimo 0.001): el diálogo sigue abierto
  await expect(page.getByRole('heading', { name: 'Receta de Puente' })).toBeVisible();
  expect(await page.getByLabel('Cantidad del insumo 1').evaluate((el) => el.validity.valid)).toBe(false);
});

test('RF-08 Clientes: se corrige el teléfono de un cliente desde la pantalla', async ({ page }) => {
  await iniciarSesion(page, ADMIN);
  await page.getByRole('link', { name: 'Clientes' }).click();
  await page.getByRole('button', { name: 'Nuevo cliente' }).click();
  await page.getByLabel('Nombre').fill('Dr. Edición');
  await page.getByRole('button', { name: 'Guardar cliente' }).click();

  const fila = page.getByRole('row', { name: /Dr\. Edición/ });
  await fila.getByRole('button', { name: 'Editar' }).click();
  await page.getByLabel('Teléfono').fill('3001234567');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();

  await expect(fila).toContainText('3001234567');
});

test('RF-09 Inventario: subir el mínimo de un insumo por encima de su stock lo marca como stock bajo', async ({ page }) => {
  await iniciarSesion(page, ADMIN);
  await page.getByRole('link', { name: /Inventario/ }).click();

  const fila = page.getByRole('row', { name: /Cerámica/ });
  await expect(fila).toContainText('Suficiente');
  await fila.getByRole('button', { name: 'Editar' }).click();
  await page.getByLabel('Stock mínimo').fill('500');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();

  await expect(fila).toContainText('Stock bajo');
});

test('RF-10 Roles: la recepcionista no ve la pantalla de procedimientos', async ({ page }) => {
  await iniciarSesion(page, RECEPCION);
  await expect(page.getByRole('link', { name: 'Procedimientos' })).toHaveCount(0);
  await page.goto('/procedimientos');
  await expect(page.getByText('Solo el administrador puede configurar')).toBeVisible();
});
