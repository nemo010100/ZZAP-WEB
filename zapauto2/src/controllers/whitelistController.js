/**
 * src/controllers/whitelistController.js
 * CRUD completo da whitelist de números autorizados
 */
const { db } = require('../config/database');

function listar(req, res) {
  const numeros = db.prepare('SELECT * FROM whitelist ORDER BY criado_em DESC').all();
  const ativos  = numeros.filter(n => n.ativo).length;
  res.render('whitelist', {
    titulo: 'Números Autorizados — ZapAuto',
    numeros, ativos,
    mensagem: req.query.msg  || null,
    erro:     req.query.erro || null
  });
}

function adicionar(req, res) {
  try {
    let { numero, nome } = req.body;
    // Limpa o número (mantém só dígitos)
    numero = numero.replace(/\D/g, '');
    if (!numero || numero.length < 10) {
      return res.redirect('/whitelist?erro=Número inválido. Use formato: 5511999999999');
    }
    db.prepare('INSERT OR IGNORE INTO whitelist (numero, nome) VALUES (?, ?)').run(numero, nome || '');
    res.redirect('/whitelist?msg=Número adicionado com sucesso!');
  } catch (e) {
    res.redirect('/whitelist?erro=Erro: ' + e.message);
  }
}

function toggle(req, res) {
  try {
    db.prepare('UPDATE whitelist SET ativo = CASE WHEN ativo=1 THEN 0 ELSE 1 END WHERE id=?').run(req.params.id);
    res.json({ sucesso: true });
  } catch (e) {
    res.json({ sucesso: false, erro: e.message });
  }
}

function excluir(req, res) {
  db.prepare('DELETE FROM whitelist WHERE id = ?').run(req.params.id);
  res.redirect('/whitelist?msg=Número removido.');
}

module.exports = { listar, adicionar, toggle, excluir };
