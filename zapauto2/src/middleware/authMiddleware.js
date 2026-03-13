/**
 * src/middleware/authMiddleware.js
 * Protege rotas do painel — redireciona para login se não autenticado
 */
function autenticado(req, res, next) {
  if (req.session && req.session.user) return next();
  res.redirect('/login');
}
module.exports = { autenticado };
