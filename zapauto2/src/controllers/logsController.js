/**
 * src/controllers/logsController.js
 */
const { db } = require('../config/database');

function exibirLogs(req, res) {
  const logs = db.prepare('SELECT * FROM logs ORDER BY id DESC LIMIT 200').all().reverse();
  res.render('logs', { titulo: 'Logs — ZapAuto', logs });
}

function obterLogs(req, res) {
  const logs = db.prepare('SELECT * FROM logs ORDER BY id DESC LIMIT ?').all(parseInt(req.query.limite) || 200);
  res.json(logs.reverse());
}

function limparLogs(req, res) {
  try { db.prepare('DELETE FROM logs').run(); res.json({ sucesso: true }); }
  catch (e) { res.json({ sucesso: false }); }
}

module.exports = { exibirLogs, obterLogs, limparLogs };
