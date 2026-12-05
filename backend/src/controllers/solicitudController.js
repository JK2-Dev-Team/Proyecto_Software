module.exports = (solicitudes) => ({
  listar: async (req, res, next) => {
    try { res.json(await solicitudes.listar({ estado: req.query.estado })); } catch (e) { next(e); }
  },
  pendientes: async (req, res, next) => {
    try { res.json({ pendientes: await solicitudes.contarPendientes() }); } catch (e) { next(e); }
  },
  aceptar: async (req, res, next) => {
    try { res.json(await solicitudes.aceptar(req.params.id, req.user)); } catch (e) { next(e); }
  },
  rechazar: async (req, res, next) => {
    try { res.json(await solicitudes.rechazar(req.params.id, (req.body || {}).motivo, req.user)); } catch (e) { next(e); }
  },
});
