// Som do motor: o ronco do boxer acompanha o conta-giros.
//
// O ronco vem de uma gravação de um GT3 RS cedida pelo dono do site
// (site/som/). Cada arquivo é um trecho curto do motor num giro fixo,
// tocado em loop. A velocidade do loop segue o giro, e as camadas vizinhas
// se misturam. A lenta saiu do carro parado; as outras camadas saíram de uma
// aceleração, com o giro "desenrolado" para ficar constante em cada trecho.
//
// Se as gravações não carregarem, o som é gerado no próprio navegador.
// Como é gerado: os seis cilindros disparam na ordem 1-6-2-4-3-5, alternando
// as duas bancadas. Cada disparo é um pulso de pressão no escapamento, com
// pequenas diferenças entre cilindros e entre ciclos. Os coletores de cada
// lado (de comprimentos diferentes) e o silencioso viram ecos curtos. Acima
// do meio do giro entra o chiado da admissão. Depois, filtros fixos dão o
// corpo do escape, e a carga (pé no pedal) abre o som e aumenta o volume.
//
// Para usar gravações reais no lugar do som gerado, coloque os arquivos em
// site/som/ e liste-os em GRAVACOES. Cada arquivo deve ter o motor em giro
// constante e emendar sem estalo quando repete. Com uma gravação a cada
// 1.000 ou 1.500 rpm, as camadas se misturam sozinhas. A carga é opcional:
// "cheia" para pé no fundo, "aliviada" para pé fora, ou nada para as duas.
(function () {
  "use strict";

  const MIN = 1000;
  const MAX = 9000;

  const GRAVACOES = [1000, 1600, 2200, 3000, 4000, 5000, 6000, 7000, 7800]
    .map((rpm) => ({ arquivo: `som/boxer-${rpm}.wav`, rpm }));
  // exemplo com carga: { arquivo: "som/boxer-4000-aliviada.wav", rpm: 4000, carga: "aliviada" }

  // giros em que o som é gerado; entre eles o loop acelera ou desacelera
  const BASES = [1000, 2000, 3500, 5500, 8000];
  const TAXA = 48000; // as camadas são geradas nesta taxa; o navegador converte

  // ---------------------------------------------------------------------
  // Geração das camadas

  function sorteio(semente) {
    let s = semente >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // coeficientes de filtro (fórmulas clássicas de equalizador)
  function coef(tipo, f, q, sr, ganhoDb) {
    const w = (2 * Math.PI * f) / sr;
    const c = Math.cos(w);
    const a = Math.sin(w) / (2 * q);
    let b0, b1, b2, a0, a1, a2;
    if (tipo === "baixa") {
      b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; a0 = 1 + a; a1 = -2 * c; a2 = 1 - a;
    } else if (tipo === "alta") {
      b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; a0 = 1 + a; a1 = -2 * c; a2 = 1 - a;
    } else if (tipo === "faixa") {
      b0 = a; b1 = 0; b2 = -a; a0 = 1 + a; a1 = -2 * c; a2 = 1 - a;
    } else {
      const A = Math.pow(10, (ganhoDb || 0) / 40);
      b0 = 1 + a * A; b1 = -2 * c; b2 = 1 - a * A; a0 = 1 + a / A; a1 = -2 * c; a2 = 1 - a / A;
    }
    return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
  }

  // filtra em círculo (duas passadas), para o fim do loop emendar no começo
  function filtrar(x, k) {
    const b0 = k[0], b1 = k[1], b2 = k[2], a1 = k[3], a2 = k[4];
    const n = x.length;
    const y = new Float32Array(n);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let p = 0; p < 2; p++) {
      for (let i = 0; i < n; i++) {
        const v = x[i];
        const o = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
        x2 = x1; x1 = v; y2 = y1; y1 = o;
        if (p) y[i] = o;
      }
    }
    return y;
  }

  // eco curto em círculo: y[n] = x[n] + g * y[n - atraso]
  function pente(x, atraso, g) {
    const n = x.length;
    const d = Math.max(1, Math.round(atraso));
    const y = new Float32Array(n);
    for (let p = 0; p < 2; p++) {
      for (let i = 0; i < n; i++) y[i] = x[i] + g * y[(i - d + n) % n];
    }
    return y;
  }

  function gerarCamada(rpmAlvo, semente) {
    const sr = TAXA;
    const rand = sorteio(semente);
    const gauss = () => (rand() + rand() + rand() - 1.5) * 1.15;
    const T = 120 / rpmAlvo; // um ciclo de quatro tempos são duas voltas
    const N = Math.max(12, Math.round(2 / T));
    const L = Math.round(N * T * sr);
    const ciclo = L / N;
    const intervalo = ciclo / 6;
    const rpm = (120 * sr) / ciclo;
    const n01 = Math.min(1, Math.max(0, (rpm - MIN) / (MAX - MIN)));

    // ordem de ignição 1-6-2-4-3-5: cilindros 1 a 3 numa bancada, 4 a 6 na outra
    const ordem = [0, 5, 1, 3, 2, 4];
    // na lenta o motor é mais irregular, entre cilindros e de um ciclo para outro
    const espalha = 1 - n01;
    const cil = [0, 1, 2, 3, 4, 5].map(() => ({ a: 1 + gauss() * (0.05 + 0.08 * espalha), f: 1 + gauss() * 0.05 }));
    const pulsos = [new Float32Array(L), new Float32Array(L)];
    const chiado = [new Float32Array(L), new Float32Array(L)];
    const variacao = 0.04 + 0.16 * espalha;
    const subida = 0.07 * intervalo;
    const queda = 0.3 * intervalo;
    const largura = Math.ceil(intervalo * 1.6);
    const tauValvula = 0.0006 * sr;

    for (let k = 0; k < N * 6; k++) {
      const c = ordem[k % 6];
      const b = c < 3 ? 0 : 1;
      const t0 = k * intervalo + gauss() * (0.004 + 0.012 * espalha) * intervalo;
      const amp = cil[c].a * (1 + gauss() * variacao);
      const sub = subida * cil[c].f;
      const qd = queda * cil[c].f;
      const i0 = Math.floor(t0);
      for (let j = 0; j < largura; j++) {
        const u = i0 + j - t0;
        if (u < 0) continue;
        let v;
        if (u < sub) {
          const z = u / sub;
          v = z * z * (3 - 2 * z);
        } else {
          v = Math.exp(-(u - sub) / qd);
        }
        // depois do pulso, a onda de sucção
        const r = (u - 0.62 * intervalo) / (0.16 * intervalo);
        v -= 0.32 * Math.exp(-r * r);
        const idx = (((i0 + j) % L) + L) % L;
        pulsos[b][idx] += amp * v;
        // chiado da válvula abrindo e do gás passando
        const e = Math.exp(-u / tauValvula) + 0.15 * Math.max(v, 0);
        chiado[b][idx] += amp * e * (rand() * 2 - 1);
      }
    }

    // coletores de cada lado: comprimentos diferentes dão o "rosnado" do boxer
    const saida = new Float32Array(L);
    const tubos = [0.0021, 0.0023];
    const altaChiado = coef("alta", 900, 0.7, sr);
    const kChiado = 0.35 + 0.25 * n01;
    for (let b = 0; b < 2; b++) {
      const rz = filtrar(chiado[b], altaChiado);
      const misto = new Float32Array(L);
      for (let i = 0; i < L; i++) misto[i] = pulsos[b][i] + kChiado * rz[i];
      const p = pente(misto, tubos[b] * sr, -0.45);
      const atraso = b ? Math.round(0.00012 * sr) : 0;
      const ganho = b ? 0.94 : 1;
      for (let i = 0; i < L; i++) saida[(i + atraso) % L] += ganho * p[i];
    }

    // silencioso: um eco mais longo
    let y = pente(saida, 0.0058 * sr, 0.28);

    // admissão: chiado que pulsa no ritmo dos disparos, forte no alto do giro
    if (n01 > 0.2) {
      let adm = new Float32Array(L);
      for (let i = 0; i < L; i++) adm[i] = rand() * 2 - 1;
      adm = filtrar(adm, coef("faixa", 1100 + 900 * n01, 3, sr));
      const fase = (2 * Math.PI) / intervalo;
      const k = 0.9 * (n01 - 0.2);
      for (let i = 0; i < L; i++) y[i] += k * adm[i] * (0.6 + 0.4 * Math.cos(fase * i));
    }

    // tira o nível médio e o que passaria do ponto ao acelerar o loop
    let media = 0;
    for (let i = 0; i < L; i++) media += y[i];
    media /= L;
    for (let i = 0; i < L; i++) y[i] -= media;
    y = filtrar(y, coef("alta", 28, 0.7, sr));
    y = filtrar(y, coef("baixa", 7500, 0.7, sr));
    y = filtrar(y, coef("baixa", 7500, 0.7, sr));

    // mesmo volume médio em todas as camadas
    let soma = 0, pico = 0;
    for (let i = 0; i < L; i++) {
      soma += y[i] * y[i];
      pico = Math.max(pico, Math.abs(y[i]));
    }
    const escala = Math.min(0.2 / Math.sqrt(soma / L), 0.95 / pico);
    for (let i = 0; i < L; i++) y[i] *= escala;
    return { dados: y, rpm, taxa: sr };
  }

  function gerarEstalo(semente) {
    const sr = TAXA;
    const r = sorteio(semente);
    const n = Math.round(sr * 0.05);
    const d = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const estalo = (r() * 2 - 1) * Math.exp(-t / 0.0022);
      const baque = Math.sin(2 * Math.PI * (90 + 70 * Math.exp(-t / 0.008)) * t) * Math.exp(-t / 0.014);
      d[i] = 0.9 * estalo + 0.7 * baque;
    }
    return { dados: filtrar(d, coef("alta", 120, 0.7, sr)), taxa: sr };
  }

  function respostaSala(ctx) {
    const sr = ctx.sampleRate;
    const n = Math.round(sr * 0.6);
    const b = ctx.createBuffer(2, n, sr);
    const r = sorteio(7);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        lp += 0.3 * (r() * 2 - 1 - lp);
        d[i] = lp * Math.exp(-t / 0.12) * Math.min(1, t / 0.004);
      }
    }
    return b;
  }

  function curvaSaturacao(k) {
    const n = 2048;
    const curva = new Float32Array(n);
    const norma = Math.tanh(k);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      curva[i] = Math.tanh(k * x) / norma;
    }
    return curva;
  }

  function paraBuffer(ctx, item) {
    const b = ctx.createBuffer(1, item.dados.length, item.taxa);
    b.copyToChannel(item.dados, 0);
    return b;
  }

  // ---------------------------------------------------------------------
  // Motor: mistura as camadas e reage a giro e carga.
  // camadas: [{ buffer, rpm, carga? }]. Funciona em AudioContext e em
  // OfflineAudioContext (o tempo t de cada chamada vem de quem chama).

  // gravado: as camadas são gravações reais, que já têm o corpo do escape e o
  // som do lugar. Aí os filtros só fecham um pouco o som quando o pé sai.
  function criarMotor(ctx, camadas, destino, gravado) {
    const rand = sorteio(11);
    const ordenadas = camadas.slice().sort((a, b) => a.rpm - b.rpm);

    const soma = ctx.createGain();
    const graves = ctx.createBiquadFilter();
    graves.type = "lowshelf"; graves.frequency.value = 140; graves.gain.value = 5;
    const corpo = ctx.createBiquadFilter();
    corpo.type = "peaking"; corpo.frequency.value = 480; corpo.Q.value = 1.1; corpo.gain.value = 3;
    const aspereza = ctx.createBiquadFilter();
    aspereza.type = "peaking"; aspereza.frequency.value = 1900; aspereza.Q.value = 1.4; aspereza.gain.value = 0;
    const brilho = ctx.createBiquadFilter();
    brilho.type = "lowpass"; brilho.Q.value = 0.6; brilho.frequency.value = 1400;
    const empurra = ctx.createGain();
    const satura = ctx.createWaveShaper();
    satura.curve = gravado ? null : curvaSaturacao(2.4);
    satura.oversample = "2x";
    const corte = ctx.createGain(); // corte de giro no limite
    const volume = ctx.createGain();
    volume.gain.value = 0.2;
    const limitador = ctx.createDynamicsCompressor();
    limitador.threshold.value = -6; limitador.knee.value = 4; limitador.ratio.value = 12;
    limitador.attack.value = 0.002; limitador.release.value = 0.12;
    const mestre = ctx.createGain();
    mestre.gain.value = 0;
    const sala = ctx.createConvolver();
    sala.buffer = respostaSala(ctx);
    const salaGanho = ctx.createGain();
    salaGanho.gain.value = gravado ? 0 : 0.1;
    if (gravado) { graves.gain.value = 0; corpo.gain.value = 0; }

    soma.connect(graves).connect(corpo).connect(aspereza).connect(brilho).connect(empurra)
      .connect(satura).connect(corte).connect(volume).connect(limitador).connect(mestre).connect(destino);
    limitador.connect(sala).connect(salaGanho).connect(mestre);

    // oscilação lenta do giro na lenta, e a queda rápida no corte de giro
    const oscila1 = ctx.createOscillator(); oscila1.frequency.value = 0.55;
    const oscila2 = ctx.createOscillator(); oscila2.frequency.value = 1.9;
    const osc1Ganho = ctx.createGain(); osc1Ganho.gain.value = 10;
    const osc2Ganho = ctx.createGain(); osc2Ganho.gain.value = 4;
    oscila1.connect(osc1Ganho);
    oscila2.connect(osc2Ganho);
    const queda = ctx.createConstantSource();
    queda.offset.value = 0;

    const t0 = ctx.currentTime;
    const vozes = ordenadas.map((c) => {
      const fonte = ctx.createBufferSource();
      fonte.buffer = c.buffer;
      fonte.loop = true;
      fonte.playbackRate.value = MIN / c.rpm;
      const g = ctx.createGain();
      g.gain.value = 0;
      osc1Ganho.connect(fonte.detune);
      osc2Ganho.connect(fonte.detune);
      queda.connect(fonte.detune);
      fonte.connect(g).connect(soma);
      fonte.start(t0, rand() * c.buffer.duration);
      return { fonte, g, rpm: c.rpm, carga: c.carga };
    });
    oscila1.start(t0); oscila2.start(t0); queda.start(t0);

    const estalos = [1, 2, 3].map((s) => paraBuffer(ctx, gerarEstalo(s)));
    const estaloGanho = ctx.createGain();
    estaloGanho.gain.value = gravado ? 0.35 : 0.55;
    estaloGanho.connect(empurra);

    // giros distintos das camadas, para a mistura
    const giros = [...new Set(vozes.map((v) => v.rpm))];

    let carga = 0;
    let peAntes = false;
    let ultimoT = null;
    let proximoCorte = 0;

    function pesoGiro(rpm, base) {
      const i = giros.indexOf(base);
      if (rpm <= giros[0]) return i === 0 ? 1 : 0;
      if (rpm >= giros[giros.length - 1]) return i === giros.length - 1 ? 1 : 0;
      for (let k = 0; k < giros.length - 1; k++) {
        const a = giros[k], b = giros[k + 1];
        if (rpm >= a && rpm <= b) {
          const x = Math.log(rpm / a) / Math.log(b / a);
          if (i === k) return Math.cos((x * Math.PI) / 2);
          if (i === k + 1) return Math.sin((x * Math.PI) / 2);
          return 0;
        }
      }
      return 0;
    }

    function estalar(t, forca) {
      const f = ctx.createBufferSource();
      f.buffer = estalos[Math.floor(rand() * estalos.length)];
      f.playbackRate.value = 0.8 + rand() * 0.5;
      const g = ctx.createGain();
      g.gain.value = forca;
      f.connect(g).connect(estaloGanho);
      f.start(t);
    }

    function definir(rpm, pe, t) {
      rpm = Math.min(MAX, Math.max(MIN, rpm));
      const dt = ultimoT === null ? 0 : Math.max(0, t - ultimoT);
      ultimoT = t;
      // pisa rápido, alivia um pouco mais devagar
      const alvo = pe ? 1 : 0;
      carga += (alvo - carga) * (1 - Math.exp(-dt / (pe ? 0.05 : 0.14)));
      const n = (rpm - MIN) / (MAX - MIN);

      for (const v of vozes) {
        let peso = pesoGiro(rpm, v.rpm);
        if (v.carga === "cheia") peso *= Math.sqrt(carga);
        else if (v.carga === "aliviada") peso *= Math.sqrt(1 - carga);
        v.fonte.playbackRate.setTargetAtTime(rpm / v.rpm, t, 0.015);
        v.g.gain.setTargetAtTime(peso, t, 0.03);
      }

      if (gravado) {
        // pé fora em giro alto: o som fica mais abafado e um pouco mais baixo
        const fecha = (1 - carga) * n;
        brilho.frequency.setTargetAtTime(18000 * Math.pow(2600 / 18000, fecha), t, 0.04);
        empurra.gain.setTargetAtTime(1 - 0.3 * fecha, t, 0.04);
      } else {
        const abre = Math.min(1, 0.25 * n + carga * (0.35 + 0.4 * n));
        brilho.frequency.setTargetAtTime(1400 * Math.pow(9000 / 1400, abre), t, 0.03);
        aspereza.gain.setTargetAtTime(-2 + 6 * carga, t, 0.03);
        empurra.gain.setTargetAtTime(0.7 + 0.9 * carga, t, 0.03);
      }
      const db = -15 + 13 * Math.pow(n, 0.7) + 4 * carga - 3 * (1 - carga) * n;
      volume.gain.setTargetAtTime(Math.pow(10, db / 20), t, 0.03);
      osc1Ganho.gain.setTargetAtTime(2 + 10 * (1 - n), t, 0.1);
      osc2Ganho.gain.setTargetAtTime(1 + 4 * (1 - n), t, 0.1);

      // no limite, a injeção corta e volta, e o giro tremula
      if (pe && rpm >= MAX - 40) {
        if (proximoCorte < t) proximoCorte = t + 0.01;
        while (proximoCorte < t + 0.12) {
          const p = proximoCorte;
          corte.gain.setValueAtTime(1, p);
          corte.gain.linearRampToValueAtTime(0.2, p + 0.006);
          corte.gain.setValueAtTime(0.2, p + 0.026);
          corte.gain.linearRampToValueAtTime(1, p + 0.034);
          queda.offset.setValueAtTime(0, p);
          queda.offset.linearRampToValueAtTime(-30, p + 0.03);
          queda.offset.linearRampToValueAtTime(0, p + 0.06);
          proximoCorte += 0.068 + rand() * 0.012;
        }
      }

      // tirar o pé em giro alto: alguns estalos no escape
      if (peAntes && !pe && rpm > 3800) {
        let tt = t + 0.06 + rand() * 0.05;
        const fim = t + 0.45 + 0.6 * n;
        while (tt < fim) {
          estalar(tt, (0.35 + 0.65 * rand()) * n);
          tt += 0.035 + rand() * 0.12;
        }
      }
      peAntes = pe;
    }

    return {
      definir,
      ligar(t) { mestre.gain.cancelScheduledValues(t); mestre.gain.setTargetAtTime(0.85, t, 0.06); },
      desligar(t) { mestre.gain.cancelScheduledValues(t); mestre.gain.setTargetAtTime(0, t, 0.12); },
      parar(t) {
        for (const v of vozes) v.fonte.stop(t);
        oscila1.stop(t); oscila2.stop(t); queda.stop(t);
        setTimeout(() => mestre.disconnect(), 100);
      },
    };
  }

  // camadas geradas: cada uma fica guardada depois de feita
  const geradas = new Map();
  function camada(rpm, i) {
    if (!geradas.has(rpm)) geradas.set(rpm, gerarCamada(rpm, 101 + i * 17));
    return geradas.get(rpm);
  }
  function camadasGeradas(ctx) {
    return BASES.map((rpm, i) => {
      const c = camada(rpm, i);
      return { buffer: paraBuffer(ctx, c), rpm: c.rpm };
    });
  }
  // gera aos poucos, sem travar a página, antes de alguém pisar no pedal
  function prepararAosPoucos() {
    let i = 0;
    const proxima = () => {
      if (i >= BASES.length) return;
      camada(BASES[i], i);
      i++;
      setTimeout(proxima, 30);
    };
    proxima();
  }

  // os arquivos são baixados quando a pessoa chega perto do motor
  let baixando = null;
  function baixarGravacoes() {
    if (!baixando) {
      baixando = Promise.all(GRAVACOES.map(async (g) => {
        const embutido = window.SOM_GRAVACOES_B64 && window.SOM_GRAVACOES_B64[g.arquivo];
        if (embutido) return Uint8Array.from(atob(embutido), (c) => c.charCodeAt(0)).buffer;
        const resposta = await fetch(g.arquivo);
        if (!resposta.ok) throw new Error(g.arquivo);
        return resposta.arrayBuffer();
      }));
      baixando.catch(() => { baixando = null; });
    }
    return baixando;
  }
  function decodificar(ctx, dados) {
    // o Safari antigo só aceita a versão com retorno de chamada
    return new Promise((ok, erro) => {
      const p = ctx.decodeAudioData(dados.slice(0), ok, erro);
      if (p && p.catch) p.catch(erro);
    });
  }
  async function camadasGravadas(ctx) {
    const arquivos = await baixarGravacoes();
    return Promise.all(GRAVACOES.map(async (g, i) => ({
      buffer: await decodificar(ctx, arquivos[i]), rpm: g.rpm, carga: g.carga,
    })));
  }

  window.SomMotor = { gerarCamada, criarMotor, camadasGeradas, camadasGravadas, MIN, MAX };

  // ---------------------------------------------------------------------
  // Na página: liga no primeiro toque no pedal e segue o conta-giros.

  const botao = document.getElementById("som");
  const secao = document.getElementById("motor");
  // o pedal também fica no cockpit ("Ao volante"): o som vale nas duas seções
  const secoesSom = [secao, document.getElementById("cockpit")].filter(Boolean);
  const Contexto = window.AudioContext || window.webkitAudioContext;
  if (!botao || !secao || !Contexto || !window.ConstantSourceNode) return;

  const ESPERA = 10; // segundos na lenta sem tocar no pedal até desligar
  let ctx = null;
  let motor = null;
  let quer = true;
  try { quer = localStorage.getItem("som-motor") !== "desligado"; } catch (e) { /* sem armazenamento */ }
  let rpm = MIN;
  let pe = false;
  let ligado = false;
  let ultimoToque = 0;
  let quadro = null;

  function mostrarBotao() {
    botao.hidden = false;
    botao.setAttribute("aria-pressed", String(quer));
    botao.querySelector(".som__texto").textContent = quer ? "Som ligado" : "Som desligado";
  }

  function criarContexto() {
    ctx = new Contexto({ latencyHint: "interactive" });
    // toca mesmo com o iPhone no silencioso, já que a pessoa pediu o som
    if (navigator.audioSession) {
      try { navigator.audioSession.type = "playback"; } catch (e) { /* sem suporte */ }
    }
  }

  // No celular, o navegador só libera o áudio quando o dedo sai da tela.
  // Por isso o áudio é liberado no primeiro toque em qualquer lugar da
  // página, e fica pausado até alguém pisar no pedal.
  let destravado = false;
  function destravar() {
    if (!quer || destravado) return;
    if (!ctx) criarContexto();
    ctx.resume().then(() => {
      destravado = true;
      if (!ligado) ctx.suspend();
    }, () => {});
  }
  ["pointerup", "touchend", "keydown"].forEach((ev) =>
    document.addEventListener(ev, destravar, { capture: true, passive: true }));

  // Com gravações, o motor só é montado quando elas estão prontas (é rápido,
  // porque já foram baixadas). Se falharem, entra o som gerado.
  let montando = false;
  let semGravacoes = !GRAVACOES.length;
  let querLigado = false;
  function montarMotor() {
    if (semGravacoes) {
      motor = criarMotor(ctx, camadasGeradas(ctx), ctx.destination);
      return;
    }
    if (montando) return;
    montando = true;
    camadasGravadas(ctx).then((camadas) => {
      motor = criarMotor(ctx, camadas, ctx.destination, true);
    }, () => {
      semGravacoes = true;
      motor = criarMotor(ctx, camadasGeradas(ctx), ctx.destination);
    }).then(() => {
      montando = false;
      if (querLigado && quer) ligar();
    });
  }

  function ligar() {
    if (!ctx) criarContexto();
    ctx.resume();
    querLigado = true;
    if (!motor) {
      montarMotor();
      if (!motor) return;
    }
    ultimoToque = ctx.currentTime;
    if (!ligado) {
      ligado = true;
      motor.definir(rpm, pe, ctx.currentTime);
      motor.ligar(ctx.currentTime);
      if (!quadro) quadro = requestAnimationFrame(passo);
    }
  }

  function desligar() {
    querLigado = false;
    if (!ligado) return;
    ligado = false;
    motor.desligar(ctx.currentTime);
  }

  function passo() {
    quadro = null;
    if (!motor) return;
    const t = ctx.currentTime;
    if (pe) ultimoToque = t;
    if (ligado && !pe && rpm <= MIN + 5 && t - ultimoToque > ESPERA) desligar();
    motor.definir(rpm, pe, t);
    if (ligado) {
      quadro = requestAnimationFrame(passo);
    } else {
      // deixa o som sumir e pausa o áudio
      setTimeout(() => { if (!ligado && ctx.state === "running") ctx.suspend(); }, 800);
    }
  }

  window.addEventListener("rpm", (e) => { rpm = MIN + e.detail * (MAX - MIN); });
  window.addEventListener("pedal", (e) => {
    pe = e.detail;
    if (pe && quer) ligar();
  });

  botao.addEventListener("click", () => {
    quer = !quer;
    try { localStorage.setItem("som-motor", quer ? "ligado" : "desligado"); } catch (e) { /* sem armazenamento */ }
    mostrarBotao();
    if (quer) ligar();
    else desligar();
  });

  // perto do motor, as camadas vão sendo geradas
  const perto = new IntersectionObserver((itens) => {
    if (!itens.some((item) => item.isIntersecting)) return;
    if (semGravacoes) prepararAosPoucos();
    else baixarGravacoes().catch(() => {});
  }, { rootMargin: "600px 0px" });
  secoesSom.forEach((s) => perto.observe(s));
  // quando o motor e o cockpit saem da tela, ou a aba fica escondida, o som some
  const naTela = new Set();
  const longe = new IntersectionObserver((itens) => {
    for (const item of itens) {
      if (item.isIntersecting) naTela.add(item.target);
      else naTela.delete(item.target);
    }
    if (!naTela.size) desligar();
  }, { rootMargin: "-15% 0px" });
  secoesSom.forEach((s) => longe.observe(s));
  document.addEventListener("visibilitychange", () => { if (document.hidden) desligar(); });

  mostrarBotao();
})();
