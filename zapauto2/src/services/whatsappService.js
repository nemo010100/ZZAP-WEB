/**
 * src/services/whatsappService.js
 * Serviço WhatsApp: cliente, eventos, whitelist e motor de consulta
 */

const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode        = require('qrcode');
const { db, getConfig } = require('../config/database');
const queueService  = require('./queueService');
const planilha      = require('./planilhaService');

// ── Estado interno ────────────────────────────────────────────────────────────
let clienteWA      = null;
let statusAtual    = 'desconectado';
let qrCodeBase64   = null;
let numeroConectado= null;
const sseClientes  = [];

// Contadores diários (resetam à meia-noite)
const stats = { mensagensHoje: 0, respostasHoje: 0, ultimoReset: new Date().toDateString() };

// ─────────────────────────────────────────────────────────────────────────────
// UTILITÁRIOS INTERNOS
// ─────────────────────────────────────────────────────────────────────────────

function resetarStatsDiario() {
  const hoje = new Date().toDateString();
  if (stats.ultimoReset !== hoje) {
    stats.mensagensHoje = stats.respostasHoje = 0;
    stats.ultimoReset   = hoje;
  }
}

function registrarLog(nivel, mensagem) {
  try {
    db.prepare('INSERT INTO logs (nivel, mensagem) VALUES (?, ?)').run(nivel, mensagem);
    db.prepare('DELETE FROM logs WHERE id NOT IN (SELECT id FROM logs ORDER BY id DESC LIMIT 1000)').run();
    enviarSSE(JSON.stringify({ tipo: 'log', nivel, mensagem, hora: new Date().toLocaleTimeString('pt-BR') }));
    console.log(`[${nivel.toUpperCase()}] ${mensagem}`);
  } catch (e) { console.error('Erro log:', e.message); }
}

function enviarSSE(dados) {
  const msg = `data: ${dados}\n\n`;
  for (let i = sseClientes.length - 1; i >= 0; i--) {
    try { sseClientes[i].write(msg); }
    catch { sseClientes.splice(i, 1); }
  }
}

function atualizarStatus(novo) {
  statusAtual = novo;
  enviarSSE(JSON.stringify({ tipo: 'status', status: novo, numero: numeroConectado }));
  registrarLog('info', `Status: ${novo}`);
}

async function delayAleatorio() {
  const min = parseInt(getConfig('delay_min') || '2') * 1000;
  const max = parseInt(getConfig('delay_max') || '5') * 1000;
  const ms  = Math.floor(Math.random() * (max - min + 1)) + min;
  return new Promise(r => setTimeout(r, ms));
}

function salvarMensagem(numero, nome, texto, tipo, tipoConsulta) {
  try {
    db.prepare(`
      INSERT INTO mensagens (numero, nome_contato, texto, tipo, tipo_consulta)
      VALUES (?, ?, ?, ?, ?)
    `).run(numero, nome, texto, tipo, tipoConsulta);
    db.prepare('DELETE FROM mensagens WHERE id NOT IN (SELECT id FROM mensagens ORDER BY id DESC LIMIT 500)').run();
  } catch (e) { console.error('Erro salvarMensagem:', e.message); }
}

// ─────────────────────────────────────────────────────────────────────────────
// WHITELIST
// ─────────────────────────────────────────────────────────────────────────────

function numeroEstaAutorizado(numero) {
  // Remove não-dígitos para padronizar
  const num = numero.replace(/\D/g, '');
  const row = db.prepare('SELECT id FROM whitelist WHERE numero = ? AND ativo = 1').get(num);
  return !!row;
}

// ─────────────────────────────────────────────────────────────────────────────
// FORMATAÇÃO DAS RESPOSTAS
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Monta a resposta para consulta de OP
 */
function formatarRespostaOP(resultado) {
  const exibirOk      = getConfig('exibir_materiais_ok') === '1';
  const exibirPedido  = getConfig('exibir_pedido_compra') !== '0';
  const exibirPrevisao= getConfig('exibir_previsao')     !== '0';
  const exibirEstoque = getConfig('exibir_estoque')      !== '0';

  if (!resultado.encontrada) {
    return `❌ *OP ${resultado.op}* não encontrada na planilha.\n\nVerifique o código e tente novamente.`;
  }

  const sep = '─'.repeat(28);

  if (resultado.materiaisEmFalta.length === 0) {
    let msg = `${sep}\n✅ *OP ${resultado.op}*\n`;
    msg += `Todos os materiais estão disponíveis!\n`;
    msg += `✔️ ${resultado.totalMateriais} material(is) verificado(s).\n${sep}`;
    return msg;
  }

  let msg = `${sep}\n⚠️ *OP ${resultado.op}* — Materiais em falta:\n\n`;

  const emojisNum = ['1️⃣','2️⃣','3️⃣','4️⃣','5️⃣','6️⃣','7️⃣','8️⃣','9️⃣','🔟'];

  resultado.materiaisEmFalta.forEach((mat, i) => {
    const emoji = emojisNum[i] || `${i + 1}.`;
    msg += `${emoji} *${mat.codigo_material}*\n`;
    msg += `   ${mat.descricao || '—'}\n`;
    msg += `   📦 Falta: *${planilha.formatarNum(mat.qtd_falta)}* un.\n`;
    if (exibirEstoque)  msg += `   📊 Estoque: ${planilha.formatarNum(mat.estoque_atual)} un.\n`;
    if (exibirPedido)   msg += `   🛒 Pedido: ${planilha.formatarNum(mat.qtd_pedido_compra)} un.\n`;
    if (exibirPrevisao) msg += `   📅 Previsão: ${planilha.formatarData(mat.data_pedido_compra)}\n`;
    msg += '\n';
  });

  msg += `⚠️ Total em falta: *${resultado.materiaisEmFalta.length}* material(is)\n`;

  // Materiais OK (se configurado para exibir)
  if (exibirOk && resultado.materiaisOk.length > 0) {
    msg += `\n✅ Disponíveis: ${resultado.materiaisOk.length}\n`;
    resultado.materiaisOk.forEach(m => {
      msg += `   • ${m.codigo_material} — ${planilha.formatarNum(m.qtd_disponivel)} un.\n`;
    });
  }

  msg += sep;
  return msg;
}

/**
 * Monta a resposta para consulta de material
 */
function formatarRespostaMaterial(resultado) {
  const exibirEstoque  = getConfig('exibir_estoque')       !== '0';
  const exibirPedido   = getConfig('exibir_pedido_compra') !== '0';
  const exibirPrevisao = getConfig('exibir_previsao')      !== '0';
  const exibirOPs      = getConfig('exibir_ops_material')  !== '0';
  const maxOPs         = parseInt(getConfig('max_ops_por_material') || '10');

  if (!resultado.encontrado) {
    return `❌ Material *${resultado.codigo}* não encontrado na planilha.\n\nVerifique o código e tente novamente.`;
  }

  const sep = '─'.repeat(28);
  let msg = `${sep}\n`;
  msg += `📦 *Material: ${resultado.codigo_material}*\n`;
  msg += `📋 ${resultado.descricao || '—'}\n\n`;

  if (exibirEstoque)  msg += `📊 Estoque atual: *${planilha.formatarNum(resultado.estoque_atual)}* un.\n`;
  if (exibirPedido)   msg += `🛒 Pedido de compra: *${planilha.formatarNum(resultado.qtd_pedido_compra)}* un.\n`;
  if (exibirPrevisao) msg += `📅 Previsão de chegada: *${planilha.formatarData(resultado.data_pedido_compra)}*\n`;

  if (exibirOPs && resultado.ops && resultado.ops.length > 0) {
    msg += `\n🏭 OPs que utilizam este material (${resultado.total_ops} no total):\n`;
    resultado.ops.slice(0, maxOPs).forEach(op => {
      msg += `• OP *${op.codigo_op}* — Empenho: ${planilha.formatarNum(op.empenho)} — Data: ${planilha.formatarData(op.data_plano)}\n`;
    });
    if (resultado.total_ops > maxOPs) {
      msg += `  _...e mais ${resultado.total_ops - maxOPs} OP(s)_\n`;
    }
  }

  msg += sep;
  return msg;
}

// ─────────────────────────────────────────────────────────────────────────────
// PROCESSAMENTO DE MENSAGEM
// ─────────────────────────────────────────────────────────────────────────────

async function processarMensagem(msg) {
  try {
    resetarStatsDiario();

    const chat    = await msg.getChat();
    const contato = await msg.getContact();
    const numero  = msg.from.replace('@c.us', '').replace('@g.us', '');
    const nome    = contato.pushname || contato.name || numero;
    const texto   = (msg.body || '').trim();

    // ── 1. Verifica whitelist ──────────────────────────────────────────────────
    if (!numeroEstaAutorizado(numero)) {
      registrarLog('aviso', `⛔ Número não autorizado: ${numero} — mensagem ignorada`);
      return;
    }

    // ── 2. Marca como lida ────────────────────────────────────────────────────
    await chat.sendSeen().catch(() => {});

    stats.mensagensHoje++;
    registrarLog('info', `📨 [${nome}] ${numero}: "${texto.substring(0, 60)}"`);

    // ── 3. Verifica se planilha está carregada ────────────────────────────────
    if (!planilha.estaCarregada()) {
      const aviso = '⚠️ Sistema em manutenção. Tente novamente em alguns minutos.';
      queueService.adicionarNaFila(async () => {
        await delayAleatorio();
        await clienteWA.sendMessage(msg.from, aviso);
      });
      salvarMensagem(numero, nome, texto, 'recebida', 'manutencao');
      return;
    }

    // ── 4. Detecta tipo de consulta ───────────────────────────────────────────
    const { tipo, codigo } = planilha.detectarTipoConsulta(texto);
    registrarLog('info', `🔍 Tipo detectado: ${tipo} | Código: ${codigo}`);

    let resposta = '';
    let tipoConsulta = tipo;

    if (tipo === 'op') {
      const maxOPs = parseInt(getConfig('max_ops_por_material') || '10');
      const resultado = planilha.consultarPorOP(codigo);
      resposta = formatarRespostaOP(resultado);

    } else if (tipo === 'material') {
      const maxOPs = parseInt(getConfig('max_ops_por_material') || '10');
      const resultado = planilha.consultarPorMaterial(codigo, maxOPs);
      resposta = formatarRespostaMaterial(resultado);

    } else if (tipo === 'op_nao_encontrada') {
      resposta = `❌ *OP ${codigo}* não encontrada na planilha.\n\nVerifique o código e tente novamente.`;

    } else {
      // Mensagem de ajuda
      resposta = getConfig('msg_ajuda') || '❓ Envie um código de OP ou de material para consultar.';
    }

    // ── 5. Envia resposta via fila ────────────────────────────────────────────
    const respostaFinal = resposta;
    queueService.adicionarNaFila(async () => {
      try {
        await delayAleatorio();
        await clienteWA.sendMessage(msg.from, respostaFinal);
        stats.respostasHoje++;
        registrarLog('sucesso', `✉️ Resposta enviada para ${nome} [${tipo}]`);
        salvarMensagem(numero, nome, respostaFinal, 'enviada', tipoConsulta);
        enviarSSE(JSON.stringify({ tipo: 'resposta_enviada', stats: obterStats() }));
      } catch (erroEnvio) {
        registrarLog('erro', `❌ Erro ao enviar para ${numero}: ${erroEnvio.message}`);
      }
    });

    salvarMensagem(numero, nome, texto, 'recebida', tipoConsulta);
    enviarSSE(JSON.stringify({ tipo: 'nova_mensagem', numero, nome, texto: texto.substring(0, 100), hora: new Date().toLocaleTimeString('pt-BR') }));

  } catch (erro) {
    registrarLog('erro', `❌ Erro ao processar mensagem: ${erro.message}`);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// INICIALIZAÇÃO E EVENTOS DO CLIENTE
// ─────────────────────────────────────────────────────────────────────────────

function inicializar() {
  registrarLog('info', '🔄 Inicializando cliente WhatsApp...');
  atualizarStatus('inicializando');

  clienteWA = new Client({
    authStrategy: new LocalAuth({ dataPath: '.wwebjs_auth' }),
    puppeteer: {
      headless: true,
      args: [
        '--no-sandbox', '--disable-setuid-sandbox',
        '--disable-dev-shm-usage', '--disable-gpu',
        '--no-first-run', '--no-zygote'
      ]
    }
  });

  clienteWA.on('qr', async (qr) => {
    qrCodeBase64 = await qrcode.toDataURL(qr).catch(() => null);
    atualizarStatus('aguardando_qr');
    enviarSSE(JSON.stringify({ tipo: 'qr', qrCode: qrCodeBase64 }));
    registrarLog('info', '📱 QR Code gerado — escaneie com seu WhatsApp');
  });

  clienteWA.on('authenticated', () => {
    qrCodeBase64 = null;
    atualizarStatus('autenticado');
  });

  clienteWA.on('auth_failure', msg => {
    atualizarStatus('falha_autenticacao');
    registrarLog('erro', `❌ Falha na autenticação: ${msg}`);
  });

  clienteWA.on('ready', async () => {
    try { numeroConectado = clienteWA.info.wid.user; } catch {}
    atualizarStatus('conectado');
    registrarLog('sucesso', `✅ WhatsApp conectado! Número: +${numeroConectado}`);
  });

  clienteWA.on('message', async msg => {
    if (msg.fromMe) return;
    if (msg.from === 'status@broadcast') return;
    await processarMensagem(msg);
  });

  clienteWA.on('disconnected', reason => {
    numeroConectado = null;
    atualizarStatus('desconectado');
    registrarLog('aviso', `⚠️ Desconectado: ${reason}`);
    setTimeout(() => {
      registrarLog('info', '🔄 Tentando reconectar...');
      clienteWA.initialize().catch(e => registrarLog('erro', `Reconexão falhou: ${e.message}`));
    }, 10000);
  });

  clienteWA.on('loading_screen', (pct) => {
    if (pct % 25 === 0) registrarLog('info', `⏳ Carregando: ${pct}%`);
  });

  clienteWA.initialize().catch(e => {
    registrarLog('erro', `❌ Erro crítico: ${e.message}`);
    atualizarStatus('erro');
  });
}

async function desconectar() {
  if (clienteWA) {
    await clienteWA.destroy().catch(() => {});
    clienteWA = null; numeroConectado = null; qrCodeBase64 = null;
    atualizarStatus('desconectado');
    registrarLog('info', '🔌 Desconectado manualmente');
  }
}

async function reconectar() {
  await desconectar();
  setTimeout(() => inicializar(), 2000);
}

async function enviarMensagemManual(numero, texto) {
  if (!clienteWA || statusAtual !== 'conectado') throw new Error('WhatsApp não conectado');
  const dest = numero.replace(/\D/g, '') + '@c.us';
  return new Promise((resolve, reject) => {
    queueService.adicionarNaFila(async () => {
      try {
        await delayAleatorio();
        await clienteWA.sendMessage(dest, texto);
        registrarLog('sucesso', `✉️ Manual → ${numero}`);
        salvarMensagem(numero.replace(/\D/g, ''), numero, texto, 'enviada', 'manual');
        resolve(true);
      } catch (e) { registrarLog('erro', `❌ Erro envio manual: ${e.message}`); reject(e); }
    });
  });
}

function obterStatus() { return { status: statusAtual, numero: numeroConectado, qrCode: qrCodeBase64 }; }
function obterStats()  { resetarStatsDiario(); return { mensagensHoje: stats.mensagensHoje, respostasHoje: stats.respostasHoje }; }
function adicionarClienteSSE(res) {
  sseClientes.push(res);
  res.on('close', () => { const i = sseClientes.indexOf(res); if (i > -1) sseClientes.splice(i, 1); });
}
function setServer(server, app) {}

module.exports = { inicializar, desconectar, reconectar, enviarMensagemManual, obterStatus, obterStats, adicionarClienteSSE, setServer };
