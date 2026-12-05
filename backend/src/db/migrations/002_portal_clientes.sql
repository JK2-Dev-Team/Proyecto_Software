-- Portal de clientes: cuentas para odontólogos y pacientes, y solicitudes de trabajo.
-- Idempotente: se puede ejecutar varias veces sin dañar nada. Ejecutar en el SQL Editor de Supabase.

-- 1. Nuevo rol "cliente": cada cuenta de cliente queda enlazada a UN registro de clientes.
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS cliente_id INTEGER REFERENCES clientes(id);

DO $$
DECLARE r RECORD;
BEGIN
  -- Quita la regla vieja que solo permitía admin y recepcionista (sea cual sea su nombre)
  FOR r IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'usuarios'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%rol%'
      AND conname NOT IN ('usuarios_rol_valido', 'usuarios_cliente_enlazado')
  LOOP
    EXECUTE format('ALTER TABLE usuarios DROP CONSTRAINT %I', r.conname);
  END LOOP;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'usuarios_rol_valido') THEN
    ALTER TABLE usuarios ADD CONSTRAINT usuarios_rol_valido
      CHECK (rol IN ('admin', 'recepcionista', 'cliente'));
  END IF;

  -- Un cliente siempre tiene su registro enlazado; el personal nunca.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'usuarios_cliente_enlazado') THEN
    ALTER TABLE usuarios ADD CONSTRAINT usuarios_cliente_enlazado
      CHECK ((rol = 'cliente') = (cliente_id IS NOT NULL));
  END IF;
END $$;

-- Un registro de cliente tiene como máximo una cuenta
CREATE UNIQUE INDEX IF NOT EXISTS ux_usuarios_cliente ON usuarios (cliente_id) WHERE cliente_id IS NOT NULL;

-- 2. Solicitudes de trabajo que el cliente hace desde el portal.
-- El laboratorio la acepta (se crea la orden en "recibido") o la rechaza con un motivo.
CREATE TABLE IF NOT EXISTS solicitudes_trabajo (
  id                    SERIAL PRIMARY KEY,
  cliente_id            INTEGER NOT NULL REFERENCES clientes(id),
  tipo_procedimiento_id INTEGER NOT NULL REFERENCES tipos_procedimiento(id),
  unidades              INTEGER NOT NULL DEFAULT 1 CHECK (unidades BETWEEN 1 AND 50),
  descripcion           TEXT,
  estado                VARCHAR(20) NOT NULL DEFAULT 'pendiente'
                        CHECK (estado IN ('pendiente', 'aceptada', 'rechazada')),
  motivo_rechazo        VARCHAR(255),
  orden_id              INTEGER REFERENCES ordenes_trabajo(id),
  creada_en             TIMESTAMPTZ NOT NULL DEFAULT now(),
  respondida_en         TIMESTAMPTZ,
  respondida_por        INTEGER REFERENCES usuarios(id)
);
CREATE INDEX IF NOT EXISTS idx_solicitudes_estado ON solicitudes_trabajo (estado, creada_en);
CREATE INDEX IF NOT EXISTS idx_solicitudes_cliente ON solicitudes_trabajo (cliente_id);
