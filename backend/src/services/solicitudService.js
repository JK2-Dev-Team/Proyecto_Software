const { AppError } = require('../utils/errors');
const { parseId, textoOpcional } = require('../utils/validators');

// Solicitudes de trabajo hechas por los clientes desde el portal.
// El laboratorio decide: al aceptarla se crea la orden de trabajo (estado "recibido"); al rechazarla queda el motivo.
const SELECT = `
  SELECT s.id, s.cliente_id, c.nombre AS cliente, s.tipo_procedimiento_id, tp.nombre AS procedimiento,
         s.unidades, s.descripcion, s.estado, s.motivo_rechazo, s.orden_id, s.creada_en, s.respondida_en
  FROM solicitudes_trabajo s
  JOIN clientes c ON c.id = s.cliente_id
  JOIN tipos_procedimiento tp ON tp.id = s.tipo_procedimiento_id`;

const MAX_PENDIENTES = 10; // freno simple contra solicitudes repetidas por error

function createSolicitudService({ db, ordenes }) {
  async function crear(clienteId, datos = {}) {
    const tipo = parseId(datos.tipo_procedimiento_id, 'tipo_procedimiento_id');
    const unidades = datos.unidades === undefined ? 1 : Number(datos.unidades);
    if (!Number.isInteger(unidades) || unidades < 1 || unidades > 50) {
      throw new AppError(400, 'Las unidades deben ser un número entero entre 1 y 50');
    }
    const descripcion = textoOpcional(datos.descripcion, 1000);

    const pend = await db.query(
      "SELECT COUNT(*)::int AS n FROM solicitudes_trabajo WHERE cliente_id = $1 AND estado = 'pendiente'",
      [clienteId]
    );
    if (pend.rows[0].n >= MAX_PENDIENTES) {
      throw new AppError(409, `Ya tienes ${MAX_PENDIENTES} solicitudes pendientes. Espera a que el laboratorio las revise.`);
    }

    try {
      const { rows } = await db.query(
        `INSERT INTO solicitudes_trabajo (cliente_id, tipo_procedimiento_id, unidades, descripcion)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [clienteId, tipo, unidades, descripcion]
      );
      return obtener(rows[0].id);
    } catch (err) {
      if (err.code === '23503') throw new AppError(400, 'Procedimiento inexistente');
      throw err;
    }
  }

  async function obtener(id) {
    const { rows } = await db.query(`${SELECT} WHERE s.id = $1`, [id]);
    if (!rows[0]) throw new AppError(404, 'Solicitud no encontrada');
    return rows[0];
  }

  async function listarDeCliente(clienteId) {
    const { rows } = await db.query(`${SELECT} WHERE s.cliente_id = $1 ORDER BY s.creada_en DESC`, [clienteId]);
    return rows;
  }

  async function listar({ estado } = {}) {
    if (estado && !['pendiente', 'aceptada', 'rechazada'].includes(estado)) {
      throw new AppError(400, 'estado inválido');
    }
    const { rows } = estado
      ? await db.query(`${SELECT} WHERE s.estado = $1 ORDER BY s.creada_en`, [estado])
      : await db.query(`${SELECT} ORDER BY s.estado = 'pendiente' DESC, s.creada_en DESC`);
    return rows;
  }

  async function contarPendientes() {
    const { rows } = await db.query("SELECT COUNT(*)::int AS n FROM solicitudes_trabajo WHERE estado = 'pendiente'");
    return rows[0].n;
  }

  // Marca la solicitud como respondida solo si sigue pendiente: si dos personas la atienden a la vez,
  // solo una lo logra y la otra recibe 409.
  async function reclamar(id, estado, usuario, motivo = null) {
    const { rows } = await db.query(
      `UPDATE solicitudes_trabajo
       SET estado = $2, motivo_rechazo = $3, respondida_en = now(), respondida_por = $4
       WHERE id = $1 AND estado = 'pendiente' RETURNING *`,
      [id, estado, motivo, usuario?.id || null]
    );
    if (!rows[0]) {
      await obtener(id); // 404 si no existe
      throw new AppError(409, 'Esta solicitud ya fue respondida');
    }
    return rows[0];
  }

  async function aceptar(idParam, usuario) {
    const id = parseId(idParam);
    const s = await reclamar(id, 'aceptada', usuario);
    let orden;
    try {
      orden = await ordenes.crear(
        { cliente_id: s.cliente_id, tipo_procedimiento_id: s.tipo_procedimiento_id, unidades: s.unidades, descripcion: s.descripcion },
        usuario
      );
    } catch (err) {
      // Si la orden no se pudo crear, la solicitud vuelve a quedar pendiente.
      await db.query(
        "UPDATE solicitudes_trabajo SET estado = 'pendiente', respondida_en = NULL, respondida_por = NULL WHERE id = $1",
        [id]
      );
      throw err;
    }
    await db.query('UPDATE solicitudes_trabajo SET orden_id = $1 WHERE id = $2', [orden.id, id]);
    return obtener(id);
  }

  async function rechazar(idParam, motivoTexto, usuario) {
    const id = parseId(idParam);
    const motivo = textoOpcional(motivoTexto, 255);
    if (!motivo) throw new AppError(400, 'Escribe el motivo del rechazo para que el cliente lo vea');
    await reclamar(id, 'rechazada', usuario, motivo);
    return obtener(id);
  }

  return { crear, listarDeCliente, listar, contarPendientes, aceptar, rechazar };
}

module.exports = { createSolicitudService };
