const express = require('express');
const { authenticate, authorize } = require('../middlewares/auth');
const db = require('../db/connection');
const citas = require('../services/citas.service');
const { ordenes, solicitudes } = require('./ordenesInventario.routes');
const { createPortalService } = require('../services/portalService');

const pc = require('../controllers/portalController')(createPortalService({ db, citas, solicitudes }));
const sc = require('../controllers/solicitudController')(solicitudes);

const router = express.Router();
const soloCliente = [authenticate, authorize('cliente')];
const personal = [authenticate, authorize('admin', 'recepcionista')];

// Portal: cada cliente ve y gestiona solo lo suyo.
router.get('/portal/perfil', soloCliente, pc.perfil);
router.get('/portal/citas', soloCliente, pc.misCitas);
router.post('/portal/citas', soloCliente, pc.solicitarCita);
router.patch('/portal/citas/:id/cancelar', soloCliente, pc.cancelarCita);
router.get('/portal/ordenes', soloCliente, pc.misOrdenes);
router.get('/portal/procedimientos', soloCliente, pc.procedimientos);
router.get('/portal/solicitudes', soloCliente, pc.misSolicitudes);
router.post('/portal/solicitudes', soloCliente, pc.solicitarTrabajo);

// Personal del laboratorio: atiende las solicitudes de trabajo.
router.get('/solicitudes', personal, sc.listar);
router.get('/solicitudes/pendientes', personal, sc.pendientes);
router.post('/solicitudes/:id/aceptar', personal, sc.aceptar);
router.post('/solicitudes/:id/rechazar', personal, sc.rechazar);

module.exports = router;
