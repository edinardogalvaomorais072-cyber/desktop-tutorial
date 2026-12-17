// Configurador de cores: troca a pintura, as rodas e as pinças ao vivo.
// Só muda cor e acabamento dos materiais que o modelo já tem: nada novo é
// carregado, então pesa o mesmo no celular.
//
// A pintura nova entra como uma onda que corre da frente para a traseira,
// com um brilho fino na borda. Rodas e pinças mudam num esmaecer curto.
import { Color, Matrix4 } from "three";

// null = como veio no modelo
export const OPCOES = {
  pintura: {
    grafite: null,
    branco: { cor: 0xd2d4d0, rug: 0.28 },
    verde: { cor: 0x5f9c2b, rug: 0.3 },
    laranja: { cor: 0xd8561b, rug: 0.3 },
    preto: { cor: 0x09090a, rug: 0.18 },
    azul: { cor: 0x0c1734, met: 0.25, rug: 0.24 },
    // vermelho metálico, tirado da foto que o Edinardo mandou (só a cor)
    vermelho: { cor: 0xa80b0d, met: 0.35, rug: 0.24 },
  },
  rodas: {
    // cromada = o material base (CROMO); a preta é a cor que veio no modelo.
    // A combinação com que o site abre é a marcada no HTML do "Monte o seu".
    cromada: null,
    preta: { cor: 0x070809, met: 0.55, rug: 0.38 },
    prata: { cor: 0xb3b8be, met: 0.85, rug: 0.28 },
    bronze: { cor: 0x6c5032, met: 0.8, rug: 0.34 },
  },
  pincas: {
    vermelha: null,
    amarela: { cor: 0xe0a80c, met: 0, rug: 0.35 },
    preta: { cor: 0x141415, met: 0, rug: 0.4 },
    verde: { cor: 0x5f9c2b, met: 0, rug: 0.35 },
  },
};

const CROMO = { cor: 0xdde1e6, met: 1, rug: 0.05, reflexo: 1.35 };

const DURACAO_ONDA = 1.5; // segundos
const DURACAO_ESMAECER = 0.6;
const suave = (t) => t * t * (3 - 2 * t);

export function prepararCores(raiz, caixa) {
  let pintura = null, roda = null, pinca = null;
  raiz.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const nome = o.material.name;
    if (nome === "Pintura") pintura = o.material;
    else if (nome === "Roda") roda = o.material;
    else if (nome === "Pinca") {
      // modelo Weissach: a pinça já vem com material próprio, mas branca com a
      // textura de sombra e o letreiro; o vermelho de saída é o das outras pinças
      pinca = o.material;
      if (pinca.map && pinca.color.getHex() === 0xffffff) pinca.color.setHex(0xc8261d);
    } else if (nome === "Vermelho" && /caliper/i.test(o.name)) {
      // as pinças ganham um material próprio, para os detalhes vermelhos
      // do resto do carro (cintos, costuras, asa) continuarem vermelhos
      if (!pinca) { pinca = o.material.clone(); pinca.name = "Pinca"; }
      o.material = pinca;
    } else if (nome === "ext_Decal_Paint") {
      // modelo Weissach: a faixa lateral "GT3 RS" vem branca; o Edinardo pediu
      // preta. A textura é branca com as letras vazadas, então a cor do
      // material vira a cor da faixa e as letras continuam mostrando a pintura.
      o.material.color.setHex(0x101012);
      o.material.roughness = 0.45;
    }
  });

  // rodas cromadas: metal claro e quase espelhado, refletindo o estúdio
  if (roda) {
    roda.color.setHex(CROMO.cor);
    roda.metalness = CROMO.met;
    roda.roughness = CROMO.rug;
    roda.envMapIntensity = CROMO.reflexo;
  }

  const original = (m) => m && { cor: m.color.clone(), met: m.metalness, rug: m.roughness };
  const base = { pintura: original(pintura), rodas: original(roda), pincas: original(pinca) };
  const valor = (parte, id) => {
    const o = OPCOES[parte][id];
    if (!o) return base[parte];
    return { cor: new Color(o.cor), met: o.met ?? base[parte].met, rug: o.rug ?? base[parte].rug };
  };

  // Pintura: a mistura entre a cor antiga e a nova é feita no shader, pela
  // posição de cada ponto ao longo do carro.
  const u = {
    uCorDe: { value: new Color() }, uCorPara: { value: new Color() },
    uRugDe: { value: 0.5 }, uRugPara: { value: 0.5 },
    uMetDe: { value: 0 }, uMetPara: { value: 0 },
    uOnda: { value: 1 }, uFrente: { value: caixa.max.z }, uTras: { value: caixa.min.z },
    uRaizInv: { value: new Matrix4() },
  };
  if (pintura) {
    u.uCorDe.value.copy(pintura.color); u.uCorPara.value.copy(pintura.color);
    u.uRugDe.value = u.uRugPara.value = pintura.roughness;
    u.uMetDe.value = u.uMetPara.value = pintura.metalness;
    pintura.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nuniform mat4 uRaizInv;\nvarying float vCompr;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvCompr = (uRaizInv * modelMatrix * vec4(transformed, 1.0)).z;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", `#include <common>
uniform vec3 uCorDe;
uniform vec3 uCorPara;
uniform float uRugDe, uRugPara, uMetDe, uMetPara, uOnda, uFrente, uTras;
varying float vCompr;`)
        .replace("#include <color_fragment>", `#include <color_fragment>
float compr = (uFrente - vCompr) / (uFrente - uTras); // 0 no nariz, 1 na traseira
float frenteOnda = uOnda * 1.3 - 0.15;
float novaCor = 1.0 - smoothstep(frenteOnda - 0.15, frenteOnda + 0.15, compr);
diffuseColor.rgb = mix(uCorDe, uCorPara, novaCor);`)
        .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
roughnessFactor = mix(uRugDe, uRugPara, novaCor);`)
        .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
metalnessFactor = mix(uMetDe, uMetPara, novaCor);`)
        .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
totalEmissiveRadiance += vec3(0.85, 0.9, 1.0) * 0.05 * sin(3.14159 * uOnda) * (1.0 - smoothstep(0.0, 0.06, abs(compr - frenteOnda)));`);
    };
    pintura.customProgramCacheKey = () => "pintura-onda";
    pintura.needsUpdate = true;
  }

  const esmaecer = {
    rodas: { mat: roda, de: base.rodas, para: base.rodas, t: 1 },
    pincas: { mat: pinca, de: base.pincas, para: base.pincas, t: 1 },
  };
  let onda = 1;
  let instantaneo = false;

  function escolher(parte, id, semAnimar) {
    if (!OPCOES[parte] || !(id in OPCOES[parte])) return;
    instantaneo = !!semAnimar;
    const v = valor(parte, id);
    if (!v) return;
    if (parte === "pintura" && pintura) {
      // se a onda anterior não terminou, ela termina de uma vez
      u.uCorDe.value.copy(u.uCorPara.value);
      u.uRugDe.value = u.uRugPara.value;
      u.uMetDe.value = u.uMetPara.value;
      u.uCorPara.value.copy(v.cor);
      u.uRugPara.value = v.rug;
      u.uMetPara.value = v.met;
      pintura.color.copy(v.cor);
      onda = 0;
    } else if (esmaecer[parte]?.mat) {
      const e = esmaecer[parte];
      e.de = { cor: e.mat.color.clone(), met: e.mat.metalness, rug: e.mat.roughness };
      e.para = v;
      e.t = 0;
    }
  }

  // avança as transições; devolve true enquanto alguma ainda anda
  function animar(dt, raizAtual) {
    u.uRaizInv.value.copy(raizAtual.matrixWorld).invert();
    let andando = false;
    if (onda < 1) {
      onda = instantaneo ? 1 : Math.min(1, onda + dt / DURACAO_ONDA);
      andando = true;
    }
    u.uOnda.value = onda;
    for (const e of Object.values(esmaecer)) {
      if (!e.mat || e.t >= 1) continue;
      e.t = instantaneo ? 1 : Math.min(1, e.t + dt / DURACAO_ESMAECER);
      const k = suave(e.t);
      e.mat.color.copy(e.de.cor).lerp(e.para.cor, k);
      e.mat.metalness = e.de.met + (e.para.met - e.de.met) * k;
      e.mat.roughness = e.de.rug + (e.para.rug - e.de.rug) * k;
      andando = true;
    }
    return andando;
  }

  return { escolher, animar };
}

// Foto da configuração: o fundo do estúdio (que na página é CSS) é
// redesenhado atrás do carro, com a legenda embaixo.
export function comporFoto(carro, horizonte, luzX, legenda) {
  const w = carro.width, h = carro.height;
  const tela = document.createElement("canvas");
  tela.width = w; tela.height = h;
  const c = tela.getContext("2d");
  const vh = h / 100;

  const parede = c.createLinearGradient(0, 0, 0, horizonte);
  // mesma garagem do CSS (.estudio): parede quase preta e chão de concreto escuro
  parede.addColorStop(0, "#060607");
  parede.addColorStop(Math.max(0, 1 - 40 * vh / horizonte), "#0a0b0c");
  parede.addColorStop(Math.max(0, 1 - 6 * vh / horizonte), "#111215");
  parede.addColorStop(1, "#131417");
  c.fillStyle = parede;
  c.fillRect(0, 0, w, horizonte);
  const softbox = c.createRadialGradient(luzX, horizonte - 34 * vh, 0, luzX, horizonte - 34 * vh, 0.52 * w * 0.7);
  softbox.addColorStop(0, "rgba(176,190,214,.1)");
  softbox.addColorStop(1, "rgba(176,190,214,0)");
  c.fillStyle = softbox;
  c.fillRect(0, 0, w, horizonte);

  const topoChao = horizonte - 1.6 * vh;
  const chao = c.createLinearGradient(0, topoChao, 0, h);
  chao.addColorStop(0, "#131416");
  chao.addColorStop(Math.min(1, 3.5 * vh / (h - topoChao)), "#18191c");
  chao.addColorStop(Math.min(1, 18 * vh / (h - topoChao)), "#17181b");
  chao.addColorStop(1, "#0e0f10");
  c.fillStyle = chao;
  c.fillRect(0, topoChao, w, h - topoChao);
  // a curva do fundo infinito: a parede se desfaz no chão, sem linha
  const curva = c.createLinearGradient(0, topoChao, 0, topoChao + 3.2 * vh);
  curva.addColorStop(0, "#131417");
  curva.addColorStop(1, "rgba(19,20,23,0)");
  c.fillStyle = curva;
  c.fillRect(0, topoChao, w, 3.2 * vh);

  c.drawImage(carro, 0, 0);

  const vinheta = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.45, w / 2, h / 2, Math.hypot(w, h) * 0.55);
  vinheta.addColorStop(0, "rgba(10,11,12,0)");
  vinheta.addColorStop(1, "rgba(10,11,12,.5)");
  c.fillStyle = vinheta;
  c.fillRect(0, 0, w, h);

  const m = Math.round(w * 0.04);
  c.textBaseline = "alphabetic";
  c.fillStyle = "#e7e6e1";
  c.font = `600 ${Math.round(h * 0.036)}px "Barlow Semi Condensed", "Arial Narrow", sans-serif`;
  c.fillText(legenda, m, h - m - Math.round(h * 0.034));
  c.fillStyle = "#9a9ea3";
  c.font = `500 ${Math.round(h * 0.021)}px Barlow, system-ui, sans-serif`;
  c.fillText("Estudo conceitual não oficial", m, h - m);

  return new Promise((pronto) => tela.toBlob(pronto, "image/jpeg", 0.92));
}
