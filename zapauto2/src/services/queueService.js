/**
 * src/services/queueService.js
 * Fila FIFO para envio de mensagens — garante uma por vez e evita flood/ban
 */

class FilaMensagens {
  constructor() {
    this.fila        = [];
    this.processando = false;
  }

  adicionarNaFila(tarefa) {
    this.fila.push(tarefa);
    if (!this.processando) this.processar();
  }

  async processar() {
    if (this.fila.length === 0) { this.processando = false; return; }
    this.processando = true;
    const tarefa = this.fila.shift();
    try { await tarefa(); } catch (e) { console.error('[FILA] Erro:', e.message); }
    this.processar();
  }

  tamanho() { return this.fila.length; }
  limpar()  { this.fila = []; this.processando = false; }
}

module.exports = new FilaMensagens();
