// INTEGRACIÓN: procedimientos, recetas de insumos y edición de insumos contra PostgreSQL real.
// La receta que se guarda por la API es la que después usa el descuento automático de la orden.
const request = require('supertest');
const app = require('../../src/app');
const { db, prepararEsquema, limpiar, cerrar, crearUsuario, tokenDe, idProcedimiento } = require('../support/baseDatos');

let auth;
let authRecepcion;
let insumos;

beforeAll(prepararEsquema);
afterAll(cerrar);

beforeEach(async () => {
  await limpiar();
  auth = { Authorization: `Bearer ${tokenDe(await crearUsuario())}` };
  authRecepcion = { Authorization: `Bearer ${tokenDe(await crearUsuario({ email: 'recep@prueba.co', rol: 'recepcionista' }))}` };
  const r = await db.query(
    `INSERT INTO insumos (nombre, unidad, stock_actual, stock_minimo) VALUES
       ('Cerámica', 'g', 100, 10), ('Yeso', 'g', 1000, 100), ('Resina', 'ml', 50, 5) RETURNING id, nombre`
  );
  insumos = Object.fromEntries(r.rows.map((x) => [x.nombre, x.id]));
});

const receta = (id, items) => request(app).put(`/api/procedimientos/${id}/receta`).set(auth).send({ receta: items });
const stock = async (id) => Number((await db.query('SELECT stock_actual FROM insumos WHERE id = $1', [id])).rows[0].stock_actual);

describe('/api/procedimientos', () => {
  test('GET lista los procedimientos con su receta (vacía al inicio)', async () => {
    const res = await request(app).get('/api/procedimientos').set(authRecepcion);

    expect(res.status).toBe(200);
    expect(res.body.map((p) => p.nombre)).toEqual(['Corona', 'Prótesis parcial', 'Prótesis total', 'Puente']);
    expect(res.body[0].receta).toEqual([]);
  });

  test('POST 201 crea un procedimiento; 409 si el nombre ya existe; 403 para recepción', async () => {
    const res = await request(app).post('/api/procedimientos').set(auth).send({ nombre: 'Incrustación', descripcion: 'Inlay de cerámica' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ nombre: 'Incrustación', receta: [] });

    expect((await request(app).post('/api/procedimientos').set(auth).send({ nombre: 'Corona' })).status).toBe(409);
    expect((await request(app).post('/api/procedimientos').set(authRecepcion).send({ nombre: 'Otro' })).status).toBe(403);
  });

  test('PUT renombra un procedimiento; 404 si no existe', async () => {
    const puente = await idProcedimiento('Puente');
    const res = await request(app).put(`/api/procedimientos/${puente}`).set(auth).send({ nombre: 'Puente fijo' });
    expect(res.status).toBe(200);
    expect(res.body.nombre).toBe('Puente fijo');
    expect((await request(app).put('/api/procedimientos/9999').set(auth).send({ nombre: 'X' })).status).toBe(404);
  });
});

describe('PUT /api/procedimientos/:id/receta', () => {
  test('guarda la receta y la orden la usa para descontar insumos', async () => {
    // Arrange: receta de la corona definida por la API (no por SQL)
    const corona = await idProcedimiento('Corona');
    const res = await receta(corona, [
      { insumo_id: insumos['Cerámica'], cantidad: 2, modo_consumo: 'por_unidad' },
      { insumo_id: insumos['Yeso'], cantidad: 50, modo_consumo: 'fijo' },
    ]);
    expect(res.status).toBe(200);
    expect(res.body.receta).toEqual([
      expect.objectContaining({ insumo: 'Cerámica', cantidad: 2, modo_consumo: 'por_unidad' }),
      expect.objectContaining({ insumo: 'Yeso', cantidad: 50, modo_consumo: 'fijo' }),
    ]);

    // Act: una orden de 3 coronas pasa a modelado
    const cliente = (await db.query("INSERT INTO clientes (nombre, tipo) VALUES ('Dra. X', 'odontologo') RETURNING id")).rows[0].id;
    const orden = (await request(app).post('/api/ordenes').set(auth).send({ cliente_id: cliente, tipo_procedimiento_id: corona, unidades: 3 })).body;
    expect((await request(app).patch(`/api/ordenes/${orden.id}/estado`).set(auth).send({ estado: 'en_modelado' })).status).toBe(200);

    // Assert
    expect(await stock(insumos['Cerámica'])).toBe(94);
    expect(await stock(insumos['Yeso'])).toBe(950);
  });

  test('reemplaza la receta completa: lo que no se envía se quita', async () => {
    const corona = await idProcedimiento('Corona');
    await receta(corona, [{ insumo_id: insumos['Cerámica'], cantidad: 2 }, { insumo_id: insumos['Yeso'], cantidad: 50, modo_consumo: 'fijo' }]);

    const res = await receta(corona, [{ insumo_id: insumos['Resina'], cantidad: 1.5 }]);

    expect(res.body.receta.map((r) => r.insumo)).toEqual(['Resina']);
    const filas = await db.query('SELECT insumo_id FROM procedimiento_insumos WHERE tipo_procedimiento_id = $1', [corona]);
    expect(filas.rows).toEqual([{ insumo_id: insumos['Resina'] }]);
  });

  test.each([
    [[{ insumo_id: 1, cantidad: 0 }], /mayor que 0/], // valor límite: cantidad 0
    [[{ insumo_id: 1, cantidad: -2 }], /mayor que 0/],
    [[{ insumo_id: 1, cantidad: 2, modo_consumo: 'por_kilo' }], /Modo de consumo/],
    [[{ insumo_id: 'abc', cantidad: 2 }], /insumo_id/],
    ['no es una lista', /lista/],
  ])('400 con receta inválida %j y no cambia la receta anterior', async (items, mensaje) => {
    const corona = await idProcedimiento('Corona');
    await receta(corona, [{ insumo_id: insumos['Yeso'], cantidad: 50, modo_consumo: 'fijo' }]);

    const res = await receta(corona, items);

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(mensaje);
    const filas = await db.query('SELECT COUNT(*)::int AS n FROM procedimiento_insumos WHERE tipo_procedimiento_id = $1', [corona]);
    expect(filas.rows[0].n).toBe(1);
  });

  test('400 con un insumo repetido, inexistente o desactivado (todo o nada)', async () => {
    const corona = await idProcedimiento('Corona');
    expect((await receta(corona, [{ insumo_id: insumos['Yeso'], cantidad: 1 }, { insumo_id: insumos['Yeso'], cantidad: 2 }])).status).toBe(400);
    expect((await receta(corona, [{ insumo_id: insumos['Yeso'], cantidad: 1 }, { insumo_id: 9999, cantidad: 2 }])).status).toBe(400);
    await db.query('UPDATE insumos SET activo = FALSE WHERE id = $1', [insumos['Resina']]);
    expect((await receta(corona, [{ insumo_id: insumos['Resina'], cantidad: 1 }])).status).toBe(400);
    expect((await db.query('SELECT COUNT(*)::int AS n FROM procedimiento_insumos')).rows[0].n).toBe(0);
  });

  test('una receta vacía es válida (procedimiento sin consumo); 404 si el procedimiento no existe; 403 recepción', async () => {
    const corona = await idProcedimiento('Corona');
    expect((await receta(corona, [])).status).toBe(200);
    expect((await receta(9999, [])).status).toBe(404);
    const r = await request(app).put(`/api/procedimientos/${corona}/receta`).set(authRecepcion).send({ receta: [] });
    expect(r.status).toBe(403);
  });
});

describe('PUT /api/inventario/:id (editar insumo)', () => {
  const editar = (id, cuerpo, h = auth) => request(app).put(`/api/inventario/${id}`).set(h).send(cuerpo);
  const alertaAbierta = async (id) =>
    (await db.query('SELECT COUNT(*)::int AS n FROM alertas_stock WHERE insumo_id = $1 AND abierta', [id])).rows[0].n === 1;

  test('cambia nombre, unidad y mínimo; subir el mínimo por encima del stock abre la alerta y bajarlo la cierra', async () => {
    const yeso = insumos['Yeso']; // stock 1000

    const res = await editar(yeso, { nombre: 'Yeso tipo IV', stock_minimo: 1000 }); // valor límite: igual al stock
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ nombre: 'Yeso tipo IV', unidad: 'g' });
    expect(await alertaAbierta(yeso)).toBe(true);

    await editar(yeso, { stock_minimo: 999 });
    expect(await alertaAbierta(yeso)).toBe(false);
  });

  test('400 si intenta cambiar el stock directamente o con un mínimo negativo; 409 nombre repetido; 404; 403', async () => {
    expect((await editar(insumos['Yeso'], { stock_actual: 5 })).status).toBe(400);
    expect((await editar(insumos['Yeso'], { stock_minimo: -1 })).status).toBe(400);
    expect((await editar(insumos['Yeso'], { nombre: 'Cerámica' })).status).toBe(409);
    expect((await editar(9999, { nombre: 'X' })).status).toBe(404);
    expect((await editar(insumos['Yeso'], { nombre: 'X' }, authRecepcion)).status).toBe(403);
    expect(await stock(insumos['Yeso'])).toBe(1000);
  });

  test('desactivar: 409 si está en una receta; si no, se oculta del listado y se puede reactivar', async () => {
    const corona = await idProcedimiento('Corona');
    await receta(corona, [{ insumo_id: insumos['Yeso'], cantidad: 50, modo_consumo: 'fijo' }]);

    const bloqueado = await editar(insumos['Yeso'], { activo: false });
    expect(bloqueado.status).toBe(409);
    expect(bloqueado.body.error).toMatch(/receta de Corona/);

    expect((await editar(insumos['Resina'], { activo: false })).status).toBe(200);
    const visibles = await request(app).get('/api/inventario').set(auth);
    expect(visibles.body.map((i) => i.nombre)).not.toContain('Resina');
    const todos = await request(app).get('/api/inventario?incluirInactivos=true').set(auth);
    expect(todos.body.map((i) => i.nombre)).toContain('Resina');

    expect((await editar(insumos['Resina'], { activo: true })).status).toBe(200);
  });
});
