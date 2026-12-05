const { AppError } = require('../utils/errors');
const { parseId, fechaValida } = require('../utils/validators');

const MAX_CITAS_PENDIENTES = 5;

// Lo que un cliente puede hacer desde el portal. Cada función recibe el usuario del token
// y obtiene SU cliente desde la base de datos: un cliente nunca puede ver ni tocar datos de otro,
// aunque cambie los números en la petición.
function createPortalService({ db, citas, solicitudes }) {
  async function clienteDe(usuario) {
    const { rows } = await db.query(
      "SELECT cliente_id FROM usuarios WHERE id = $1 AND activo AND rol = 'cliente'",
      [usuario?.id]
    );
    if (!rows[0]) throw new AppError(403, 'Tu cuenta no está habilitada para el portal');
    return rows[0].cliente_id;
  }

  async function perfil(usuario) {
    const clienteId = await clienteDe(usuario);
    const { rows } = await db.query('SELECT id, nombre, tipo, telefono, email FROM clientes WHERE id = $1', [clienteId]);
    return rows[0];
  }

  async function misCitas(usuario) {
    return citas.listar({ cliente_id: await clienteDe(usuario) });
  }

  async function solicitarCita(usuario, datos = {}) {
    const clienteId = await clienteDe(usuario);
    const fecha = fechaValida(datos.fecha_hora, 'fecha_hora');
    if (fecha.getTime() <= Date.now()) throw new AppError(400, 'La cita debe ser en una fecha y hora futuras');

    const pend = await db.query(
      "SELECT COUNT(*)::int AS n FROM citas WHERE cliente_id = $1 AND estado = 'pendiente' AND fecha_hora > now()",
      [clienteId]
    );
    if (pend.rows[0].n >= MAX_CITAS_PENDIENTES) {
      throw new AppError(409, `Ya tienes ${MAX_CITAS_PENDIENTES} citas pendientes de confirmar`);
    }
    // Nace "pendiente": el laboratorio la confirma.
    return citas.crear({ cliente_id: clienteId, fecha_hora: datos.fecha_hora, motivo: datos.motivo, notas: datos.notas }, usuario.id);
  }

  async function cancelarCita(usuario, idParam) {
    const clienteId = await clienteDe(usuario);
    const id = parseId(idParam);
    const { rows } = await db.query('SELECT cliente_id FROM citas WHERE id = $1', [id]);
    // Una cita de otro cliente se responde igual que una inexistente: no revela que existe.
    if (!rows[0] || rows[0].cliente_id !== clienteId) throw new AppError(404, 'Cita no encontrada');
    return citas.cambiarEstado(id, 'cancelada');
  }

  async function misOrdenes(usuario) {
    const clienteId = await clienteDe(usuario);
    const { rows } = await db.query(
      `SELECT o.id, tp.nombre AS procedimiento, o.unidades, o.descripcion, o.estado,
              o.fecha_entrega_estimada, o.created_at, o.updated_at
       FROM ordenes_trabajo o JOIN tipos_procedimiento tp ON tp.id = o.tipo_procedimiento_id
       WHERE o.cliente_id = $1 ORDER BY o.created_at DESC`,
      [clienteId]
    );
    return rows;
  }

  async function procedimientos() {
    const { rows } = await db.query('SELECT id, nombre, descripcion FROM tipos_procedimiento ORDER BY nombre');
    return rows;
  }

  async function misSolicitudes(usuario) {
    return solicitudes.listarDeCliente(await clienteDe(usuario));
  }

  async function solicitarTrabajo(usuario, datos) {
    return solicitudes.crear(await clienteDe(usuario), datos);
  }

  return { perfil, misCitas, solicitarCita, cancelarCita, misOrdenes, procedimientos, misSolicitudes, solicitarTrabajo };
}

module.exports = { createPortalService };
