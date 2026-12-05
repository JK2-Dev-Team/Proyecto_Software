// Precarga datos de demostración para la sustentación y crea el usuario de las pruebas de carga.
// Uso (desde backend/):  node scripts/seed-demo.js
//
// - Lee DATABASE_URL del archivo .env (igual que la API). No imprime ni guarda secretos.
// - Usa los mismos servicios de la API (Strategy, Observer y máquina de estados), así que los datos
//   quedan coherentes: el stock se descuenta de verdad y las alertas se abren solas.
// - Es idempotente: si los datos de demostración ya existen, no los duplica.
// - Nunca cambia ni borra tus datos reales: todo lo que crea lleva la marca [DEMO] o es nuevo.
//
// Variables opcionales (en el .env o en la sesión de PowerShell):
//   CARGA_EMAIL     correo del usuario para Locust (por defecto carga@labdental.test)
//   CARGA_PASSWORD  contraseña de ese usuario (mínimo 8 caracteres). Si no la defines,
//                   no se crea el usuario de carga, solo los datos de demostración.
require('dotenv').config();
const bcrypt = require('bcryptjs');
const db = require('../src/db/connection');
const citas = require('../src/services/citas.service');
const { StockSubject, AlertaStockBajoObserver } = require('../src/patterns/stockSubject');
const { createInventarioService } = require('../src/services/inventarioService');
const { createOrdenService } = require('../src/services/ordenService');
const { createProcedimientoService } = require('../src/services/procedimientoService');

const MARCA = '[DEMO]';

const subject = new StockSubject();
subject.subscribe(new AlertaStockBajoObserver(db));
const inventario = createInventarioService({ db, subject });
const ordenes = createOrdenService({ db, inventario, subject });
const procedimientos = createProcedimientoService({ db });

const CLIENTES = [
  { nombre: 'Dra. Laura Pacheco', tipo: 'odontologo', telefono: '3001234567', email: 'laura.pacheco@demo.co' },
  { nombre: 'Dr. Andrés Quintero', tipo: 'odontologo', telefono: '3012345678', email: 'andres.quintero@demo.co' },
  { nombre: 'Dra. Mónica Rangel', tipo: 'odontologo', telefono: '3023456789', email: 'monica.rangel@demo.co' },
  { nombre: 'Clínica Sonrisas Aguachica', tipo: 'odontologo', telefono: '3034567890', email: 'contacto@sonrisas.demo.co' },
  { nombre: 'Carlos Ortega', tipo: 'paciente', telefono: '3045678901', email: null },
  { nombre: 'María Fernanda Duarte', tipo: 'paciente', telefono: '3056789012', email: null },
];

// El último queda por debajo del mínimo para mostrar la alerta de stock bajo (Observer).
const INSUMOS = [
  { nombre: 'Cerámica feldespática', unidad: 'g', stock_actual: 800, stock_minimo: 100 },
  { nombre: 'Yeso tipo IV', unidad: 'g', stock_actual: 5000, stock_minimo: 1000 },
  { nombre: 'Resina acrílica', unidad: 'g', stock_actual: 2000, stock_minimo: 300 },
  { nombre: 'Dientes acrílicos', unidad: 'unidad', stock_actual: 300, stock_minimo: 56 },
  { nombre: 'Aleación cromo-cobalto', unidad: 'g', stock_actual: 400, stock_minimo: 100 },
  { nombre: 'Cera para modelar', unidad: 'g', stock_actual: 150, stock_minimo: 200 },
];

// Receta por procedimiento (solo se guarda si ese procedimiento aún no tiene receta).
const RECETAS = {
  Corona: [
    { insumo: 'Cerámica feldespática', cantidad: 3, modo_consumo: 'por_unidad' },
    { insumo: 'Yeso tipo IV', cantidad: 50, modo_consumo: 'fijo' },
  ],
  Puente: [
    { insumo: 'Cerámica feldespática', cantidad: 3, modo_consumo: 'por_unidad' },
    { insumo: 'Aleación cromo-cobalto', cantidad: 4, modo_consumo: 'por_unidad' },
    { insumo: 'Yeso tipo IV', cantidad: 80, modo_consumo: 'fijo' },
  ],
  'Prótesis total': [
    { insumo: 'Resina acrílica', cantidad: 60, modo_consumo: 'fijo' },
    { insumo: 'Dientes acrílicos', cantidad: 28, modo_consumo: 'fijo' },
    { insumo: 'Yeso tipo IV', cantidad: 150, modo_consumo: 'fijo' },
  ],
  'Prótesis parcial': [
    { insumo: 'Aleación cromo-cobalto', cantidad: 15, modo_consumo: 'fijo' },
    { insumo: 'Dientes acrílicos', cantidad: 1, modo_consumo: 'por_unidad' },
    { insumo: 'Yeso tipo IV', cantidad: 100, modo_consumo: 'fijo' },
  ],
};

// [cliente, procedimiento, unidades, estado final, días para la entrega]
const ORDENES = [
  ['Dra. Laura Pacheco', 'Corona', 2, 'recibido', 6],
  ['Dr. Andrés Quintero', 'Puente', 3, 'recibido', 8],
  ['Clínica Sonrisas Aguachica', 'Prótesis total', 1, 'en_modelado', 5],
  ['Dra. Mónica Rangel', 'Corona', 1, 'en_modelado', 4],
  ['Dra. Laura Pacheco', 'Prótesis parcial', 2, 'en_coccion_acabado', 3],
  ['Dr. Andrés Quintero', 'Corona', 4, 'control_calidad', 2],
  ['Clínica Sonrisas Aguachica', 'Puente', 3, 'terminado', 1],
  ['Dra. Mónica Rangel', 'Prótesis total', 1, 'entregado', -2],
];
const CAMINO = ['recibido', 'en_modelado', 'en_coccion_acabado', 'control_calidad', 'terminado', 'entregado'];

// [cliente, días desde hoy, hora (Colombia), motivo, estado]
const CITAS = [
  ['Dra. Laura Pacheco', 0, 9, 'Toma de color para corona', 'confirmada'],
  ['Carlos Ortega', 0, 11, 'Prueba de prótesis total', 'pendiente'],
  ['Dr. Andrés Quintero', 1, 8, 'Entrega de modelos para puente', 'confirmada'],
  ['María Fernanda Duarte', 1, 15, 'Ajuste de prótesis parcial', 'pendiente'],
  ['Dra. Mónica Rangel', 2, 10, 'Revisión de corona en control de calidad', 'pendiente'],
  ['Clínica Sonrisas Aguachica', 3, 14, 'Recogida de trabajos terminados', 'confirmada'],
  ['Carlos Ortega', -1, 9, 'Toma de impresiones', 'completada'],
  ['Dra. Laura Pacheco', -2, 16, 'Consulta de presupuesto', 'cancelada'],
];

// Fecha en hora de Colombia (UTC-5, sin horario de verano).
function fechaColombia(dias, hora) {
  const hoy = new Date(Date.now() - 5 * 3600 * 1000); // "ahora" en Colombia, expresado en UTC
  const d = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate() + dias, hora + 5, 0, 0));
  return d;
}

function fechaISO(dias) {
  return fechaColombia(dias, 12).toISOString().slice(0, 10);
}

async function usuarioDemo() {
  const { rows } = await db.query("SELECT id FROM usuarios WHERE rol = 'admin' AND activo ORDER BY id LIMIT 1");
  return rows[0] ? { id: rows[0].id } : null;
}

async function asegurarClientes() {
  const ids = {};
  for (const c of CLIENTES) {
    const existe = await db.query('SELECT id FROM clientes WHERE nombre = $1 ORDER BY id LIMIT 1', [c.nombre]);
    if (existe.rows[0]) {
      ids[c.nombre] = existe.rows[0].id;
      continue;
    }
    const { rows } = await db.query(
      'INSERT INTO clientes (nombre, tipo, telefono, email) VALUES ($1, $2, $3, $4) RETURNING id',
      [c.nombre, c.tipo, c.telefono, c.email]
    );
    ids[c.nombre] = rows[0].id;
  }
  console.log(`Clientes de demostración: ${Object.keys(ids).length}`);
  return ids;
}

async function asegurarInsumos() {
  const ids = {};
  let nuevos = 0;
  for (const i of INSUMOS) {
    const existe = await db.query('SELECT id FROM insumos WHERE nombre = $1', [i.nombre]);
    if (existe.rows[0]) {
      ids[i.nombre] = existe.rows[0].id;
      continue;
    }
    const creado = await inventario.crearInsumo(i); // dispara el Observer de alertas
    ids[i.nombre] = creado.id;
    nuevos += 1;
  }
  console.log(`Insumos: ${nuevos} nuevos, ${INSUMOS.length - nuevos} ya existían`);
  return ids;
}

async function asegurarRecetas(insumos) {
  const lista = await procedimientos.listar();
  let guardadas = 0;
  for (const [nombre, receta] of Object.entries(RECETAS)) {
    const p = lista.find((x) => x.nombre === nombre);
    if (!p) {
      console.log(`  Aviso: no existe el procedimiento "${nombre}" en tipos_procedimiento; se omite su receta.`);
      continue;
    }
    if (p.receta.length > 0) continue; // no se pisa una receta que ya configuraste
    await procedimientos.guardarReceta(
      p.id,
      receta.map((r) => ({ insumo_id: insumos[r.insumo], cantidad: r.cantidad, modo_consumo: r.modo_consumo }))
    );
    guardadas += 1;
  }
  console.log(`Recetas nuevas: ${guardadas} (las que ya tenían receta no se tocaron)`);
  return Object.fromEntries((await procedimientos.listar()).map((p) => [p.nombre, p.id]));
}

async function asegurarOrdenes(clientes, procs, usuario) {
  const ya = await db.query('SELECT COUNT(*)::int AS n FROM ordenes_trabajo WHERE descripcion LIKE $1', [`${MARCA}%`]);
  if (ya.rows[0].n > 0) {
    console.log(`Órdenes de demostración: ya existen ${ya.rows[0].n}, no se crean de nuevo`);
    return;
  }
  let creadas = 0;
  for (const [cliente, proc, unidades, estadoFinal, dias] of ORDENES) {
    if (!procs[proc]) continue;
    const orden = await ordenes.crear(
      {
        cliente_id: clientes[cliente],
        tipo_procedimiento_id: procs[proc],
        unidades,
        descripcion: `${MARCA} ${proc} x${unidades} para ${cliente}`,
        fecha_entrega_estimada: fechaISO(dias),
      },
      usuario
    );
    // Avanza por la máquina de estados real (al pasar a en_modelado se descuentan los insumos).
    for (const estado of CAMINO.slice(1, CAMINO.indexOf(estadoFinal) + 1)) {
      await ordenes.cambiarEstado(orden.id, estado, usuario);
    }
    creadas += 1;
  }
  console.log(`Órdenes de demostración creadas: ${creadas}`);
}

async function asegurarCitas(clientes, usuario) {
  const ya = await db.query('SELECT COUNT(*)::int AS n FROM citas WHERE notas LIKE $1', [`${MARCA}%`]);
  if (ya.rows[0].n > 0) {
    console.log(`Citas de demostración: ya existen ${ya.rows[0].n}, no se crean de nuevo`);
    return;
  }
  let creadas = 0;
  for (const [cliente, dias, hora, motivo, estado] of CITAS) {
    let cita;
    try {
      cita = await citas.crear(
        { cliente_id: clientes[cliente], fecha_hora: fechaColombia(dias, hora).toISOString(), motivo, notas: `${MARCA} cita de ejemplo` },
        usuario?.id || null
      );
    } catch (err) {
      if (err.status === 409) continue; // ese cliente ya tiene una cita a esa hora
      throw err;
    }
    if (estado === 'completada') {
      await citas.cambiarEstado(cita.id, 'confirmada');
      await citas.cambiarEstado(cita.id, 'completada');
    } else if (estado !== 'pendiente') {
      await citas.cambiarEstado(cita.id, estado);
    }
    creadas += 1;
  }
  console.log(`Citas de demostración creadas: ${creadas}`);
}

// Usuario dedicado a las pruebas de carga: así se distinguen y se limpian sus registros.
async function asegurarUsuarioCarga() {
  const email = (process.env.CARGA_EMAIL || 'carga@labdental.test').toLowerCase().trim();
  const password = process.env.CARGA_PASSWORD;
  if (!password) {
    console.log('Usuario de carga: no se creó (define CARGA_PASSWORD para crearlo)');
    return;
  }
  if (password.length < 8) throw new Error('CARGA_PASSWORD debe tener al menos 8 caracteres');
  const hash = await bcrypt.hash(password, 10);
  const existe = await db.query('SELECT id FROM usuarios WHERE email = $1', [email]);
  if (existe.rows[0]) {
    await db.query('UPDATE usuarios SET password_hash = $1, activo = TRUE WHERE id = $2', [hash, existe.rows[0].id]);
    console.log(`Usuario de carga: ${email} ya existía, se actualizó su contraseña`);
  } else {
    await db.query(
      "INSERT INTO usuarios (nombre, email, password_hash, rol) VALUES ('Pruebas de carga', $1, $2, 'recepcionista')",
      [email, hash]
    );
    console.log(`Usuario de carga creado: ${email} (rol recepcionista)`);
  }
}

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('Falta DATABASE_URL en el .env');
  const usuario = await usuarioDemo();
  const clientes = await asegurarClientes();
  const insumos = await asegurarInsumos();
  const procs = await asegurarRecetas(insumos);
  await asegurarOrdenes(clientes, procs, usuario);
  await asegurarCitas(clientes, usuario);
  await asegurarUsuarioCarga();
  console.log('Listo. Datos de demostración cargados.');
}

main()
  .catch((err) => {
    console.error('No se pudieron cargar los datos de demostración:', err.message);
    process.exitCode = 1;
  })
  .finally(() => db.getPool().end());
