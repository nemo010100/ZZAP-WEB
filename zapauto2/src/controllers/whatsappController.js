/**
 * src/controllers/whatsappController.js
 */
const wa = require('../services/whatsappService');

function exibirConexao(req, res) {
  res.render('connection', { titulo: 'Conexão WhatsApp — ZapAuto', status: wa.obterStatus() });
}

async function desconectar(req, res) {
  try { await wa.desconectar(); res.json({ sucesso: true }); }
  catch (e) { res.json({ sucesso: false, mensagem: e.message }); }
}

async function reconectar(req, res) {
  try { await wa.reconectar(); res.json({ sucesso: true }); }
  catch (e) { res.json({ sucesso: false, mensagem: e.message }); }
}

function obterStatus(req, res) { res.json(wa.obterStatus()); }

function streamEventos(req, res) {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();
  const status = wa.obterStatus();
  res.write(`data: ${JSON.stringify({ tipo: 'status', ...status })}\n\n`);
  wa.adicionarClienteSSE(res);
  const hb = setInterval(() => { try { res.write(`data: ${JSON.stringify({ tipo: 'ping' })}\n\n`); } catch { clearInterval(hb); } }, 30000);
  req.on('close', () => clearInterval(hb));
}

function exibirEnvio(req, res) {
  res.render('send', { titulo: 'Envio Manual — ZapAuto', status: wa.obterStatus(), mensagem: null, erro: null });
}

async function enviarMensagem(req, res) {
  const { numero, mensagem } = req.body;
  if (!numero || !mensagem) {
    return res.render('send', { titulo: 'Envio Manual', status: wa.obterStatus(), mensagem: null, erro: 'Preencha todos os campos' });
  }
  try {
    await wa.enviarMensagemManual(numero, mensagem);
    res.render('send', { titulo: 'Envio Manual', status: wa.obterStatus(), mensagem: `Enviado para ${numero}!`, erro: null });
  } catch (e) {
    res.render('send', { titulo: 'Envio Manual', status: wa.obterStatus(), mensagem: null, erro: e.message });
  }
}

module.exports = { exibirConexao, desconectar, reconectar, obterStatus, streamEventos, exibirEnvio, enviarMensagem };
