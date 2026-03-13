/**
 * ZapAuto v2.0 — Sistema de Consulta de Materiais e OPs via WhatsApp
 * Arquivo principal da aplicação
 */

const express    = require('express');
const session    = require('express-session');
const path       = require('path');
const fs         = require('fs');
const SQLiteStore = require('connect-sqlite3')(session);

const database        = require('./src/config/database');
const routes          = require('./src/routes/index');
const whatsappService = require('./src/services/whatsappService');
const planilhaService = require('./src/services/planilhaService');

const app  = express();
const PORT = process.env.PORT || 3000;

// ── Cria pasta uploads se não existir ─────────────────────────────────────────
const pastaUploads = path.join(__dirname, 'uploads');
if (!fs.existsSync(pastaUploads)) fs.mkdirSync(pastaUploads, { recursive: true });

// ── Motor de templates ────────────────────────────────────────────────────────
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// ── Arquivos estáticos ────────────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, 'public')));

// ── Parse de corpo ────────────────────────────────────────────────────────────
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// ── Sessão ────────────────────────────────────────────────────────────────────
app.use(session({
  store: new SQLiteStore({ db: 'sessions.sqlite', dir: './' }),
  secret: 'zapauto-v2-secret-2024',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 24 * 60 * 60 * 1000 }
}));

// ── Disponibiliza usuário para todas as views ─────────────────────────────────
app.use((req, res, next) => {
  res.locals.user = req.session.user || null;
  next();
});

// ── Rotas ─────────────────────────────────────────────────────────────────────
app.use('/', routes);

// ── Inicialização ─────────────────────────────────────────────────────────────
async function iniciar() {
  try {
    // 1. Banco de dados
    database.inicializar();
    console.log('✅ Banco de dados inicializado');

    // 2. Tenta carregar planilha existente na inicialização
    await planilhaService.tentarCarregarAoIniciar();

    // 3. Servidor HTTP
    const server = app.listen(PORT, () => {
      console.log(`🚀 ZapAuto v2 rodando em http://localhost:${PORT}`);
      console.log(`🔑 Login: admin / admin123`);
    });

    // 4. WhatsApp (passa servidor para SSE)
    whatsappService.setServer(server, app);
    whatsappService.inicializar();

  } catch (erro) {
    console.error('❌ Erro crítico ao iniciar:', erro);
    process.exit(1);
  }
}

iniciar();
