/**
 * src/controllers/authController.js
 */
const USUARIOS = { admin: 'admin123' };

function exibirLogin(req, res) {
  if (req.session.user) return res.redirect('/dashboard');
  res.render('login', { erro: null, titulo: 'Login — ZapAuto' });
}

function processarLogin(req, res) {
  const { usuario, senha } = req.body;
  if (USUARIOS[usuario] && USUARIOS[usuario] === senha) {
    req.session.user = { usuario, nome: 'Administrador' };
    return res.redirect('/dashboard');
  }
  res.render('login', { erro: 'Usuário ou senha incorretos!', titulo: 'Login — ZapAuto' });
}

function logout(req, res) {
  req.session.destroy(() => res.redirect('/login'));
}

module.exports = { exibirLogin, processarLogin, logout };
