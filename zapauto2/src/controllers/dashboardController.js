/**
 * src/controllers/dashboardController.js
 */
const { db }          = require('../config/database');
const whatsapp        = require('../services/whatsappService');
const planilha        = require('../services/planilhaService');

function exibirDashboard(req, res) {
  const statusWA = whatsapp.obterStatus();
  const statsWA  = whatsapp.obterStats();
  const statsPlani = planilha.obterEstatisticas();

  const mensagens = db.prepare(`
    SELECT * FROM mensagens ORDER BY recebido_em DESC LIMIT 50
  `).all();

  const whitelistAtivos = db.prepare('SELECT COUNT(*) as c FROM whitelist WHERE ativo = 1').get().c;

  res.render('dashboard', {
    titulo: 'Dashboard — ZapAuto',
    statusWA, statsWA, statsPlani, mensagens, whitelistAtivos
  });
}

function obterStats(req, res) {
  res.json({
    ...whatsapp.obterStatus(),
    ...whatsapp.obterStats(),
    planilha: planilha.obterEstatisticas()
  });
}

function obterMensagens(req, res) {
  const msgs = db.prepare('SELECT * FROM mensagens ORDER BY recebido_em DESC LIMIT 50').all();
  res.json(msgs);
}

module.exports = { exibirDashboard, obterStats, obterMensagens };
