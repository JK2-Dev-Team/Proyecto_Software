// INTEGRACIÓN: portal de clientes contra PostgreSQL real.
// Lo más importante: cada cliente ve solo lo suyo y no puede entrar a las rutas del personal.
const request = require('supertest');
const app = require('../../src/app');
const { db, prepararEsquema, limpiar, cerrar, crearUsuario, tokenDe, idProcedimiento } = require('../support/baseDatos');

let admin;
let ana; // cuenta de la cliente Ana
let beto; // cuenta del cliente Beto
let clienteAna;
let clienteBeto;
let corona;

const enUnaSemana = () => new Date(Date.now() + 7 * 86400000).toISOString();

beforeAll(prepararEsquema);
afterAll(cerrar);

beforeEach(async () => {
  await limpiar();
  admin = { Authorization: `Bearer ${tokenDe(await crearUsuario())}` };
  const c = await db.query("INSERT INTO clientes (nombre, tipo) VALUES ('Dra. Ana', 'odontologo'), ('Dr. Beto', 'odontologo') RETURNING id");
  [clienteAna, clienteBeto] = c.rows.map((r) => r.id);
  ana = { Authorization: `Bearer ${tokenDe(await crearUsuario({ nombre: 'Ana', email: 'ana@prueba.co', rol: 'cliente', cliente_id: clienteAna }))}` };
  beto = { Authorization: `Bearer ${tokenDe(await crearUsuario({ nombre: 'Beto', email: 'beto@prueba.co', rol: 'cliente', cliente_id: clienteBeto }))}` };
  corona = await idProcedimiento('Corona');
});

describe('seguridad del portal', () => {
  test.each([
    ['get', '/api/clientes'],
    ['get', '/api/citas'],
    ['get', '/api/ordenes'],
    ['get', '/api/inventario'],
    ['get', '/api/reportes/ordenes'],
    ['get', '/api/usuarios'],
    ['get', '/api/solicitudes'],
    ['get', '/api/procedimientos'],
  ])('403: un cliente no puede usar %s %s (rutas del personal)', async (metodo, ruta) => {
    const res = await request(app)[metodo](ruta).set(ana);
    expect(res.status).toBe(403);
  });

  test('403: el personal no puede usar las rutas del portal; 401 sin sesión', async () => {
    expect((await request(app).get('/api/portal/citas').set(admin)).status).toBe(403);
    expect((await request(app).get('/api/portal/citas')).status).toBe(401);
  });

  test('403: una cuenta de cliente desactivada ya no entra al portal aunque su token no haya vencido', async () => {
    await db.query("UPDATE usuarios SET activo = FALSE WHERE email = 'ana@prueba.co'");
    expect((await request(app).get('/api/portal/citas').set(ana)).status).toBe(403);
  });

  test('cada cliente ve solo sus citas, sus trabajos y sus solicitudes', async () => {
    await db.query(
      "INSERT INTO citas (cliente_id, fecha_hora, motivo) VALUES ($1, now() + interval '1 day', 'De Ana'), ($2, now() + interval '1 day', 'De Beto')",
      [clienteAna, clienteBeto]
    );
    await db.query('INSERT INTO ordenes_trabajo (cliente_id, tipo_procedimiento_id) VALUES ($1, $3), ($2, $3)', [clienteAna, clienteBeto, corona]);

    const citas = await request(app).get('/api/portal/citas').set(ana);
    const ordenes = await request(app).get('/api/portal/ordenes').set(ana);

    expect(citas.body.map((c) => c.motivo)).toEqual(['De Ana']);
    expect(ordenes.body).toHaveLength(1);
    expect(ordenes.body[0]).toMatchObject({ procedimiento: 'Corona', estado: 'recibido' });
  });

  test('404: no puede cancelar la cita de otro cliente (y la cita no cambia)', async () => {
    const cita = (await db.query("INSERT INTO citas (cliente_id, fecha_hora, motivo) VALUES ($1, now() + interval '1 day', 'X') RETURNING id", [clienteBeto])).rows[0];

    const res = await request(app).patch(`/api/portal/citas/${cita.id}/cancelar`).set(ana);

    expect(res.status).toBe(404);
    expect((await db.query('SELECT estado FROM citas WHERE id = $1', [cita.id])).rows[0].estado).toBe('pendiente');
  });

  test('aunque envíe el cliente_id de otro, la cita queda a su propio nombre', async () => {
    const res = await request(app).post('/api/portal/citas').set(ana).send({ cliente_id: clienteBeto, fecha_hora: enUnaSemana(), motivo: 'Prueba' });

    expect(res.status).toBe(201);
    expect(res.body.cliente_id).toBe(clienteAna);
  });
});

describe('citas desde el portal', () => {
  test('201 la cita nace "pendiente" y el cliente puede cancelarla', async () => {
    const res = await request(app).post('/api/portal/citas').set(ana).send({ fecha_hora: enUnaSemana(), motivo: 'Toma de color' });
    expect(res.status).toBe(201);
    expect(res.body.estado).toBe('pendiente');

    const cancelada = await request(app).patch(`/api/portal/citas/${res.body.id}/cancelar`).set(ana);
    expect(cancelada.status).toBe(200);
    expect(cancelada.body.estado).toBe('cancelada');
  });

  test('400 si la fecha es pasada o falta el motivo', async () => {
    const ayer = new Date(Date.now() - 86400000).toISOString();
    expect((await request(app).post('/api/portal/citas').set(ana).send({ fecha_hora: ayer, motivo: 'X' })).status).toBe(400);
    expect((await request(app).post('/api/portal/citas').set(ana).send({ fecha_hora: enUnaSemana() })).status).toBe(400);
    expect((await db.query('SELECT COUNT(*)::int AS n FROM citas')).rows[0].n).toBe(0);
  });

  test('409 al pasar de 5 citas pendientes (valor límite: la quinta sí, la sexta no)', async () => {
    for (let i = 1; i <= 5; i++) {
      const f = new Date(Date.now() + i * 86400000).toISOString();
      expect((await request(app).post('/api/portal/citas').set(ana).send({ fecha_hora: f, motivo: `Cita ${i}` })).status).toBe(201);
    }
    const sexta = await request(app).post('/api/portal/citas').set(ana).send({ fecha_hora: new Date(Date.now() + 9 * 86400000).toISOString(), motivo: 'Sexta' });
    expect(sexta.status).toBe(409);
  });
});

describe('solicitudes de trabajo', () => {
  const solicitar = (h, cuerpo) => request(app).post('/api/portal/solicitudes').set(h).send(cuerpo);

  test('el cliente solicita, el personal acepta y se crea la orden que el cliente ve en "recibido"', async () => {
    // Arrange + Act: Ana pide 2 coronas
    const s = await solicitar(ana, { tipo_procedimiento_id: corona, unidades: 2, descripcion: 'Color A2' });
    expect(s.status).toBe(201);
    expect(s.body).toMatchObject({ estado: 'pendiente', procedimiento: 'Corona', unidades: 2 });
    expect((await request(app).get('/api/solicitudes/pendientes').set(admin)).body.pendientes).toBe(1);

    const aceptada = await request(app).post(`/api/solicitudes/${s.body.id}/aceptar`).set(admin);

    // Assert
    expect(aceptada.status).toBe(200);
    expect(aceptada.body.estado).toBe('aceptada');
    const orden = await db.query('SELECT cliente_id, unidades, descripcion, estado FROM ordenes_trabajo WHERE id = $1', [aceptada.body.orden_id]);
    expect(orden.rows[0]).toEqual({ cliente_id: clienteAna, unidades: 2, descripcion: 'Color A2', estado: 'recibido' });

    const misOrdenes = await request(app).get('/api/portal/ordenes').set(ana);
    expect(misOrdenes.body.map((o) => o.id)).toEqual([aceptada.body.orden_id]);
  });

  test('rechazar exige un motivo, que el cliente ve; una solicitud respondida no se responde dos veces', async () => {
    const s = (await solicitar(ana, { tipo_procedimiento_id: corona })).body;

    expect((await request(app).post(`/api/solicitudes/${s.id}/rechazar`).set(admin).send({})).status).toBe(400);
    const r = await request(app).post(`/api/solicitudes/${s.id}/rechazar`).set(admin).send({ motivo: 'Falta la impresión' });
    expect(r.status).toBe(200);

    const mias = await request(app).get('/api/portal/solicitudes').set(ana);
    expect(mias.body[0]).toMatchObject({ estado: 'rechazada', motivo_rechazo: 'Falta la impresión' });

    expect((await request(app).post(`/api/solicitudes/${s.id}/aceptar`).set(admin)).status).toBe(409);
    expect((await db.query('SELECT COUNT(*)::int AS n FROM ordenes_trabajo')).rows[0].n).toBe(0);
  });

  test('400 con unidades fuera de 1 a 50 (valores límite) o procedimiento inexistente; 404 solicitud inexistente', async () => {
    expect((await solicitar(ana, { tipo_procedimiento_id: corona, unidades: 0 })).status).toBe(400);
    expect((await solicitar(ana, { tipo_procedimiento_id: corona, unidades: 51 })).status).toBe(400);
    expect((await solicitar(ana, { tipo_procedimiento_id: corona, unidades: 50 })).status).toBe(201);
    expect((await solicitar(ana, { tipo_procedimiento_id: 9999 })).status).toBe(400);
    expect((await request(app).post('/api/solicitudes/9999/aceptar').set(admin)).status).toBe(404);
  });

  test('Beto no ve las solicitudes de Ana', async () => {
    await solicitar(ana, { tipo_procedimiento_id: corona });
    expect((await request(app).get('/api/portal/solicitudes').set(beto)).body).toEqual([]);
  });
});

describe('cuentas de cliente y contraseña propia', () => {
  test('el admin crea la cuenta enlazada; 409 si ese cliente ya tiene cuenta; 400 si falta el cliente', async () => {
    const nuevo = (await db.query("INSERT INTO clientes (nombre, tipo) VALUES ('Carla', 'paciente') RETURNING id")).rows[0].id;
    const cuerpo = { nombre: 'Carla', email: 'carla@prueba.co', password: 'Clave12345', rol: 'cliente', cliente_id: nuevo };

    const res = await request(app).post('/api/usuarios').set(admin).send(cuerpo);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ rol: 'cliente', cliente_id: nuevo });

    const otra = await request(app).post('/api/usuarios').set(admin).send({ ...cuerpo, email: 'otra@prueba.co' });
    expect(otra.status).toBe(409);
    expect(otra.body.error).toMatch(/ya tiene una cuenta/);

    expect((await request(app).post('/api/usuarios').set(admin).send({ ...cuerpo, email: 'x@prueba.co', cliente_id: undefined })).status).toBe(400);
  });

  test('409: una cuenta de cliente no se convierte en personal', async () => {
    const id = (await db.query("SELECT id FROM usuarios WHERE email = 'ana@prueba.co'")).rows[0].id;
    const res = await request(app).patch(`/api/usuarios/${id}`).set(admin).send({ rol: 'admin' });
    expect(res.status).toBe(409);
  });

  test('el cliente inicia sesión y cambia su contraseña; la anterior deja de servir', async () => {
    const login = (password) => request(app).post('/api/auth/login').send({ email: 'ana@prueba.co', password });
    const { token } = (await login('Clave12345')).body;
    const h = { Authorization: `Bearer ${token}` };

    expect((await request(app).put('/api/auth/password').set(h).send({ actual: 'mal', nueva: 'NuevaClave99' })).status).toBe(400);
    expect((await request(app).put('/api/auth/password').set(h).send({ actual: 'Clave12345', nueva: 'corta' })).status).toBe(400);
    expect((await request(app).put('/api/auth/password').set(h).send({ actual: 'Clave12345', nueva: 'NuevaClave99' })).status).toBe(204);

    expect((await login('Clave12345')).status).toBe(401);
    expect((await login('NuevaClave99')).status).toBe(200);
  });
});

describe('registro público de clientes (POST /api/auth/registro)', () => {
  const registro = (datos) => request(app).post('/api/auth/registro').send(datos);
  const nuevo = { nombre: 'Dra. Carla Núñez', email: 'Carla@Prueba.co', password: 'ClaveSegura1', tipo: 'odontologo', telefono: '3001112233' };

  test('201: crea el cliente y su cuenta enlazada, y deja la sesión iniciada en el portal', async () => {
    const res = await registro(nuevo);
    expect(res.status).toBe(201);
    expect(res.body.usuario).toEqual(expect.objectContaining({ nombre: 'Dra. Carla Núñez', email: 'carla@prueba.co', rol: 'cliente' }));
    expect(res.body.usuario.password_hash).toBeUndefined();

    const { rows } = await db.query(
      `SELECT u.rol, c.nombre, c.tipo, c.telefono, c.email FROM usuarios u JOIN clientes c ON c.id = u.cliente_id
       WHERE u.email = 'carla@prueba.co'`
    );
    expect(rows).toEqual([{ rol: 'cliente', nombre: 'Dra. Carla Núñez', tipo: 'odontologo', telefono: '3001112233', email: 'carla@prueba.co' }]);

    const h = { Authorization: `Bearer ${res.body.token}` };
    expect((await request(app).get('/api/portal/perfil').set(h)).status).toBe(200);
    expect((await request(app).get('/api/clientes').set(h)).status).toBe(403);
  });

  test('nunca crea cuentas del personal aunque se envíe un rol', async () => {
    const res = await registro({ ...nuevo, rol: 'admin' });
    expect(res.status).toBe(201);
    expect(res.body.usuario.rol).toBe('cliente');
  });

  test('409 con un correo ya registrado, sin dejar un cliente huérfano', async () => {
    const antes = (await db.query('SELECT COUNT(*)::int AS n FROM clientes')).rows[0].n;
    const res = await registro({ ...nuevo, email: 'ana@prueba.co' });
    expect(res.status).toBe(409);
    expect((await db.query('SELECT COUNT(*)::int AS n FROM clientes')).rows[0].n).toBe(antes);
  });

  test.each([
    [{ nombre: '' }, 'nombre'],
    [{ email: 'no-es-correo' }, 'email'],
    [{ password: 'corta' }, 'contraseña'],
    [{ tipo: 'admin' }, 'odontólogo'],
  ])('400 con datos inválidos %o', async (cambio, texto) => {
    const res = await registro({ ...nuevo, ...cambio });
    expect(res.status).toBe(400);
    expect(res.body.error.toLowerCase()).toContain(texto);
  });
});
