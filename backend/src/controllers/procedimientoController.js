module.exports = (proc) => ({
  listar: async (req, res, next) => {
    try { res.json(await proc.listar()); } catch (e) { next(e); }
  },
  crear: async (req, res, next) => {
    try { res.status(201).json(await proc.crear(req.body)); } catch (e) { next(e); }
  },
  actualizar: async (req, res, next) => {
    try { res.json(await proc.actualizar(req.params.id, req.body)); } catch (e) { next(e); }
  },
  guardarReceta: async (req, res, next) => {
    try { res.json(await proc.guardarReceta(req.params.id, (req.body || {}).receta)); } catch (e) { next(e); }
  },
});
