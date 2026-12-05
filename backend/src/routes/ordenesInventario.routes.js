const express = require('express');
const { authenticate, authorize } = require('../middlewares/auth');
const db = require('../db/connection');
const { StockSubject, AlertaStockBajoObserver } = require('../patterns/stockSubject');
const { createInventarioService } = require('../services/inventarioService');
const { createOrdenService } = require('../services/ordenService');
const { createProcedimientoService } = require('../services/procedimientoService');
const { createSolicitudService } = require('../services/solicitudService');

const subject = new StockSubject();
subject.subscribe(new AlertaStockBajoObserver(db));

const inventario = createInventarioService({ db, subject });
const ordenes = createOrdenService({ db, inventario, subject });
const solicitudes = createSolicitudService({ db, ordenes });
const oc = require('../controllers/ordenController')(ordenes);
const ic = require('../controllers/inventarioController')(inventario);
const pc = require('../controllers/procedimientoController')(createProcedimientoService({ db }));

const router = express.Router();

// authenticate va en cada ruta (no con router.use) para que las rutas
// inexistentes sigan llegando al manejador 404 de la app.
router.post('/ordenes', authenticate, oc.crear);
router.get('/ordenes', authenticate, oc.listar);
router.get('/ordenes/:id', authenticate, oc.obtener);
router.patch('/ordenes/:id/estado', authenticate, oc.cambiarEstado);

// Procedimientos y sus recetas: todos los ven (para crear órdenes); solo el administrador los cambia.
router.get('/procedimientos', authenticate, pc.listar);
router.post('/procedimientos', authenticate, authorize('admin'), pc.crear);
router.put('/procedimientos/:id', authenticate, authorize('admin'), pc.actualizar);
router.put('/procedimientos/:id/receta', authenticate, authorize('admin'), pc.guardarReceta);

router.get('/inventario', authenticate, ic.listarInsumos);
router.get('/inventario/alertas', authenticate, ic.listarAlertas);
router.post('/inventario', authenticate, authorize('admin'), ic.crearInsumo);
router.put('/inventario/:id', authenticate, authorize('admin'), ic.actualizarInsumo);
router.post('/inventario/:id/movimientos', authenticate, ic.registrarMovimiento);

module.exports = router;
// El portal usa los mismos servicios (las mismas instancias, con el mismo Observer de stock).
module.exports.ordenes = ordenes;
module.exports.solicitudes = solicitudes;