// E2E del portal de clientes: la clienta pide una cita y un trabajo; el laboratorio acepta el trabajo
// y la clienta lo ve avanzar en su portal.
import { test, expect } from '@playwright/test';
import { ADMIN, CLIENTE, iniciarSesion } from './apoyo.js';

function mananaALas10() {
  const d = new Date(Date.now() + 86400000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T10:00`;
}

test('E2E portal: solicitud de trabajo del cliente → aceptada por el laboratorio → aparece en "Mis trabajos"', async ({ page }) => {
  // 1. La clienta entra y llega a su portal, no a las pantallas del laboratorio
  await iniciarSesion(page, CLIENTE, 'Mis citas');
  await expect(page.getByRole('link', { name: /Inventario/ })).toHaveCount(0);

  // 2. Solicita una cita: queda pendiente
  await page.getByRole('button', { name: 'Solicitar cita' }).click();
  await page.getByLabel('Fecha y hora').fill(mananaALas10());
  await page.getByLabel('Motivo').fill('Entrega de impresión');
  await page.getByRole('dialog').getByRole('button', { name: 'Solicitar cita' }).click();
  await expect(page.getByRole('row', { name: /Entrega de impresión/ })).toContainText('Pendiente');

  // 3. Solicita un trabajo
  await page.getByRole('link', { name: 'Mis trabajos' }).click();
  await page.getByRole('button', { name: 'Solicitar trabajo' }).click();
  await page.getByLabel('Tipo de trabajo').selectOption({ label: 'Corona' });
  await page.getByLabel('Unidades').fill('2');
  await page.getByLabel('Indicaciones').fill('Color A2');
  await page.getByRole('button', { name: 'Enviar solicitud' }).click();
  await expect(page.getByRole('row', { name: /Corona × 2/ })).toContainText('En revisión');

  // 4. El laboratorio la acepta
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await iniciarSesion(page, ADMIN);
  await page.getByRole('link', { name: /Solicitudes/ }).click();
  const fila = page.getByRole('row', { name: /Dra\. Portal/ });
  await expect(fila).toContainText('Corona × 2');
  await fila.getByRole('button', { name: 'Aceptar' }).click();
  await expect(page.getByText(/se creó la orden #\d+/)).toBeVisible();

  // 5. La clienta ve su trabajo en la etapa "Recibido"
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await iniciarSesion(page, CLIENTE, 'Mis citas');
  await page.getByRole('link', { name: 'Mis trabajos' }).click();
  const trabajo = page.locator('li.trabajo', { hasText: 'Corona × 2' });
  await expect(trabajo).toBeVisible();
  await expect(trabajo.locator('li.actual')).toHaveText('Recibido');
});

test('RF-11 Portal: un cliente que escribe la dirección de una pantalla del laboratorio vuelve a su portal', async ({ page }) => {
  await iniciarSesion(page, CLIENTE, 'Mis citas');
  await page.goto('/inventario');
  await expect(page).toHaveURL(/\/portal\/citas/);
});

test('RF-12 Mi cuenta: la contraseña nueva debe coincidir con su repetición', async ({ page }) => {
  await iniciarSesion(page, CLIENTE, 'Mis citas');
  await page.getByRole('link', { name: 'Mi cuenta' }).click();
  await page.getByLabel('Contraseña actual').fill('Clave12345');
  await page.getByLabel(/^Contraseña nueva/).fill('NuevaClave99');
  await page.getByLabel('Repite la contraseña nueva').fill('OtraClave99');
  await page.getByRole('button', { name: 'Cambiar contraseña' }).click();
  await expect(page.getByRole('alert')).toContainText('no coinciden');
});
