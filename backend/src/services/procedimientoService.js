const { AppError } = require('../utils/errors');
const { parseId, textoRequerido, textoOpcional } = require('../utils/validators');
const { estrategias } = require('../patterns/consumoStrategies');

const MODOS = Object.keys(estrategias); // por_unidad, fijo

// Tipos de procedimiento y su "receta": qué insumos consume cada uno y cuánto.
// La receta es la base del descuento automático de insumos (Strategy por unidad / fijo).
function createProcedimientoService({ db }) {
  async function listar() {
    const { rows } = await db.query(
      `SELECT tp.id, tp.nombre, tp.descripcion,
              COALESCE(
                json_agg(json_build_object(
                  'insumo_id', i.id, 'insumo', i.nombre, 'unidad', i.unidad, 'activo', i.activo,
                  'cantidad', pi.cantidad, 'modo_consumo', pi.modo_consumo
                ) ORDER BY i.nombre) FILTER (WHERE pi.insumo_id IS NOT NULL),
                '[]'
              ) AS receta
       FROM tipos_procedimiento tp
       LEFT JOIN procedimiento_insumos pi ON pi.tipo_procedimiento_id = tp.id
       LEFT JOIN insumos i ON i.id = pi.insumo_id
       GROUP BY tp.id
       ORDER BY tp.nombre`
    );
    return rows.map((p) => ({ ...p, receta: p.receta.map((r) => ({ ...r, cantidad: Number(r.cantidad) })) }));
  }

  async function obtener(id) {
    const p = (await listar()).find((x) => x.id === id);
    if (!p) throw new AppError(404, 'Procedimiento no encontrado');
    return p;
  }

  async function crear(datos = {}) {
    const nombre = textoRequerido(datos.nombre, 'nombre', 120);
    const descripcion = textoOpcional(datos.descripcion, 255);
    try {
      const { rows } = await db.query(
        'INSERT INTO tipos_procedimiento (nombre, descripcion) VALUES ($1, $2) RETURNING id',
        [nombre, descripcion]
      );
      return obtener(rows[0].id);
    } catch (err) {
      if (err.code === '23505') throw new AppError(409, 'Ya existe un procedimiento con ese nombre');
      throw err;
    }
  }

  async function actualizar(idParam, datos = {}) {
    const id = parseId(idParam);
    const nombre = textoRequerido(datos.nombre, 'nombre', 120);
    const descripcion = textoOpcional(datos.descripcion, 255);
    try {
      const { rowCount } = await db.query(
        'UPDATE tipos_procedimiento SET nombre = $1, descripcion = $2 WHERE id = $3',
        [nombre, descripcion, id]
      );
      if (rowCount === 0) throw new AppError(404, 'Procedimiento no encontrado');
      return obtener(id);
    } catch (err) {
      if (err.code === '23505') throw new AppError(409, 'Ya existe un procedimiento con ese nombre');
      throw err;
    }
  }

  function validarReceta(items) {
    if (!Array.isArray(items)) throw new AppError(400, 'La receta debe ser una lista de insumos');
    if (items.length > 50) throw new AppError(400, 'La receta no puede tener más de 50 insumos');
    const vistos = new Set();
    return items.map((it, i) => {
      const n = i + 1;
      const insumoId = parseId(it?.insumo_id, `insumo_id (línea ${n})`);
      if (vistos.has(insumoId)) throw new AppError(400, `El insumo de la línea ${n} está repetido`);
      vistos.add(insumoId);
      const cantidad = Number(it.cantidad);
      if (!Number.isFinite(cantidad) || cantidad <= 0) {
        throw new AppError(400, `La cantidad de la línea ${n} debe ser mayor que 0`);
      }
      if (cantidad > 1e9) throw new AppError(400, `La cantidad de la línea ${n} es demasiado grande`);
      const modo = it.modo_consumo ?? 'por_unidad';
      if (!MODOS.includes(modo)) throw new AppError(400, `Modo de consumo inválido en la línea ${n}`);
      return { insumoId, cantidad, modo };
    });
  }

  // Reemplaza la receta completa en una sola transacción: o queda la nueva, o queda la anterior.
  async function guardarReceta(idParam, items) {
    const id = parseId(idParam);
    const receta = validarReceta(items);
    const client = await db.getPool().connect();
    try {
      await client.query('BEGIN');
      const p = await client.query('SELECT id FROM tipos_procedimiento WHERE id = $1 FOR UPDATE', [id]);
      if (!p.rows[0]) throw new AppError(404, 'Procedimiento no encontrado');

      if (receta.length) {
        const ids = receta.map((r) => r.insumoId);
        const ok = await client.query('SELECT id FROM insumos WHERE id = ANY($1::int[]) AND activo', [ids]);
        if (ok.rows.length !== ids.length) {
          throw new AppError(400, 'La receta incluye un insumo inexistente o desactivado');
        }
      }

      await client.query('DELETE FROM procedimiento_insumos WHERE tipo_procedimiento_id = $1', [id]);
      for (const r of receta) {
        await client.query(
          `INSERT INTO procedimiento_insumos (tipo_procedimiento_id, insumo_id, cantidad, modo_consumo)
           VALUES ($1, $2, $3, $4)`,
          [id, r.insumoId, r.cantidad, r.modo]
        );
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    return obtener(id);
  }

  return { listar, crear, actualizar, guardarReceta };
}

module.exports = { createProcedimientoService };
