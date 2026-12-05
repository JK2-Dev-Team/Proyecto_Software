module.exports = (portal) => {
  const h = (fn, status = 200) => async (req, res, next) => {
    try { res.status(status).json(await fn(req)); } catch (e) { next(e); }
  };
  return {
    perfil: h((req) => portal.perfil(req.user)),
    misCitas: h((req) => portal.misCitas(req.user)),
    solicitarCita: h((req) => portal.solicitarCita(req.user, req.body), 201),
    cancelarCita: h((req) => portal.cancelarCita(req.user, req.params.id)),
    misOrdenes: h((req) => portal.misOrdenes(req.user)),
    procedimientos: h(() => portal.procedimientos()),
    misSolicitudes: h((req) => portal.misSolicitudes(req.user)),
    solicitarTrabajo: h((req) => portal.solicitarTrabajo(req.user, req.body), 201),
  };
};
