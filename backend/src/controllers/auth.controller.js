const authService = require('../services/auth.service');

async function login(req, res) {
  const resultado = await authService.login(req.body);
  res.json(resultado);
}

async function registrar(req, res) {
  const usuario = await authService.registrar(req.body);
  res.status(201).json(usuario);
}

async function registrarCliente(req, res) {
  const resultado = await authService.registrarCliente(req.body);
  res.status(201).json(resultado);
}

async function perfil(req, res) {
  const usuario = await authService.obtenerPerfil(req.user.id);
  res.json(usuario);
}

async function cambiarPassword(req, res) {
  await authService.cambiarPassword(req.user.id, req.body);
  res.status(204).end();
}

module.exports = { login, registrar, registrarCliente, perfil, cambiarPassword };
