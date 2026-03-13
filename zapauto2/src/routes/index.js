/**
 * src/routes/index.js — Todas as rotas do sistema
 */
const express   = require('express');
const router    = express.Router();
const { autenticado } = require('../middleware/authMiddleware');

const auth      = require('../controllers/authController');
const dash      = require('../controllers/dashboardController');
const wa        = require('../controllers/whatsappController');
const wl        = require('../controllers/whitelistController');
const pl        = require('../controllers/planilhaController');
const logs      = require('../controllers/logsController');

// ── Públicas ──────────────────────────────────────────────────────────────────
router.get('/',        (req, res) => res.redirect(req.session.user ? '/dashboard' : '/login'));
router.get('/login',   auth.exibirLogin);
router.post('/login',  auth.processarLogin);
router.get('/logout',  auth.logout);
router.get('/events',  autenticado, wa.streamEventos);

// ── Dashboard ─────────────────────────────────────────────────────────────────
router.get('/dashboard', autenticado, dash.exibirDashboard);

// ── Conexão WhatsApp ──────────────────────────────────────────────────────────
router.get('/conexao',              autenticado, wa.exibirConexao);
router.post('/whatsapp/desconectar',autenticado, wa.desconectar);
router.post('/whatsapp/reconectar', autenticado, wa.reconectar);
router.get('/whatsapp/status',      autenticado, wa.obterStatus);

// ── Whitelist ─────────────────────────────────────────────────────────────────
router.get('/whitelist',                autenticado, wl.listar);
router.post('/whitelist/adicionar',     autenticado, wl.adicionar);
router.post('/whitelist/toggle/:id',    autenticado, wl.toggle);
router.post('/whitelist/excluir/:id',   autenticado, wl.excluir);

// ── Planilha ──────────────────────────────────────────────────────────────────
router.get('/planilha',                 autenticado, pl.exibirPlanilha);
router.post('/planilha/upload',         autenticado, pl.fazerUpload);
router.post('/planilha/recarregar',     autenticado, pl.recarregar);
router.post('/planilha/testar',         autenticado, pl.testarConsulta);
router.post('/configuracoes/salvar',    autenticado, pl.salvarConfiguracoes);

// ── Envio Manual ──────────────────────────────────────────────────────────────
router.get('/enviar',  autenticado, wa.exibirEnvio);
router.post('/enviar', autenticado, wa.enviarMensagem);

// ── Logs ──────────────────────────────────────────────────────────────────────
router.get('/logs',         autenticado, logs.exibirLogs);
router.post('/logs/limpar', autenticado, logs.limparLogs);

// ── APIs JSON ─────────────────────────────────────────────────────────────────
router.get('/api/stats',         autenticado, dash.obterStats);
router.get('/api/mensagens',     autenticado, dash.obterMensagens);
router.get('/api/logs',          autenticado, logs.obterLogs);
router.get('/api/planilha/stats',autenticado, pl.obterStats);

module.exports = router;
