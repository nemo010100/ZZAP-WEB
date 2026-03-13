# 🤖 ZapAuto v2 — Consulta de Materiais & OPs via WhatsApp

Sistema de automação WhatsApp que consulta uma planilha Excel (.xlsx) e responde automaticamente sobre **estoque de materiais** e **Ordens de Produção (OPs)**.

---

## 🚀 Instalação em 5 minutos

### Pré-requisitos
- Node.js v18+ → https://nodejs.org
- Google Chrome instalado
- Ubuntu: `sudo apt-get install -y google-chrome-stable`

### Passos

```bash
# 1. Entre na pasta do projeto
cd zapauto2

# 2. Instale as dependências (~150MB, Chromium incluído)
npm install

# 3. Inicie o servidor
npm run dev

# 4. Acesse o painel
# http://localhost:3000
# Login: admin / admin123
```

---

## 📋 Como usar

### 1. Conectar WhatsApp
- Acesse **Conexão** no menu
- Escaneie o QR Code com seu celular
- Sessão é salva automaticamente (não precisa escanear novamente)

### 2. Carregar a Planilha
- Acesse **Planilha** no menu
- Faça upload do arquivo `Analise Material 12.03.xlsx`
- Informe o nome da aba: `SD4`
- Clique em **Enviar e Carregar**
- Verifique o preview e as estatísticas

### 3. Autorizar Números
- Acesse **Autorizados** no menu
- Adicione os números que podem consultar o bot
- Formato: `5511999999999` (sem + ou espaços)
- **APENAS esses números receberão respostas!**

### 4. Testar
- Na tela **Planilha**, use a ferramenta **Testar Consulta**
- Digite um código de OP ou material
- Veja o resultado que seria enviado no WhatsApp

---

## 📊 Mapeamento da Planilha (aba SD4)

| Coluna | Campo | Descrição |
|--------|-------|-----------|
| B | código do material | Código identificador |
| D | descrição | Nome completo do material |
| F | código da OP | Número da Ordem de Produção |
| G | qtd. empenho | Quantidade necessária na OP |
| H | data do plano | Data prevista da OP |
| K | setor/status | Usado para filtro de exclusão |
| N | estoque atual | Quantidade em estoque |
| O | qtd. pedido compra | Quantidade do pedido em aberto |
| P | data pedido compra | Previsão de chegada do pedido |

### Setores ignorados automaticamente (coluna K):
`COMERCIAL` · `EXPEDIÇÃO` · `FINALIZADA` · `QUALIDADE` · `LOGISTICA` · `#N/D`

---

## 💬 Como o bot responde

### Consulta por OP (ex: usuário envia `789456`)
```
────────────────────────────────
⚠️ *OP 789456* — Materiais em falta:

1️⃣ *50.08.0383* — BLOCO DE CONTATOS ZB2...
   📦 Falta: 6 unidades
   📊 Estoque: 11 un.
   🛒 Pedido: 20 un.
   📅 Previsão: 15/04/2026

Total em falta: 1 material(is)
────────────────────────────────
```

### Consulta por Material (ex: usuário envia `50.08.0383`)
```
────────────────────────────────
📦 *Material: 50.08.0383*
📋 BLOCO DE CONTATOS ZB2 BE 101 NA JNG...

📊 Estoque atual: *11* un.
🛒 Pedido de compra: *20* un.
📅 Previsão de chegada: *15/04/2026*

🏭 OPs que utilizam este material (3 no total):
• OP *111111* — Empenho: 5 — Data: 16/03/2026
• OP *222222* — Empenho: 4 — Data: 23/03/2026
• OP *789456* — Empenho: 8 — Data: 30/03/2026
────────────────────────────────
```

---

## ⚙️ Configurações Disponíveis (tela Planilha)

| Configuração | Padrão | Descrição |
|---|---|---|
| Mostrar estoque atual | ✅ | Inclui quantidade em estoque |
| Mostrar pedido de compra | ✅ | Inclui qtd. do pedido |
| Mostrar previsão de chegada | ✅ | Inclui data do pedido |
| Listar OPs por material | ✅ | Mostra OPs ao consultar material |
| Incluir materiais disponíveis | ❌ | Mostra também o que não falta |
| Máx. OPs por material | 10 | Limite de OPs listadas |
| Delay mínimo (s) | 2 | Anti-ban: delay mínimo |
| Delay máximo (s) | 5 | Anti-ban: delay máximo |

---

## 🏗️ Estrutura do Projeto

```
zapauto2/
├── app.js                              ← Entrada da aplicação
├── package.json
├── src/
│   ├── config/database.js              ← SQLite (whitelist, config, logs, msgs)
│   ├── services/
│   │   ├── planilhaService.js          ← Core: leitura Excel + lógica de consulta
│   │   ├── whatsappService.js          ← Cliente WA + whitelist + motor de resposta
│   │   └── queueService.js             ← Fila anti-flood
│   ├── controllers/
│   │   ├── authController.js
│   │   ├── dashboardController.js
│   │   ├── whatsappController.js
│   │   ├── whitelistController.js      ← CRUD números autorizados
│   │   ├── planilhaController.js       ← Upload, recarregar, testar
│   │   └── logsController.js
│   ├── middleware/authMiddleware.js
│   └── routes/index.js
├── views/
│   ├── partials/header.ejs
│   ├── login.ejs
│   ├── dashboard.ejs
│   ├── connection.ejs
│   ├── whitelist.ejs                   ← Números autorizados
│   ├── planilha.ejs                    ← Planilha + config + teste
│   ├── send.ejs
│   └── logs.ejs
├── public/
│   ├── css/style.css
│   └── js/app.js
└── uploads/
    └── planilha_atual.xlsx             ← Salvo após upload
```

---

## ⚠️ Aviso de Segurança

- Mude `admin123` em `src/controllers/authController.js` antes de usar em produção
- Não exponha a porta 3000 sem HTTPS em ambiente externo
- A pasta `.wwebjs_auth/` contém sua sessão WhatsApp — proteja-a
- Use com moderação para evitar banimento do número pelo WhatsApp

---

ZapAuto v2.0 — Sistema de Consulta de Materiais & OPs
