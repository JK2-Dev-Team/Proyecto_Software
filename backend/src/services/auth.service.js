const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db/connection');
const config = require('../config/env');
const AppError = require('../utils/AppError');
const { textoRequerido, textoOpcional, emailValido } = require('../utils/validators');

const ROLES = ['admin', 'recepcionista'];

async function login({ email, password } = {}) {
  if (!email || !password) {
    throw new AppError('Email y contraseña son obligatorios', 400);
  }

  const { rows } = await db.query(
    'SELECT id, nombre, email, password_hash, rol, activo FROM usuarios WHERE email = $1',
    [String(email).toLowerCase().trim()]
  );
  const usuario = rows[0];

  // Mensaje genérico: no revela si el correo existe o no
  const credencialesOk =
    usuario && usuario.activo && (await bcrypt.compare(password, usuario.password_hash));
  if (!credencialesOk) {
    throw new AppError('Credenciales inválidas', 401);
  }

  const token = jwt.sign(
    { id: usuario.id, rol: usuario.rol, nombre: usuario.nombre },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );

  return {
    token,
    usuario: { id: usuario.id, nombre: usuario.nombre, email: usuario.email, rol: usuario.rol },
  };
}

async function registrar({ nombre, email, password, rol } = {}) {
  const datos = {
    nombre: textoRequerido(nombre, 'nombre', 120),
    email: emailValido(email),
  };

  if (typeof password !== 'string' || password.length < 8) {
    throw new AppError('La contraseña debe tener al menos 8 caracteres', 400);
  }
  if (!ROLES.includes(rol)) {
    throw new AppError(`rol inválido. Valores permitidos: ${ROLES.join(', ')}`, 400);
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const { rows } = await db.query(
    `INSERT INTO usuarios (nombre, email, password_hash, rol)
     VALUES ($1, $2, $3, $4)
     RETURNING id, nombre, email, rol, activo, created_at`,
    [datos.nombre, datos.email, passwordHash, rol]
  );
  return rows[0];
}

// Registro público desde la pantalla de inicio: crea el registro de cliente y su cuenta del portal
// en una sola transacción (o quedan los dos, o ninguno) y deja la sesión iniciada.
// Siempre crea rol "cliente": nadie puede darse acceso de personal desde aquí.
const TIPOS_CLIENTE = ['odontologo', 'paciente'];

async function registrarCliente({ nombre, email, password, tipo, telefono } = {}) {
  const datos = {
    nombre: textoRequerido(nombre, 'nombre', 120),
    email: emailValido(email),
    telefono: textoOpcional(telefono, 30),
  };
  if (!TIPOS_CLIENTE.includes(tipo)) {
    throw new AppError('Indica si eres odontólogo o paciente', 400);
  }
  if (typeof password !== 'string' || password.length < 8) {
    throw new AppError('La contraseña debe tener al menos 8 caracteres', 400);
  }
  if (Buffer.byteLength(password, 'utf8') > 72) {
    throw new AppError('La contraseña no puede superar 72 caracteres', 400);
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const client = await db.getPool().connect();
  let usuario;
  try {
    await client.query('BEGIN');
    const existe = await client.query('SELECT 1 FROM usuarios WHERE email = $1', [datos.email]);
    if (existe.rows.length) throw new AppError('Ya existe una cuenta con ese correo. Inicia sesión.', 409);

    const cliente = await client.query(
      'INSERT INTO clientes (nombre, tipo, telefono, email) VALUES ($1, $2, $3, $4) RETURNING id',
      [datos.nombre, tipo, datos.telefono, datos.email]
    );
    const { rows } = await client.query(
      `INSERT INTO usuarios (nombre, email, password_hash, rol, cliente_id)
       VALUES ($1, $2, $3, 'cliente', $4) RETURNING id, nombre, email, rol`,
      [datos.nombre, datos.email, passwordHash, cliente.rows[0].id]
    );
    await client.query('COMMIT');
    usuario = rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') throw new AppError('Ya existe una cuenta con ese correo. Inicia sesión.', 409);
    throw err;
  } finally {
    client.release();
  }

  const token = jwt.sign(
    { id: usuario.id, rol: usuario.rol, nombre: usuario.nombre },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn }
  );
  return { token, usuario };
}

async function obtenerPerfil(id) {
  const { rows } = await db.query(
    'SELECT id, nombre, email, rol FROM usuarios WHERE id = $1 AND activo = TRUE',
    [id]
  );
  if (!rows[0]) throw new AppError('Usuario no encontrado', 404);
  return rows[0];
}

// Cualquier usuario cambia su propia contraseña sabiendo la actual (por ejemplo, la inicial que le dio el laboratorio).
async function cambiarPassword(id, { actual, nueva } = {}) {
  if (!actual || !nueva) throw new AppError('Escribe la contraseña actual y la nueva', 400);
  if (typeof nueva !== 'string' || nueva.length < 8) throw new AppError('La contraseña nueva debe tener al menos 8 caracteres', 400);
  if (Buffer.byteLength(nueva, 'utf8') > 72) throw new AppError('La contraseña nueva no puede superar 72 caracteres', 400);

  const { rows } = await db.query('SELECT password_hash FROM usuarios WHERE id = $1 AND activo', [id]);
  if (!rows[0] || !(await bcrypt.compare(String(actual), rows[0].password_hash))) {
    throw new AppError('La contraseña actual no es correcta', 400);
  }
  const hash = await bcrypt.hash(nueva, 10);
  await db.query('UPDATE usuarios SET password_hash = $1 WHERE id = $2', [hash, id]);
}

module.exports = { login, registrar, registrarCliente, obtenerPerfil, cambiarPassword, ROLES };
