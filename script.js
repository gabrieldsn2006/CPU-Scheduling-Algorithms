/* ============================================================
   UTILITÁRIOS
   ============================================================ */

/** Retorna uma cópia profunda da lista de processos, sem referências. */
function clonarProcessos(processos) {
  return processos.map(p => ({ ...p }));
}

/** Calcula turnaround e tempo de espera a partir dos dados de conclusão. */
function calcularTempos(processos, conclusao) {
  return processos.map(p => {
    const turnaround = conclusao[p.id] - p.chegada;
    const espera     = turnaround - p.burst;
    return { ...p, conclusao: conclusao[p.id], turnaround, espera };
  });
}

/** Média de um campo numérico em um array de objetos. */
function media(arr, campo) {
  const soma = arr.reduce((s, x) => s + x[campo], 0);
  return (soma / arr.length).toFixed(2);
}


/* ============================================================
   ALGORITMO 1: FCFS — First Come, First Served
   Ordem de chegada. Não preemptivo. Simples fila FIFO.
   ============================================================ */
function fcfs(processos) {
  // Ordena por tempo de chegada
  const lista = [...processos].sort((a, b) => a.chegada - b.chegada);

  const gantt = [];       // sequência de blocos para o diagrama de Gantt
  const conclusao = {};   // tempo de conclusão de cada processo
  let tempo = 0;

  for (const p of lista) {
    // Se CPU estiver ociosa antes da chegada do processo
    if (tempo < p.chegada) {
      gantt.push({ id: 'idle', inicio: tempo, fim: p.chegada });
      tempo = p.chegada;
    }

    // Executa o processo do início ao fim (sem preempção)
    gantt.push({ id: p.id, inicio: tempo, fim: tempo + p.burst });
    tempo += p.burst;
    conclusao[p.id] = tempo;
  }

  const resultado = calcularTempos(processos, conclusao);
  return { resultado, gantt };
}


/* ============================================================
   ALGORITMO 2: SJN — Shortest Job Next (não preemptivo)
   Entre os processos já chegados, escolhe o de menor burst.
   Uma vez iniciado, não pode ser interrompido.
   ============================================================ */
function sjn(processos) {
  const lista = [...processos];
  const gantt = [];
  const conclusao = {};
  let tempo = 0;
  const concluidos = new Set();

  while (concluidos.size < lista.length) {
    // Filtra processos que já chegaram e ainda não concluíram
    const disponiveis = lista.filter(
      p => p.chegada <= tempo && !concluidos.has(p.id)
    );

    if (disponiveis.length === 0) {
      // CPU ociosa: avança até a próxima chegada
      const proximoChegada = Math.min(
        ...lista.filter(p => !concluidos.has(p.id)).map(p => p.chegada)
      );
      gantt.push({ id: 'idle', inicio: tempo, fim: proximoChegada });
      tempo = proximoChegada;
      continue;
    }

    // Escolhe o processo com menor burst (empate: menor chegada)
    disponiveis.sort((a, b) => a.burst - b.burst || a.chegada - b.chegada);
    const p = disponiveis[0];

    gantt.push({ id: p.id, inicio: tempo, fim: tempo + p.burst });
    tempo += p.burst;
    conclusao[p.id] = tempo;
    concluidos.add(p.id);
  }

  const resultado = calcularTempos(processos, conclusao);
  return { resultado, gantt };
}


/* ============================================================
   ALGORITMO 3: SRTF — Shortest Remaining Time First (preemptivo)
   A cada instante, a CPU executa o processo com MENOR tempo restante.
   Se um processo novo chega com burst menor, interrompe o atual.
   ============================================================ */
function srtf(processos) {
  // Cria cópia com campo "restante" para controlar execução parcial
  const lista = processos.map(p => ({ ...p, restante: p.burst }));

  const gantt = [];
  const conclusao = {};
  let tempo = 0;
  const totalBurst = lista.reduce((s, p) => s + p.burst, 0);
  const chegadaMax = Math.max(...lista.map(p => p.chegada));

  let blocoAtual = null; // bloco do Gantt sendo construído

  // Simula tick a tick
  while (Object.keys(conclusao).length < lista.length) {
    // Processos disponíveis neste instante
    const disponiveis = lista.filter(
      p => p.chegada <= tempo && p.restante > 0
    );

    if (disponiveis.length === 0) {
      // CPU ociosa
      if (blocoAtual && blocoAtual.id !== 'idle') {
        gantt.push(blocoAtual);
        blocoAtual = null;
      }
      if (!blocoAtual) {
        blocoAtual = { id: 'idle', inicio: tempo, fim: tempo + 1 };
      } else {
        blocoAtual.fim = tempo + 1;
      }
      tempo++;
      continue;
    }

    // Escolhe o de menor tempo restante (empate: menor chegada)
    disponiveis.sort((a, b) => a.restante - b.restante || a.chegada - b.chegada);
    const p = disponiveis[0];

    // Consolida bloco no Gantt se mudou de processo
    if (blocoAtual && blocoAtual.id !== p.id) {
      gantt.push(blocoAtual);
      blocoAtual = null;
    }
    if (!blocoAtual) {
      blocoAtual = { id: p.id, inicio: tempo, fim: tempo + 1 };
    } else {
      blocoAtual.fim = tempo + 1;
    }

    p.restante--;
    tempo++;

    // Processo concluiu?
    if (p.restante === 0) {
      conclusao[p.id] = tempo;
      gantt.push(blocoAtual);
      blocoAtual = null;
    }
  }

  if (blocoAtual) gantt.push(blocoAtual);

  const resultado = calcularTempos(processos, conclusao);
  return { resultado, gantt };
}


/* ============================================================
   ALGORITMO 4: Round Robin
   Cada processo recebe um quantum de tempo. Se não concluir,
   volta para o fim da fila. Justo e evita inanição (starvation).
   ============================================================ */
function roundRobin(processos, quantum) {
  // Copia com campo restante
  const lista = processos.map(p => ({ ...p, restante: p.burst }));
  // Ordena por chegada para inserir na fila corretamente
  lista.sort((a, b) => a.chegada - b.chegada);

  const gantt = [];
  const conclusao = {};
  const fila = [];           // fila de prontos
  let tempo = 0;
  let idx = 0;               // índice do próximo processo a chegar

  // Insere processos que chegaram no tempo 0
  while (idx < lista.length && lista[idx].chegada <= tempo) {
    fila.push(lista[idx++]);
  }

  while (fila.length > 0 || idx < lista.length) {
    if (fila.length === 0) {
      // CPU ociosa até a próxima chegada
      const proximo = lista[idx];
      gantt.push({ id: 'idle', inicio: tempo, fim: proximo.chegada });
      tempo = proximo.chegada;
      fila.push(lista[idx++]);
    }

    const p = fila.shift();  // processo atual

    // Tempo que realmente vai executar (quantum ou restante, o menor)
    const exec = Math.min(quantum, p.restante);
    gantt.push({ id: p.id, inicio: tempo, fim: tempo + exec });
    tempo += exec;
    p.restante -= exec;

    // Insere na fila processos que chegaram durante esta execução
    while (idx < lista.length && lista[idx].chegada <= tempo) {
      fila.push(lista[idx++]);
    }

    if (p.restante > 0) {
      // Processo não terminou: volta para o fim da fila
      fila.push(p);
    } else {
      conclusao[p.id] = tempo;
    }
  }

  const resultado = calcularTempos(processos, conclusao);
  return { resultado, gantt };
}


/* ============================================================
   INTERFACE — Gerenciamento de linhas da tabela de entrada
   ============================================================ */
let proximoId = 1;

function adicionarLinha(chegada = '', burst = '') {
  const tbody = document.getElementById('tbody');
  const tr = document.createElement('tr');
  const pid = 'P' + proximoId++;

  // Mapeamento de cor por índice de processo
  const colorIdx = (proximoId - 2) % 8;

  tr.innerHTML = `
    <td class="pid-cell c${colorIdx}t">${pid}</td>
    <td><input type="number" class="inp-chegada" value="${chegada}" min="0" placeholder="0"></td>
    <td><input type="number" class="inp-burst"   value="${burst}"   min="1" placeholder="1"></td>
    <td><button class="danger btn-rm" title="Remover">✕</button></td>
  `;

  tr.querySelector('.btn-rm').addEventListener('click', () => tr.remove());
  tbody.appendChild(tr);
}

document.getElementById('btn-add').addEventListener('click', () => adicionarLinha());


/* ============================================================
   INTERFACE — Leitura dos valores e validação
   ============================================================ */
function lerProcessos() {
  const linhas = document.querySelectorAll('#tbody tr');
  const processos = [];

  linhas.forEach((tr, i) => {
    const pid     = tr.querySelector('.pid-cell').textContent.trim();
    const chegada = parseInt(tr.querySelector('.inp-chegada').value) || 0;
    const burst   = parseInt(tr.querySelector('.inp-burst').value)   || 0;
    processos.push({ id: pid, chegada, burst, colorIdx: i % 8 });
  });

  return processos;
}

function mostrarErro(msg) {
  const el = document.getElementById('error-msg');
  el.textContent = msg;
  el.style.display = 'block';
}

function limparErro() {
  document.getElementById('error-msg').style.display = 'none';
}


/* ============================================================
   INTERFACE — Renderização dos resultados
   ============================================================ */

/** Mapeia ID de processo → índice de cor */
function mapaCorProcessos(processos) {
  const mapa = {};
  processos.forEach((p, i) => { mapa[p.id] = i % 8; });
  return mapa;
}

/** Gera HTML da tabela de resultados por processo. */
function renderTabela(resultado) {
  const rows = resultado
    .map(p => `
      <tr>
        <td>${p.id}</td>
        <td>${p.chegada}</td>
        <td>${p.burst}</td>
        <td>${p.conclusao}</td>
        <td>${p.turnaround}</td>
        <td>${p.espera}</td>
      </tr>`)
    .join('');

  return `
    <table class="result-table">
      <thead>
        <tr>
          <th>Processo</th><th>Chegada</th><th>Burst</th>
          <th>Conclusão</th><th>Turnaround</th><th>Espera</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>`;
}

/** Gera HTML das métricas médias. */
function renderMetricas(resultado) {
  return `
    <div class="metrics">
      Espera média: <span>${media(resultado, 'espera')}</span>
      &nbsp;&nbsp;
      Turnaround médio: <span>${media(resultado, 'turnaround')}</span>
    </div>`;
}

/** Gera HTML do diagrama de Gantt. */
function renderGantt(gantt, corMapa) {
  // Calcula largura relativa de cada bloco (mínimo visual de 26px)
  const totalTempo = gantt[gantt.length - 1]?.fim || 1;

  const blocos = gantt.map(bloco => {
    const duracao = bloco.fim - bloco.inicio;
    const isIdle  = bloco.id === 'idle';
    const cor     = isIdle ? '' : `c${corMapa[bloco.id]}`;
    const classe  = isIdle ? 'gantt-block idle-block' : 'gantt-block';
    const label   = isIdle ? '···' : bloco.id;
    const labelT  = isIdle ? '' : `class="pid c${corMapa[bloco.id]}t"`;

    return `
      <div class="${classe}">
        <div ${labelT}>${label}</div>
        <div class="bar ${cor}" style="min-width:${Math.max(26, duracao * 14)}px">${duracao}</div>
        <div class="tick">${bloco.inicio}</div>
      </div>`;
  });

  // Adiciona o tick final
  const ultimo = gantt[gantt.length - 1];
  const tickFinal = `
    <div class="gantt-block">
      <div></div><div class="bar" style="min-width:0;height:0"></div>
      <div class="tick">${ultimo ? ultimo.fim : 0}</div>
    </div>`;

  return `
    <div class="gantt-label">Diagrama de Gantt</div>
    <div class="gantt-bar">${blocos.join('')}${tickFinal}</div>`;
}

/** Renderiza uma seção completa de algoritmo. */
function renderSecao(container, titulo, resultado, gantt, corMapa) {
  container.innerHTML = `
    <div class="algo-title">${titulo}</div>
    ${renderTabela(resultado)}
    ${renderMetricas(resultado)}
    ${renderGantt(gantt, corMapa)}
  `;
}


/* ============================================================
   EXECUÇÃO PRINCIPAL
   ============================================================ */
document.getElementById('btn-run').addEventListener('click', () => {
  limparErro();

  const processos = lerProcessos();

  // Validações básicas
  if (processos.length === 0) {
    mostrarErro('Adicione ao menos um processo.');
    return;
  }
  if (processos.some(p => p.burst <= 0)) {
    mostrarErro('O Burst Time deve ser maior que zero para todos os processos.');
    return;
  }

  const quantum = parseInt(document.getElementById('quantum').value) || 2;
  if (quantum <= 0) {
    mostrarErro('O Quantum deve ser maior que zero.');
    return;
  }

  const corMapa = mapaCorProcessos(processos);

  // Executa os quatro algoritmos
  const resFCFS = fcfs(processos);
  const resSJN  = sjn(processos);
  const resSRTF = srtf(processos);
  const resRR   = roundRobin(processos, quantum);

  // Renderiza cada seção
  renderSecao(document.getElementById('sec-fcfs'),
    'FCFS — First Come, First Served',
    resFCFS.resultado, resFCFS.gantt, corMapa);

  renderSecao(document.getElementById('sec-sjn'),
    'SJN — Shortest Job Next (não preemptivo)',
    resSJN.resultado, resSJN.gantt, corMapa);

  renderSecao(document.getElementById('sec-srtf'),
    'SRTF — Shortest Remaining Time First (preemptivo)',
    resSRTF.resultado, resSRTF.gantt, corMapa);

  renderSecao(document.getElementById('sec-rr'),
    `Round Robin — Quantum = ${quantum}`,
    resRR.resultado, resRR.gantt, corMapa);

  document.getElementById('results').style.display = 'block';
  document.getElementById('results').scrollIntoView({ behavior: 'smooth' });
});


/* ============================================================
   DADOS INICIAIS (exemplo pré-carregado para facilitar testes)
   ============================================================ */
[
  [0, 6],
  [1, 4],
  [2, 2],
  [4, 3],
].forEach(([chegada, burst]) => adicionarLinha(chegada, burst));
