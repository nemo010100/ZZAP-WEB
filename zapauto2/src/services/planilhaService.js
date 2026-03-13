/**
 * src/services/planilhaService.js
 * Serviço central de leitura e consulta da planilha Excel
 * Usa SheetJS (xlsx) para leitura e armazena dados em memória
 */

const XLSX = require('xlsx');
const path = require('path');
const fs   = require('fs');

// ── Caminho fixo onde a planilha é salva após upload ──────────────────────────
const CAMINHO_PLANILHA = path.join(__dirname, '../../uploads/planilha_atual.xlsx');

// ── Setores/status que devem ser IGNORADOS no filtro ─────────────────────────
const SETORES_IGNORADOS = [
  'comercial', 'expedição', 'expedicao', 'finalizada',
  'qualidade', 'logistica', 'logística', '#n/d'
];

// ── Dados em memória ──────────────────────────────────────────────────────────
let dadosEmMemoria   = [];   // Array de linhas após filtro
let ultimoCarregamento = null;
let erroCarregamento   = null;

// ── Mapeamento de colunas (índice 0-based após conversão do SheetJS) ──────────
// Coluna B = índice 1, D = 3, F = 5, G = 6, H = 7, K = 10, N = 13, O = 14, P = 15
const COL = {
  codigo_material:   1,   // B
  descricao:         3,   // D
  codigo_op:         5,   // F
  qtd_empenho:       6,   // G
  data_plano:        7,   // H
  status_setor:      10,  // K
  estoque_atual:     13,  // N
  qtd_pedido_compra: 14,  // O
  data_pedido_compra:15,  // P
};

// ─────────────────────────────────────────────────────────────────────────────
// CARREGAMENTO DA PLANILHA
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Carrega e processa a planilha Excel do caminho fixo
 * @param {string} nomeAba - Nome da aba a ser lida (padrão: SD4)
 * @returns {{ totalBruto, totalFiltrado, totalMateriais, totalOPs }}
 */
function carregarPlanilha(nomeAba = 'SD4') {
  try {
    if (!fs.existsSync(CAMINHO_PLANILHA)) {
      throw new Error('Arquivo de planilha não encontrado em uploads/planilha_atual.xlsx');
    }

    // Lê o arquivo Excel
    const workbook = XLSX.readFile(CAMINHO_PLANILHA, {
      cellDates: true,   // Converte células de data para objetos Date
      raw: false         // Retorna valores formatados como string
    });

    // Verifica se a aba existe
    if (!workbook.SheetNames.includes(nomeAba)) {
      const abas = workbook.SheetNames.join(', ');
      throw new Error(`Aba "${nomeAba}" não encontrada. Abas disponíveis: ${abas}`);
    }

    const sheet = workbook.Sheets[nomeAba];

    // Converte para array de arrays (cada linha é um array de valores)
    const linhasbrutas = XLSX.utils.sheet_to_json(sheet, {
      header: 1,       // Array de arrays
      defval: null,    // Valor padrão para células vazias
      raw: false       // Valores como string
    });

    // Remove a linha de cabeçalho (linha 0) e linhas completamente vazias
    const totalBruto = linhasbrutas.length - 1;
    let linhasFiltradas = [];

    for (let i = 1; i < linhasbrutas.length; i++) {
      const linha = linhasbrutas[i];

      // Ignora linha completamente vazia
      if (!linha || linha.every(c => c === null || c === undefined || c === '')) continue;

      // Obtém o valor do setor/status (coluna K)
      const setor = String(linha[COL.status_setor] || '').toLowerCase().trim();

      // Verifica se o setor está na lista de ignorados
      const deveIgnorar = SETORES_IGNORADOS.some(s => setor.includes(s));
      if (deveIgnorar) continue;

      // Monta o objeto de linha processada
      const obj = {
        codigo_material:    limparTexto(linha[COL.codigo_material]),
        descricao:          limparTexto(linha[COL.descricao]),
        codigo_op:          limparTexto(linha[COL.codigo_op]),
        qtd_empenho:        parseNumero(linha[COL.qtd_empenho]),
        data_plano:         parsarData(linha[COL.data_plano]),
        status_setor:       limparTexto(linha[COL.status_setor]),
        estoque_atual:      parseNumero(linha[COL.estoque_atual]),
        qtd_pedido_compra:  parseNumero(linha[COL.qtd_pedido_compra]),
        data_pedido_compra: parsarData(linha[COL.data_pedido_compra]),
      };

      // Só inclui linhas com código de material e OP válidos
      if (obj.codigo_material && obj.codigo_op) {
        linhasFiltradas.push(obj);
      }
    }

    // Salva em memória
    dadosEmMemoria     = linhasFiltradas;
    ultimoCarregamento = new Date();
    erroCarregamento   = null;

    // Estatísticas
    const materiais = new Set(linhasFiltradas.map(l => l.codigo_material)).size;
    const ops       = new Set(linhasFiltradas.map(l => l.codigo_op)).size;

    console.log(`✅ Planilha carregada: ${linhasFiltradas.length} linhas | ${materiais} materiais | ${ops} OPs`);

    return {
      totalBruto,
      totalFiltrado: linhasFiltradas.length,
      totalMateriais: materiais,
      totalOPs: ops
    };

  } catch (erro) {
    erroCarregamento = erro.message;
    console.error('❌ Erro ao carregar planilha:', erro.message);
    throw erro;
  }
}

/**
 * Tenta carregar a planilha ao iniciar o servidor (se arquivo existir)
 */
async function tentarCarregarAoIniciar() {
  if (fs.existsSync(CAMINHO_PLANILHA)) {
    try {
      const { getConfig } = require('../config/database');
      const aba = getConfig('aba_planilha') || 'SD4';
      carregarPlanilha(aba);
      console.log('✅ Planilha carregada automaticamente ao iniciar');
    } catch (e) {
      console.warn('⚠️ Planilha encontrada mas não pôde ser carregada:', e.message);
    }
  } else {
    console.log('ℹ️ Nenhuma planilha encontrada ainda. Faça upload pelo painel.');
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// DETECÇÃO DE TIPO DE CONSULTA
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Detecta se o texto enviado é uma OP, código de material ou desconhecido
 * @param {string} texto
 * @returns {{ tipo: 'op'|'material'|'desconhecido', codigo: string }}
 */
function detectarTipoConsulta(texto) {
  if (!texto || dadosEmMemoria.length === 0) {
    return { tipo: 'desconhecido', codigo: texto };
  }

  const textoLimpo = texto.trim();

  // Remove prefixo "OP" se existir (ex: "OP 123456" → "123456")
  const semPrefixoOP = textoLimpo.replace(/^op\s*/i, '').trim();

  // ── Verifica se é uma OP existente na planilha ─────────────────────────────
  const existeComoOP = dadosEmMemoria.some(
    l => l.codigo_op && l.codigo_op.toLowerCase() === semPrefixoOP.toLowerCase()
  );
  if (existeComoOP) {
    return { tipo: 'op', codigo: semPrefixoOP };
  }

  // Também tenta com o texto original (sem remover OP)
  const existeComoOPOriginal = dadosEmMemoria.some(
    l => l.codigo_op && l.codigo_op.toLowerCase() === textoLimpo.toLowerCase()
  );
  if (existeComoOPOriginal) {
    return { tipo: 'op', codigo: textoLimpo };
  }

  // ── Verifica se é um código de material (busca exata ou parcial) ───────────
  const textoLower = textoLimpo.toLowerCase();
  const existeComoMaterial = dadosEmMemoria.some(
    l => l.codigo_material && (
      l.codigo_material.toLowerCase() === textoLower ||
      l.codigo_material.toLowerCase().includes(textoLower)
    )
  );
  if (existeComoMaterial) {
    return { tipo: 'material', codigo: textoLimpo };
  }

  // ── Se o texto é só número, provavelmente é uma OP que não existe ──────────
  if (/^\d+$/.test(semPrefixoOP)) {
    return { tipo: 'op_nao_encontrada', codigo: semPrefixoOP };
  }

  return { tipo: 'desconhecido', codigo: textoLimpo };
}

// ─────────────────────────────────────────────────────────────────────────────
// CONSULTA POR OP
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Consulta uma OP e retorna os materiais em falta com lógica de consumo ordenado
 * @param {string} codigoOP
 * @returns {{ op: string, encontrada: boolean, materiaisEmFalta: [], materiaisOk: [], totalMateriais: number }}
 */
function consultarPorOP(codigoOP) {
  const opLower = codigoOP.toLowerCase();

  // Filtra todas as linhas desta OP
  const linhasDaOP = dadosEmMemoria.filter(
    l => l.codigo_op && l.codigo_op.toLowerCase() === opLower
  );

  if (linhasDaOP.length === 0) {
    return { op: codigoOP, encontrada: false, materiaisEmFalta: [], materiaisOk: [], totalMateriais: 0 };
  }

  // Materiais distintos nesta OP
  const materiaisDistintos = new Map();
  for (const linha of linhasDaOP) {
    if (!materiaisDistintos.has(linha.codigo_material)) {
      materiaisDistintos.set(linha.codigo_material, linha);
    }
  }

  const materiaisEmFalta = [];
  const materiaisOk      = [];

  // Para cada material da OP, calcula a disponibilidade
  for (const [codigoMaterial, dadosMaterial] of materiaisDistintos) {
    const resultado = calcularDisponibilidadeParaOP(codigoMaterial, codigoOP);

    if (resultado.emFalta) {
      materiaisEmFalta.push({
        codigo_material:    codigoMaterial,
        descricao:          dadosMaterial.descricao,
        qtd_empenho:        resultado.qtdEmpenho,
        qtd_disponivel:     resultado.qtdDisponivel,
        qtd_falta:          resultado.qtdFalta,
        qtd_pedido_compra:  dadosMaterial.qtd_pedido_compra,
        data_pedido_compra: dadosMaterial.data_pedido_compra,
        estoque_atual:      dadosMaterial.estoque_atual,
      });
    } else {
      materiaisOk.push({
        codigo_material: codigoMaterial,
        descricao:       dadosMaterial.descricao,
        qtd_empenho:     resultado.qtdEmpenho,
        qtd_disponivel:  resultado.qtdDisponivel,
      });
    }
  }

  return {
    op: codigoOP,
    encontrada: true,
    materiaisEmFalta,
    materiaisOk,
    totalMateriais: materiaisDistintos.size
  };
}

/**
 * Lógica central de consumo: simula o consumo do estoque por ordem de data
 * @param {string} codigoMaterial
 * @param {string} codigoOP - OP alvo (queremos saber o saldo para ela)
 */
function calcularDisponibilidadeParaOP(codigoMaterial, codigoOP) {
  const matLower = codigoMaterial.toLowerCase();
  const opLower  = codigoOP.toLowerCase();

  // Todas as OPs que usam este material (em toda a planilha)
  const todasAsOPs = dadosEmMemoria.filter(
    l => l.codigo_material && l.codigo_material.toLowerCase() === matLower
  );

  if (todasAsOPs.length === 0) {
    return { emFalta: false, qtdEmpenho: 0, qtdDisponivel: 0, qtdFalta: 0 };
  }

  // Pega o estoque atual do material (usa o primeiro valor válido encontrado)
  const estoqueAtual = todasAsOPs.find(l => l.estoque_atual !== null)?.estoque_atual ?? 0;

  // Empenho desta OP para este material
  const empenhoOPAlvo = todasAsOPs
    .filter(l => l.codigo_op && l.codigo_op.toLowerCase() === opLower)
    .reduce((acc, l) => acc + (l.qtd_empenho || 0), 0);

  // Agrupa OPs únicas com empenho total e data do plano
  const opsAgrupadas = new Map();
  for (const linha of todasAsOPs) {
    const key = linha.codigo_op?.toLowerCase();
    if (!key) continue;
    if (!opsAgrupadas.has(key)) {
      opsAgrupadas.set(key, {
        codigo_op:  linha.codigo_op,
        data_plano: linha.data_plano,
        empenho:    0
      });
    }
    opsAgrupadas.get(key).empenho += (linha.qtd_empenho || 0);
  }

  // Ordena por data do plano (mais próxima primeiro; sem data vai para o final)
  const opsOrdenadas = Array.from(opsAgrupadas.values()).sort((a, b) => {
    const da = a.data_plano ? new Date(a.data_plano) : new Date('9999-12-31');
    const db = b.data_plano ? new Date(b.data_plano) : new Date('9999-12-31');
    return da - db;
  });

  // Simula o consumo sequencial
  let estoqueRestante = estoqueAtual;
  let disponivelParaOPAlvo = 0;

  for (const op of opsOrdenadas) {
    const consume = Math.min(estoqueRestante, op.empenho);

    if (op.codigo_op.toLowerCase() === opLower) {
      disponivelParaOPAlvo = consume;
      break;
    }

    estoqueRestante -= consume;
    if (estoqueRestante <= 0) {
      estoqueRestante = 0;
      break; // Estoque zerou antes de chegar na OP alvo
    }
  }

  const emFalta  = disponivelParaOPAlvo < empenhoOPAlvo;
  const qtdFalta = emFalta ? empenhoOPAlvo - disponivelParaOPAlvo : 0;

  return {
    emFalta,
    qtdEmpenho:     empenhoOPAlvo,
    qtdDisponivel:  disponivelParaOPAlvo,
    qtdFalta:       Math.ceil(qtdFalta)
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// CONSULTA POR MATERIAL
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Consulta um código de material e retorna dados + OPs que o utilizam
 * @param {string} codigoMaterial
 * @param {number} maxOPs - Máximo de OPs a listar
 */
function consultarPorMaterial(codigoMaterial, maxOPs = 10) {
  const matLower = codigoMaterial.toLowerCase();

  // Busca por correspondência (exata primeiro, depois parcial)
  let linhas = dadosEmMemoria.filter(
    l => l.codigo_material && l.codigo_material.toLowerCase() === matLower
  );

  if (linhas.length === 0) {
    // Busca parcial
    linhas = dadosEmMemoria.filter(
      l => l.codigo_material && l.codigo_material.toLowerCase().includes(matLower)
    );
  }

  if (linhas.length === 0) {
    return { encontrado: false, codigo: codigoMaterial };
  }

  // Dados do material (usa a primeira linha)
  const dadosMat = linhas[0];

  // OPs que usam este material (agrupa por OP, ordena por data)
  const opsMap = new Map();
  for (const linha of linhas) {
    const key = linha.codigo_op?.toLowerCase();
    if (!key) continue;
    if (!opsMap.has(key)) {
      opsMap.set(key, {
        codigo_op:  linha.codigo_op,
        data_plano: linha.data_plano,
        empenho:    0,
        setor:      linha.status_setor
      });
    }
    opsMap.get(key).empenho += (linha.qtd_empenho || 0);
  }

  const ops = Array.from(opsMap.values())
    .sort((a, b) => {
      const da = a.data_plano ? new Date(a.data_plano) : new Date('9999-12-31');
      const db = b.data_plano ? new Date(b.data_plano) : new Date('9999-12-31');
      return da - db;
    })
    .slice(0, maxOPs);

  return {
    encontrado:         true,
    codigo_material:    dadosMat.codigo_material,
    descricao:          dadosMat.descricao,
    estoque_atual:      dadosMat.estoque_atual,
    qtd_pedido_compra:  dadosMat.qtd_pedido_compra,
    data_pedido_compra: dadosMat.data_pedido_compra,
    total_ops:          opsMap.size,
    ops
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// ESTATÍSTICAS E UTILITÁRIOS
// ─────────────────────────────────────────────────────────────────────────────

function obterEstatisticas() {
  return {
    carregada:          dadosEmMemoria.length > 0,
    totalLinhas:        dadosEmMemoria.length,
    totalMateriais:     new Set(dadosEmMemoria.map(l => l.codigo_material)).size,
    totalOPs:           new Set(dadosEmMemoria.map(l => l.codigo_op)).size,
    ultimoCarregamento,
    erro:               erroCarregamento
  };
}

function obterPreview(limite = 20) {
  return dadosEmMemoria.slice(0, limite);
}

function estaCarregada() {
  return dadosEmMemoria.length > 0;
}

// ─────────────────────────────────────────────────────────────────────────────
// HELPERS DE FORMATAÇÃO
// ─────────────────────────────────────────────────────────────────────────────

function limparTexto(val) {
  if (val === null || val === undefined) return null;
  const s = String(val).trim();
  return s === '' ? null : s;
}

function parseNumero(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = parseFloat(String(val).replace(',', '.'));
  return isNaN(n) ? null : n;
}

function parsarData(val) {
  if (!val) return null;
  // SheetJS com cellDates:true já retorna Date, mas também pode vir como string
  if (val instanceof Date) return val;
  // Tenta parsear string de data
  const d = new Date(val);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Formata data para DD/MM/YYYY
 */
function formatarData(data) {
  if (!data) return '—';
  try {
    const d = data instanceof Date ? data : new Date(data);
    if (isNaN(d.getTime())) return '—';
    const dia = String(d.getDate()).padStart(2, '0');
    const mes = String(d.getMonth() + 1).padStart(2, '0');
    const ano = d.getFullYear();
    return `${dia}/${mes}/${ano}`;
  } catch {
    return '—';
  }
}

/**
 * Formata número (null → '—')
 */
function formatarNum(val) {
  if (val === null || val === undefined) return '—';
  return val % 1 === 0 ? String(val) : val.toFixed(2);
}

module.exports = {
  carregarPlanilha,
  tentarCarregarAoIniciar,
  detectarTipoConsulta,
  consultarPorOP,
  consultarPorMaterial,
  obterEstatisticas,
  obterPreview,
  estaCarregada,
  formatarData,
  formatarNum,
  CAMINHO_PLANILHA
};
