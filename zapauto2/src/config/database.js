/**
 * src/config/database.js
 * Inicialização do banco SQLite com todas as tabelas do sistema
 */

const Database = require('better-sqlite3');
const path     = require('path');

// Abre (ou cria) o arquivo do banco na raiz do projeto
const db = new Database(path.join(__dirname, '../../database.sqlite'));

// Ativa WAL mode para melhor performance com leituras/escritas simultâneas
db.pragma('journal_mode = WAL');

function inicializar() {

  // ── Whitelist de números autorizados ────────────────────────────────────────
  db.exec(`
    CREATE TABLE IF NOT EXISTS whitelist (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      numero     TEXT NOT NULL UNIQUE,
      nome       TEXT,
      ativo      INTEGER NOT NULL DEFAULT 1,
      criado_em  DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // ── Configurações gerais do sistema ─────────────────────────────────────────
  db.exec(`
    CREATE TABLE IF NOT EXISTS config (
      chave TEXT PRIMARY KEY,
      valor TEXT NOT NULL
    )
  `);

  // Insere configurações padrão se não existirem
  const ins = db.prepare('INSERT OR IGNORE INTO config (chave, valor) VALUES (?, ?)');
  ins.run('delay_min',                '2');
  ins.run('delay_max',                '5');
  ins.run('aba_planilha',             'SD4');
  ins.run('exibir_estoque',           '1');
  ins.run('exibir_pedido_compra',     '1');
  ins.run('exibir_previsao',          '1');
  ins.run('exibir_ops_material',      '1');
  ins.run('exibir_materiais_ok',      '0');
  ins.run('max_ops_por_material',     '10');
  ins.run('msg_ajuda', [
    '🤖 *ZapAuto — Consulta de Materiais*',
    '',
    'Envie uma das opções:',
    '• *Número da OP* — ex: `123456`',
    '• *Código do material* — ex: `50.08.0383`',
    '',
    'Vou verificar automaticamente o status na planilha!'
  ].join('\n'));

  // ── Histórico de mensagens ───────────────────────────────────────────────────
  db.exec(`
    CREATE TABLE IF NOT EXISTS mensagens (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      numero         TEXT NOT NULL,
      nome_contato   TEXT,
      texto          TEXT,
      tipo           TEXT NOT NULL DEFAULT 'recebida',
      tipo_consulta  TEXT,
      recebido_em    DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // ── Logs do sistema ──────────────────────────────────────────────────────────
  db.exec(`
    CREATE TABLE IF NOT EXISTS logs (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      nivel      TEXT NOT NULL DEFAULT 'info',
      mensagem   TEXT NOT NULL,
      criado_em  DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // ── Índices para performance ─────────────────────────────────────────────────
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_whitelist_numero ON whitelist(numero);
    CREATE INDEX IF NOT EXISTS idx_mensagens_data   ON mensagens(recebido_em);
    CREATE INDEX IF NOT EXISTS idx_logs_data        ON logs(criado_em);
  `);

  console.log('✅ Tabelas verificadas/criadas');
}

// Helpers rápidos para config
function getConfig(chave) {
  const row = db.prepare('SELECT valor FROM config WHERE chave = ?').get(chave);
  return row ? row.valor : null;
}

function setConfig(chave, valor) {
  db.prepare('INSERT OR REPLACE INTO config (chave, valor) VALUES (?, ?)').run(chave, String(valor));
}

module.exports = { db, inicializar, getConfig, setConfig };
