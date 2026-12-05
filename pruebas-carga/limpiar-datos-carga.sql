-- Borra SOLO los registros que crearon las pruebas de carga (usuario carga@labdental.test).
-- Tus datos reales y los datos de demostración [DEMO] no se tocan.
-- Ejecutar en Supabase: SQL Editor > New query > pegar todo > Run.
-- Si usaste otro correo en CARGA_EMAIL, cámbialo en la línea de abajo.

BEGIN;

CREATE TEMP TABLE _carga ON COMMIT DROP AS
  SELECT id FROM usuarios WHERE email = 'carga@labdental.test';

-- 1. Órdenes creadas por Locust (su historial de estados se borra en cascada).
--    Solo las que siguen en "recibido" y no descontaron insumos: nunca tocaron el inventario.
DELETE FROM ordenes_trabajo o
USING _carga u
WHERE o.creado_por = u.id
  AND o.descripcion LIKE '[CARGA]%'
  AND o.estado = 'recibido'
  AND NOT o.insumos_descontados
  AND NOT EXISTS (SELECT 1 FROM solicitudes_trabajo s WHERE s.orden_id = o.id)
  AND NOT EXISTS (SELECT 1 FROM movimientos_inventario m WHERE m.orden_id = o.id);

-- 2. Citas creadas por Locust (ninguna orden las referencia).
DELETE FROM citas c
USING _carga u
WHERE c.creado_por = u.id
  AND c.notas LIKE '[CARGA]%'
  AND NOT EXISTS (SELECT 1 FROM ordenes_trabajo o WHERE o.cita_id = c.id);

COMMIT;

-- Comprobación: ambas cuentas deben quedar en 0
SELECT
  (SELECT COUNT(*) FROM ordenes_trabajo WHERE descripcion LIKE '[CARGA]%') AS ordenes_carga,
  (SELECT COUNT(*) FROM citas WHERE notas LIKE '[CARGA]%') AS citas_carga;
