/**
 * src/controllers/planilhaController.js
 * Controller para gerenciar a planilha Excel (upload, recarregar, preview, teste)
 */
const path     = require('path');
const fs       = require('fs');
const multer   = require('multer');
const planilha = require('../services/planilhaService');
const { db, getConfig, setConfig } = require('../config/database');

// Configuração do multer para salvar sempre como planilha_atual.xlsx
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, path.join(__dirname, '../../uploads')),
  filename:    (req, file, cb) => cb(null, 'planilha_atual.xlsx')
});
const upload = multer({
  storage,
  fileFilter: (req, file, cb) => {
    if (file.mimetype.includes('spreadsheet') || file.originalname.endsWith('.xlsx')) {
      cb(null, true);
    } else {
      cb(new Error('Somente arquivos .xlsx são aceitos'));
    }
  },
  limits: { fileSize: 50 * 1024 * 1024 } // 50MB
});

// Middleware de upload exportado para as rotas
const middlewareUpload = upload.single('planilha');

function exibirPlanilha(req, res) {
  const stats   = planilha.obterEstatisticas();
  const preview = planilha.obterPreview(20);
  const configs = {};
  db.prepare('SELECT chave, valor FROM config').all().forEach(r => { configs[r.chave] = r.valor; });

  res.render('planilha', {
    titulo: 'Planilha / Banco de Dados — ZapAuto',
    stats, preview, configs,
    mensagem: req.query.msg  || null,
    erro:     req.query.erro || null
  });
}

function fazerUpload(req, res) {
  middlewareUpload(req, res, (err) => {
    if (err) return res.redirect('/planilha?erro=' + encodeURIComponent(err.message));
    if (!req.file) return res.redirect('/planilha?erro=Nenhum arquivo enviado');

    try {
      const aba = req.body.aba_planilha || getConfig('aba_planilha') || 'SD4';
      setConfig('aba_planilha', aba);
      const resultado = planilha.carregarPlanilha(aba);
      res.redirect(`/planilha?msg=Planilha carregada! ${resultado.totalFiltrado} linhas | ${resultado.totalMateriais} materiais | ${resultado.totalOPs} OPs`);
    } catch (e) {
      res.redirect('/planilha?erro=' + encodeURIComponent(e.message));
    }
  });
}

function recarregar(req, res) {
  try {
    const aba = getConfig('aba_planilha') || 'SD4';
    const resultado = planilha.carregarPlanilha(aba);
    res.json({ sucesso: true, ...resultado });
  } catch (e) {
    res.json({ sucesso: false, erro: e.message });
  }
}

function testarConsulta(req, res) {
  try {
    const codigo = (req.body.codigo || '').trim();
    if (!codigo) return res.json({ sucesso: false, erro: 'Informe um código' });

    if (!planilha.estaCarregada()) {
      return res.json({ sucesso: false, erro: 'Planilha não carregada' });
    }

    const { tipo, codigo: cod } = planilha.detectarTipoConsulta(codigo);
    let resultado, texto;

    const maxOPs = parseInt(getConfig('max_ops_por_material') || '10');

    if (tipo === 'op') {
      resultado = planilha.consultarPorOP(cod);
      texto = JSON.stringify(resultado, null, 2);
    } else if (tipo === 'material') {
      resultado = planilha.consultarPorMaterial(cod, maxOPs);
      texto = JSON.stringify(resultado, null, 2);
    } else {
      texto = `Tipo detectado: ${tipo}\nNenhum resultado encontrado para: "${codigo}"`;
    }

    res.json({ sucesso: true, tipo, codigo: cod, resultado: texto });
  } catch (e) {
    res.json({ sucesso: false, erro: e.message });
  }
}

function obterStats(req, res) {
  res.json(planilha.obterEstatisticas());
}

function salvarConfiguracoes(req, res) {
  try {
    const campos = [
      'exibir_estoque', 'exibir_pedido_compra', 'exibir_previsao',
      'exibir_ops_material', 'exibir_materiais_ok',
      'max_ops_por_material', 'delay_min', 'delay_max', 'msg_ajuda', 'aba_planilha'
    ];
    const checkboxes = [
      'exibir_estoque', 'exibir_pedido_compra', 'exibir_previsao',
      'exibir_ops_material', 'exibir_materiais_ok'
    ];

    for (const campo of campos) {
      if (checkboxes.includes(campo)) {
        setConfig(campo, req.body[campo] === 'on' ? '1' : '0');
      } else if (req.body[campo] !== undefined) {
        setConfig(campo, req.body[campo]);
      }
    }
    res.redirect('/planilha?msg=Configurações salvas!');
  } catch (e) {
    res.redirect('/planilha?erro=Erro ao salvar: ' + e.message);
  }
}

module.exports = { exibirPlanilha, fazerUpload, recarregar, testarConsulta, obterStats, salvarConfiguracoes, middlewareUpload };
