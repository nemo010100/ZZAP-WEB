/**
 * public/js/app.js — ZapAuto v2
 * Gerencia SSE, badges de status e utilitários de frontend
 */

// ── Mapeamento de status → visual ─────────────────────────────────────────────
const STATUS_MAP = {
  conectado:           { cls: 'status-conectado',    txt: '✅ Conectado',               icone: '📱', extra: '' },
  aguardando_qr:       { cls: 'status-aguardando badge-blink', txt: '📷 Escaneie o QR', icone: '📷', extra: 'badge-blink' },
  autenticado:         { cls: 'status-inicializando',txt: '🔐 Autenticado',             icone: '🔐', extra: '' },
  inicializando:       { cls: 'status-inicializando badge-blink', txt: '⏳ Inicializando...', icone: '⏳', extra: 'badge-blink' },
  desconectado:        { cls: 'status-desconectado', txt: '🔴 Desconectado',            icone: '📵', extra: '' },
  falha_autenticacao:  { cls: 'status-erro',         txt: '❌ Falha na autenticação',   icone: '❌', extra: '' },
  erro:                { cls: 'status-erro',          txt: '❌ Erro',                   icone: '❌', extra: '' },
};

// ── Atualiza todos os badges de status na página ──────────────────────────────
function atualizarBadgesStatus(status, numero) {
  const cfg = STATUS_MAP[status] || {
    cls: 'status-inicializando badge-blink',
    txt: `⏳ ${status}`,
    icone: '⏳'
  };

  // Badge na navbar
  const nb = document.getElementById('nav-status-badge');
  if (nb) {
    nb.className = `badge px-3 py-2 ${cfg.cls}`;
    nb.innerHTML = `<i class="bi bi-circle-fill me-1" style="font-size:8px"></i>${cfg.txt}`;
  }

  // Badge na tela de conexão
  const cb = document.getElementById('conn-status-badge');
  if (cb) {
    cb.className  = `badge fs-5 px-4 py-2 ${cfg.cls}`;
    cb.textContent = cfg.txt;
  }

  // Ícone tela de conexão
  const ci = document.getElementById('conn-icon');
  if (ci) ci.textContent = cfg.icone;

  // Número conectado (conexão)
  const cn = document.getElementById('conn-numero');
  if (cn) cn.textContent = numero ? `📞 +${numero}` : '';

  // Dashboard
  const di = document.getElementById('dash-icon');
  if (di) di.textContent = cfg.icone;
  const db2 = document.getElementById('dash-status-badge');
  if (db2) { db2.className = `badge fs-6 ${cfg.cls}`; db2.textContent = cfg.txt; }
  const dn = document.getElementById('dash-numero');
  if (dn) dn.textContent = numero ? `+${numero}` : '';

  // Botões da tela de conexão
  const btnDesc = document.getElementById('btn-desconectar');
  const btnRecon = document.getElementById('btn-reconectar');
  const spin    = document.getElementById('loading-spinner');

  if (status === 'conectado') {
    btnDesc?.classList.remove('d-none');
    btnRecon?.classList.add('d-none');
    spin?.classList.add('d-none');
  } else if (['inicializando', 'autenticado'].includes(status)) {
    btnDesc?.classList.add('d-none');
    btnRecon?.classList.add('d-none');
    spin?.classList.remove('d-none');
  } else {
    btnDesc?.classList.add('d-none');
    btnRecon?.classList.remove('d-none');
    spin?.classList.add('d-none');
  }
}

// ── SSE — Server-Sent Events ──────────────────────────────────────────────────
let sseConn         = null;
let sseReconectando = false;

function iniciarSSE() {
  if (sseConn) sseConn.close();
  sseConn = new EventSource('/events');

  sseConn.onopen = () => {
    sseReconectando = false;
    const ind = document.getElementById('sse-indicator');
    if (ind) { ind.innerHTML = '<i class="bi bi-wifi me-1"></i>Live'; ind.className = 'ms-auto badge bg-success'; }
  };

  sseConn.onmessage = e => {
    try { processarEvento(JSON.parse(e.data)); }
    catch (err) { console.error('[SSE] parse error:', err); }
  };

  sseConn.onerror = () => {
    const ind = document.getElementById('sse-indicator');
    if (ind) { ind.innerHTML = '<i class="bi bi-wifi-off me-1"></i>Offline'; ind.className = 'ms-auto badge bg-danger'; }
    if (!sseReconectando) {
      sseReconectando = true;
      setTimeout(() => iniciarSSE(), 5000);
    }
  };
}

function processarEvento(d) {
  switch (d.tipo) {
    case 'status':
      atualizarBadgesStatus(d.status, d.numero);
      break;

    case 'qr':
      if (window.onQrCode) {
        window.onQrCode(d.qrCode);
      } else {
        const img = document.getElementById('qr-image');
        if (img) {
          img.src = d.qrCode;
          document.getElementById('qr-container')?.classList.remove('d-none');
          document.getElementById('loading-spinner')?.classList.add('d-none');
        }
      }
      break;

    case 'log':
      if (window.onLogRecebido) window.onLogRecebido(d.nivel, d.mensagem, d.hora);
      break;

    case 'nova_mensagem':
      if (window.onNovaMensagem) window.onNovaMensagem(d);
      break;

    case 'resposta_enviada':
      if (window.onRespostaEnviada) window.onRespostaEnviada(d);
      break;

    case 'ping':
      break; // Heartbeat — ignora
  }
}

// ── Verifica status inicial ao carregar ───────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  fetch('/whatsapp/status')
    .then(r => r.json())
    .then(d => atualizarBadgesStatus(d.status, d.numero))
    .catch(() => {});
});
