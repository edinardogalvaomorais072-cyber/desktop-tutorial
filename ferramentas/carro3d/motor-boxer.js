// Motor boxer de seis cilindros do "Por dentro do boxer", modelado aqui mesmo
// com formas simples (sem arquivo para baixar). É uma ilustração própria,
// inspirada no 4.0 aspirado do GT3 RS: coletor de admissão preto por cima,
// uma borboleta por cilindro, corpo de borboleta e polias com correia na
// frente, câmbio acoplado atrás e coletores de escape por baixo. Sem logos.
//
// Eixos: o virabrequim corre em z. A frente do motor (polias) fica em -z e o
// câmbio em +z. Os cilindros deitam para os lados: -x é a bancada esquerda e
// +x a direita. O chão fica em y = 0.
//
// Os grupos têm os nomes que o motor3d.js separa na rolagem: Bloco, Tampa,
// Cilindros_Esquerda, Cilindros_Direita e Escape.
import {
  Group, Mesh, MeshStandardMaterial, MeshPhysicalMaterial, CylinderGeometry, TorusGeometry,
  TubeGeometry, CatmullRomCurve3, CubicBezierCurve3, Vector3, Vector2,
  ExtrudeGeometry, Shape, LatheGeometry, BufferGeometry, Float32BufferAttribute, CanvasTexture,
  RepeatWrapping, SRGBColorSpace, Matrix4, Euler, Quaternion,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Textura de ruído fino: tira o ar de plástico liso do alumínio fundido.
function ruido(lado, forca) {
  const tela = document.createElement("canvas");
  tela.width = tela.height = lado;
  const c = tela.getContext("2d");
  const img = c.createImageData(lado, lado);
  let s = 11;
  for (let i = 0; i < lado * lado; i++) {
    s = (s * 16807) % 2147483647;
    const v = 255 - Math.floor((s / 2147483647) * forca);
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  const tex = new CanvasTexture(tela);
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function materiais(celular) {
  const grao = ruido(celular ? 64 : 128, 70);
  const fundido = (cor, rugosidade) => new MeshStandardMaterial({
    color: cor, metalness: 0.85, roughness: rugosidade, roughnessMap: grao,
  });
  const plastico = celular
    ? new MeshStandardMaterial({ color: 0x0f1012, roughness: 0.55, metalness: 0 })
    : new MeshPhysicalMaterial({ color: 0x0f1012, roughness: 0.5, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.45 });
  return {
    bloco: fundido(0xa9adb1, 0.62),       // alumínio fundido do bloco e dos cabeçotes
    cambio: fundido(0xc9c4b8, 0.66),      // carcaça do câmbio, um pouco mais quente
    usinado: new MeshStandardMaterial({ color: 0xd9dcdf, metalness: 1, roughness: 0.28 }),
    escuro: new MeshStandardMaterial({ color: 0x3b3e43, metalness: 0.9, roughness: 0.38 }),
    tampas: new MeshStandardMaterial({ color: 0x1b1c1f, metalness: 0.35, roughness: 0.6, roughnessMap: grao }),
    plastico,
    borracha: new MeshStandardMaterial({ color: 0x0b0b0c, metalness: 0, roughness: 0.92 }),
    escape: new MeshStandardMaterial({ color: 0xcfc8bd, metalness: 1, roughness: 0.3 }),
    parafuso: new MeshStandardMaterial({ color: 0x8d9095, metalness: 1, roughness: 0.35 }),
  };
}

// Junta as formas de cada grupo por material: poucas malhas, desenho leve.
class Oficina {
  constructor(mat) { this.mat = mat; this.pecas = {}; }
  por(grupo, material, geo, { pos = [0, 0, 0], rot = [0, 0, 0], esc = [1, 1, 1] } = {}) {
    const m = new Matrix4().compose(new Vector3(...pos), new Quaternion().setFromEuler(new Euler(...rot)), new Vector3(...esc));
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.applyMatrix4(m);
    for (const nome of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(nome)) g.deleteAttribute(nome);
    if (!g.attributes.uv) g.setAttribute("uv", new Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    ((this.pecas[grupo] ||= {})[material] ||= []).push(g);
  }
  montar() {
    const raiz = new Group();
    raiz.name = "Motor";
    for (const grupo in this.pecas) {
      const g = new Group();
      g.name = grupo;
      for (const material in this.pecas[grupo]) {
        const malha = new Mesh(mergeGeometries(this.pecas[grupo][material]), this.mat[material]);
        malha.name = `${grupo}_${material}`;
        g.add(malha);
      }
      raiz.add(g);
    }
    return raiz;
  }
}

const caixa = (x, y, z, r = 0.012, seg = 3) => new RoundedBoxGeometry(x, y, z, seg, r);
const cilindro = (r, h, lados = 32, r2 = r) => new CylinderGeometry(r2, r, h, lados, 1);
// cilindro deitado no eixo z (polias, flanges) ou x (bujões, cilindros)
const EM_Z = [Math.PI / 2, 0, 0];
const EM_X = [0, 0, Math.PI / 2];

// polia com canais (perfil feito no torno)
function polia(r, largura, canais = 5) {
  const p = [new Vector2(0, -largura / 2), new Vector2(r * 0.92, -largura / 2), new Vector2(r, -largura / 2 + 0.002)];
  for (let i = 0; i < canais; i++) {
    const y0 = -largura / 2 + 0.004 + (i * (largura - 0.008)) / canais;
    const passo = (largura - 0.008) / canais;
    p.push(new Vector2(r, y0), new Vector2(r * 0.965, y0 + passo / 2), new Vector2(r, y0 + passo));
  }
  p.push(new Vector2(r, largura / 2 - 0.002), new Vector2(r * 0.92, largura / 2), new Vector2(r * 0.32, largura / 2),
    new Vector2(r * 0.3, largura / 2 + 0.006), new Vector2(0, largura / 2 + 0.006));
  return new LatheGeometry(p, 40);
}

// peças de chapa fundida: um pouco de chanfro nas bordas
const LIGA = { depth: 0.035, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 10 };
const tubo = (pontos, r, seg = 40, lados = 14) => new TubeGeometry(new CatmullRomCurve3(pontos.map((p) => new Vector3(...p))), seg, r, lados, false);

export function criarMotor({ celular = false } = {}) {
  const mat = materiais(celular);
  const of = new Oficina(mat);
  const Z_CIL = [-0.29, -0.11, 0.07]; // um cilindro de cada lado em cada posição

  // ---------------- Bloco: cárter, frente com polias, câmbio ----------------
  of.por("Bloco", "bloco", caixa(0.27, 0.3, 0.6, 0.03), { pos: [0, 0.29, -0.11] });
  // nervuras do cárter, entre as bancadas
  for (let i = 0; i < 6; i++) of.por("Bloco", "bloco", caixa(0.29, 0.012, 0.5, 0.004), { pos: [0, 0.17 + i * 0.04, -0.11] });
  // cárter seco: bandeja rasa embaixo, com aletas
  of.por("Bloco", "bloco", caixa(0.36, 0.06, 0.52, 0.015), { pos: [0, 0.1, -0.12] });
  for (let i = 0; i < 9; i++) of.por("Bloco", "bloco", caixa(0.004, 0.04, 0.48, 0.0015), { pos: [-0.16 + i * 0.04, 0.06, -0.12] });
  // tampa da frente do bloco (as das correntes de comando vão com cada bancada)
  const frente = new Shape();
  frente.moveTo(-0.135, 0.16); frente.lineTo(0.135, 0.16); frente.lineTo(0.135, 0.42); frente.lineTo(0.12, 0.42);
  frente.quadraticCurveTo(0.1, 0.5, 0, 0.5); frente.quadraticCurveTo(-0.1, 0.5, -0.12, 0.42);
  frente.lineTo(-0.135, 0.42); frente.lineTo(-0.135, 0.16);
  of.por("Bloco", "bloco", new ExtrudeGeometry(frente, LIGA), { pos: [0, 0, -0.455] });
  for (const [x, y] of [[-0.11, 0.18], [0.11, 0.18], [-0.11, 0.4], [0.11, 0.4], [0, 0.48]]) {
    of.por("Bloco", "parafuso", cilindro(0.007, 0.012, 6), { pos: [x, y, -0.468], rot: EM_Z });
  }
  // polias: virabrequim (com amortecedor), alternador, compressor do ar, bomba d'água, esticador
  const POLIAS = [[0, 0.24, 0.078], [0.25, 0.47, 0.042], [-0.27, 0.33, 0.052], [0.14, 0.35, 0.046], [-0.1, 0.43, 0.03], [0.3, 0.25, 0.028]];
  const zp = -0.49;
  // amortecedor de vibração do virabrequim, atrás da polia
  of.por("Bloco", "escuro", cilindro(0.074, 0.02, 48), { pos: [0, 0.24, zp + 0.03], rot: EM_Z });
  // corpos do alternador e do compressor, atrás das polias
  of.por("Bloco", "usinado", cilindro(0.06, 0.12, 32), { pos: [0.25, 0.47, zp + 0.08], rot: EM_Z });
  for (let i = 0; i < 8; i++) of.por("Bloco", "escuro", cilindro(0.062, 0.004, 32), { pos: [0.25, 0.47, zp + 0.04 + i * 0.012], rot: EM_Z });
  // (as polias e a correia giram: ficam em vivos(), lá embaixo)
  // mangueiras de água da bomba até os cabeçotes
  of.por("Bloco", "borracha", tubo([[0.14, 0.35, -0.47], [0.2, 0.4, -0.5], [0.3, 0.44, -0.47], [0.34, 0.43, -0.42]], 0.014));
  of.por("Bloco", "borracha", tubo([[0.12, 0.3, -0.47], [0.02, 0.36, -0.52], [-0.2, 0.43, -0.5], [-0.33, 0.43, -0.42]], 0.014));
  // filtro de óleo
  of.por("Bloco", "escuro", cilindro(0.04, 0.09, 32), { pos: [0.12, 0.08, 0.2], rot: EM_X });
  // câmbio: carcaça da embreagem (cone) e caixa, com nervuras e saídas para as rodas
  of.por("Bloco", "cambio", new LatheGeometry([new Vector2(0, 0), new Vector2(0.2, 0), new Vector2(0.205, 0.01), new Vector2(0.17, 0.16), new Vector2(0, 0.16)], 48), { pos: [0, 0.28, 0.19], rot: [Math.PI / 2, 0, 0] });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    of.por("Bloco", "cambio", caixa(0.012, 0.03, 0.15, 0.004), { pos: [Math.cos(a) * 0.19, 0.28 + Math.sin(a) * 0.19, 0.27], rot: [0, 0, a] });
  }
  of.por("Bloco", "cambio", caixa(0.25, 0.25, 0.36, 0.05, 4), { pos: [0, 0.27, 0.52] });
  of.por("Bloco", "cambio", caixa(0.2, 0.12, 0.2, 0.03), { pos: [0, 0.14, 0.5] });
  for (let i = 0; i < 4; i++) of.por("Bloco", "cambio", caixa(0.27, 0.012, 0.012, 0.004), { pos: [0, 0.18 + i * 0.06, 0.4 + i * 0.05] });
  for (const s of [-1, 1]) {
    of.por("Bloco", "cambio", cilindro(0.06, 0.06, 32), { pos: [s * 0.15, 0.24, 0.5], rot: EM_X });
    of.por("Bloco", "escuro", cilindro(0.045, 0.03, 32), { pos: [s * 0.19, 0.24, 0.5], rot: EM_X });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      of.por("Bloco", "parafuso", cilindro(0.006, 0.012, 6), { pos: [s * 0.205, 0.24 + Math.cos(a) * 0.032, 0.5 + Math.sin(a) * 0.032], rot: EM_X });
    }
  }
  // trambulador do câmbio em cima
  of.por("Bloco", "escuro", caixa(0.08, 0.05, 0.1, 0.01), { pos: [0, 0.42, 0.6] });
  of.por("Bloco", "usinado", cilindro(0.012, 0.08, 16), { pos: [0.02, 0.46, 0.64], rot: [0.5, 0, 0] });

  // ---------------- Bancadas de cilindros (esquerda -x, direita +x) ----------------
  for (const [grupo, s] of [["Cilindros_Esquerda", -1], ["Cilindros_Direita", 1]]) {
    // tampa da corrente de comando, na frente da bancada
    const corrente = new Shape();
    corrente.moveTo(s * 0.135, 0.16); corrente.lineTo(s * 0.37, 0.16); corrente.quadraticCurveTo(s * 0.41, 0.16, s * 0.41, 0.2);
    corrente.lineTo(s * 0.41, 0.38); corrente.quadraticCurveTo(s * 0.41, 0.42, s * 0.37, 0.42); corrente.lineTo(s * 0.135, 0.42); corrente.lineTo(s * 0.135, 0.16);
    of.por(grupo, "bloco", new ExtrudeGeometry(corrente, LIGA), { pos: [0, 0, -0.455] });
    for (const [x, y] of [[0.39, 0.18], [0.39, 0.4], [0.22, 0.17], [0.22, 0.41]]) {
      of.por(grupo, "parafuso", cilindro(0.007, 0.012, 6), { pos: [s * x, y, -0.468], rot: EM_Z });
    }
    // camisa d'água com os três cilindros marcados
    of.por(grupo, "bloco", caixa(0.13, 0.2, 0.56, 0.025), { pos: [s * 0.2, 0.29, -0.11] });
    for (const z of Z_CIL) of.por(grupo, "bloco", cilindro(0.088, 0.13, 40), { pos: [s * 0.2, 0.29, z], rot: EM_X });
    // cabeçote
    of.por(grupo, "bloco", caixa(0.08, 0.26, 0.6, 0.02), { pos: [s * 0.305, 0.29, -0.11] });
    for (let i = 0; i < 4; i++) of.por(grupo, "bloco", caixa(0.084, 0.012, 0.012, 0.004), { pos: [s * 0.305, 0.17 + i * 0.08, 0.2] });
    // tampa de válvulas com os dois comandos (admissão em cima, escape embaixo)
    of.por(grupo, "tampas", caixa(0.05, 0.22, 0.56, 0.02), { pos: [s * 0.37, 0.29, -0.11] });
    for (const y of [0.345, 0.235]) of.por(grupo, "tampas", cilindro(0.048, 0.54, 40), { pos: [s * 0.37, y, -0.11], rot: EM_Z });
    for (let i = 0; i < 7; i++) of.por(grupo, "tampas", caixa(0.012, 0.006, 0.5, 0.002), { pos: [s * 0.416, 0.21 + i * 0.026, -0.11] });
    // bobinas das velas, entre os comandos
    for (const z of Z_CIL) {
      of.por(grupo, "plastico", cilindro(0.022, 0.05, 24), { pos: [s * 0.43, 0.29, z], rot: EM_X });
      of.por(grupo, "plastico", caixa(0.03, 0.02, 0.04, 0.005), { pos: [s * 0.455, 0.305, z + 0.012] });
    }
    // parafusos da tampa
    for (const z of [-0.38, -0.2, -0.02, 0.15]) for (const y of [0.19, 0.39]) {
      of.por(grupo, "parafuso", cilindro(0.006, 0.01, 6), { pos: [s * 0.398, y, z], rot: EM_X });
    }
    // chicote das bobinas
    of.por(grupo, "borracha", tubo([[s * 0.46, 0.32, -0.36], [s * 0.465, 0.325, -0.11], [s * 0.46, 0.32, 0.12]], 0.007));
    // borboletas individuais sobre o cabeçote (onde os dutos do coletor encaixam)
    for (const z of Z_CIL) {
      of.por(grupo, "usinado", cilindro(0.034, 0.05, 32), { pos: [s * 0.3, 0.445, z] });
      of.por(grupo, "escuro", cilindro(0.038, 0.012, 32), { pos: [s * 0.3, 0.425, z] });
    }
    // haste das borboletas, ligando as três
    of.por(grupo, "escuro", cilindro(0.006, 0.42, 12), { pos: [s * 0.338, 0.45, -0.11], rot: EM_Z });
  }

  // ---------------- Tampa: coletor de admissão preto e caixa do filtro ----------------
  // câmara central nervurada, sobre o bloco
  of.por("Tampa", "plastico", caixa(0.32, 0.12, 0.5, 0.05, 4), { pos: [0, 0.57, -0.12] });
  of.por("Tampa", "plastico", caixa(0.22, 0.06, 0.44, 0.03, 4), { pos: [0, 0.64, -0.12] });
  for (let i = 0; i < 10; i++) of.por("Tampa", "plastico", caixa(0.3, 0.035, 0.012, 0.005), { pos: [0, 0.645, -0.32 + i * 0.044] });
  for (const s of [-1, 1]) of.por("Tampa", "plastico", caixa(0.012, 0.05, 0.44, 0.005), { pos: [s * 0.12, 0.64, -0.12] });
  // dutos: um para cada borboleta, descendo da câmara até o cabeçote
  for (const s of [-1, 1]) for (const z of Z_CIL) {
    const curva = new CubicBezierCurve3(new Vector3(s * 0.14, 0.57, z), new Vector3(s * 0.22, 0.6, z), new Vector3(s * 0.3, 0.56, z), new Vector3(s * 0.3, 0.47, z));
    of.por("Tampa", "plastico", new TubeGeometry(curva, 20, 0.036, 20, false));
    of.por("Tampa", "plastico", cilindro(0.042, 0.02, 32), { pos: [s * 0.3, 0.475, z] });
  }
  // corpo de borboleta principal na frente, com a entrada de ar redonda
  of.por("Tampa", "plastico", caixa(0.16, 0.12, 0.08, 0.03), { pos: [0, 0.56, -0.39] });
  of.por("Tampa", "usinado", cilindro(0.055, 0.07, 40), { pos: [0, 0.55, -0.45], rot: EM_Z });
  of.por("Tampa", "escuro", new TorusGeometry(0.056, 0.008, 12, 40), { pos: [0, 0.55, -0.486] });
  of.por("Tampa", "borracha", cilindro(0.046, 0.004, 40), { pos: [0, 0.55, -0.481], rot: EM_Z });
  of.por("Tampa", "escuro", caixa(0.05, 0.06, 0.04, 0.008), { pos: [0.075, 0.55, -0.45] });
  // duto grande que sai da câmara, passa por cima e desce até a caixa do filtro sobre o câmbio
  of.por("Tampa", "plastico", tubo([[0, 0.62, 0.08], [0, 0.7, 0.2], [0.02, 0.69, 0.32], [0.04, 0.64, 0.4]], 0.058, 40, 24));
  of.por("Tampa", "bloco", caixa(0.26, 0.1, 0.22, 0.03, 4), { pos: [0.03, 0.62, 0.5] });
  of.por("Tampa", "bloco", caixa(0.24, 0.02, 0.2, 0.008), { pos: [0.03, 0.675, 0.5] });
  for (const [x, z] of [[-0.08, 0.41], [0.14, 0.41], [-0.08, 0.59], [0.14, 0.59]]) of.por("Tampa", "parafuso", cilindro(0.008, 0.012, 6), { pos: [x, 0.69, z] });

  // ---------------- Escape: coletores por baixo e silencioso na frente ----------------
  for (const s of [-1, 1]) {
    Z_CIL.forEach((z, i) => {
      of.por("Escape", "escape", tubo([[s * 0.3, 0.16, z], [s * 0.3, 0.09, z - 0.01], [s * (0.27 - i * 0.02), 0.05, z - 0.08], [s * 0.2, 0.045, -0.36], [s * 0.18, 0.05, -0.47]], 0.019, 48, 14));
      of.por("Escape", "escape", caixa(0.05, 0.012, 0.06, 0.004), { pos: [s * 0.3, 0.155, z] });
    });
    // coletor juntando os três e indo para o silencioso
    of.por("Escape", "escape", tubo([[s * 0.18, 0.05, -0.47], [s * 0.17, 0.06, -0.54], [s * 0.15, 0.08, -0.58]], 0.03, 16, 18));
  }
  // catalisadores curtos na ponta de cada lado
  for (const s of [-1, 1]) {
    of.por("Escape", "escape", cilindro(0.042, 0.11, 32), { pos: [s * 0.15, 0.08, -0.63], rot: EM_Z });
    of.por("Escape", "borracha", cilindro(0.034, 0.002, 32), { pos: [s * 0.15, 0.08, -0.686], rot: EM_Z });
  }

  const raiz = of.montar();
  vivos(raiz, mat, { POLIAS, zp, Z_CIL, celular });
  return raiz;
}

// ---------------- Peças que se mexem ----------------
// Correia: a fita que contorna as polias (casca convexa dos círculos), com
// marquinhas que andam junto com ela. u cresce ao longo do comprimento.
function fitaCorreia(polias, z, largura, espessura) {
  const pts = [];
  for (const [x, y, r] of polias) for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    pts.push([x + Math.cos(a) * (r + espessura / 2), y + Math.sin(a) * (r + espessura / 2)]);
  }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cruz = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const baixo = [], cima = [];
  for (const p of pts) { while (baixo.length >= 2 && cruz(baixo.at(-2), baixo.at(-1), p) <= 0) baixo.pop(); baixo.push(p); }
  for (const p of [...pts].reverse()) { while (cima.length >= 2 && cruz(cima.at(-2), cima.at(-1), p) <= 0) cima.pop(); cima.push(p); }
  const casca = baixo.slice(0, -1).concat(cima.slice(0, -1)); // sentido anti-horário
  const n = casca.length;
  const pos = [], nor = [], uv = [];
  let comprimento = 0;
  const us = [0];
  for (let i = 1; i <= n; i++) { comprimento += Math.hypot(casca[i % n][0] - casca[i - 1][0], casca[i % n][1] - casca[i - 1][1]); us.push(comprimento); }
  const fora = (i) => {
    const a = casca[(i - 1 + n) % n], b = casca[(i + 1) % n];
    const tx = b[0] - a[0], ty = b[1] - a[1], m = Math.hypot(tx, ty) || 1;
    return [ty / m, -tx / m];
  };
  const quad = (a, b, c, d, na, nb) => { // a-b na borda i, c-d na borda i+1
    pos.push(...a, ...b, ...c, ...b, ...d, ...c);
    nor.push(...na, ...na, ...nb, ...na, ...nb, ...nb);
  };
  for (let i = 0; i < n; i++) {
    const j = i + 1;
    const [x0, y0] = casca[i], [x1, y1] = casca[j % n];
    const [nx0, ny0] = fora(i), [nx1, ny1] = fora(j % n);
    const e = espessura / 2, w = largura / 2;
    const P = (x, y, nx, ny, k, zz) => [x + nx * e * k, y + ny * e * k, z + zz];
    const u0 = us[i] / comprimento, u1 = us[j] / comprimento;
    // face de fora, face de dentro e as duas bordas
    const faces = [
      [[1, -w], [1, w], [nx0, ny0, 0], [nx1, ny1, 0]],
      [[-1, w], [-1, -w], [-nx0, -ny0, 0], [-nx1, -ny1, 0]],
      [[1, w], [-1, w], [0, 0, 1], [0, 0, 1]],
      [[-1, -w], [1, -w], [0, 0, -1], [0, 0, -1]],
    ];
    for (const [[ka, za], [kb, zb], na, nb] of faces) {
      quad(P(x0, y0, nx0, ny0, ka, za), P(x0, y0, nx0, ny0, kb, zb), P(x1, y1, nx1, ny1, ka, za), P(x1, y1, nx1, ny1, kb, zb), na, nb);
      uv.push(u0, 0, u0, 1, u1, 0, u0, 1, u1, 1, u1, 0);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  geo.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  return { geo, comprimento };
}

function marcasCorreia() {
  const tela = document.createElement("canvas");
  tela.width = 64; tela.height = 4;
  const c = tela.getContext("2d");
  c.fillStyle = "#101011"; c.fillRect(0, 0, 64, 4);
  c.fillStyle = "#3a3b3e"; c.fillRect(0, 0, 6, 4);
  const tex = new CanvasTexture(tela);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = RepeatWrapping;
  return tex;
}

// Polias girando, correia andando e os seis pistões (que aparecem quando as
// bancadas se abrem). raiz.userData.girar(angulo) põe tudo no ângulo do
// virabrequim; o motor3d.js chama a cada quadro.
function vivos(raiz, mat, { POLIAS, zp, Z_CIL, celular }) {
  const bloco = raiz.getObjectByName("Bloco");
  const [, , rVira] = POLIAS[0];
  const polias = POLIAS.map(([x, y, r], i) => {
    const g = new Group();
    g.position.set(x, y, zp);
    const corpo = new Mesh(polia(r, 0.03), i === 0 ? mat.usinado : mat.escuro);
    corpo.rotation.x = -Math.PI / 2;
    g.add(corpo);
    // furos na face, para o giro aparecer
    const furos = i === 0 ? 6 : 3;
    for (let k = 0; k < furos; k++) {
      const a = (k / furos) * Math.PI * 2;
      const furo = new Mesh(cilindro(r * (i === 0 ? 0.11 : 0.16), 0.004, 12), mat.borracha);
      furo.rotation.x = Math.PI / 2;
      furo.position.set(Math.cos(a) * r * 0.58, Math.sin(a) * r * 0.58, -0.0185);
      g.add(furo);
    }
    const cubo = new Mesh(cilindro(r * 0.18, 0.012, 6), mat.parafuso);
    cubo.rotation.x = Math.PI / 2;
    cubo.position.z = -0.022;
    g.add(cubo);
    bloco.add(g);
    return { g, razao: rVira / r };
  });
  const marcas = marcasCorreia();
  const { geo, comprimento } = fitaCorreia(POLIAS.filter((_, i) => i !== 4), zp, 0.022, 0.008);
  marcas.repeat.x = comprimento / 0.025;
  const borrachaCorreia = new MeshStandardMaterial({ color: 0xffffff, map: marcas, metalness: 0, roughness: 0.9 });
  bloco.add(new Mesh(geo, borrachaCorreia));

  // pistões: o par de cada posição se afasta e se aproxima junto (é o "boxer")
  const CURSO = 0.03; // meio curso
  const pistoes = [];
  const geoPistao = mergeGeometries([
    cilindro(0.07, 0.07, 40).toNonIndexed().rotateZ(Math.PI / 2),
  ]);
  const geoAnel = cilindro(0.0705, 0.004, 40).rotateZ(Math.PI / 2);
  const geoBiela = new RoundedBoxGeometry(0.17, 0.028, 0.02, 2, 0.006);
  Z_CIL.forEach((z, i) => {
    const fase = (i * Math.PI * 2) / 3;
    for (const s of [-1, 1]) {
      const pistao = new Group();
      const corpo = new Mesh(geoPistao, mat.usinado);
      pistao.add(corpo);
      for (const dx of [0.024, 0.014]) {
        const anel = new Mesh(geoAnel, mat.escuro);
        anel.position.x = s * dx;
        pistao.add(anel);
      }
      const biela = new Mesh(geoBiela, mat.escuro);
      bloco.add(pistao, biela);
      pistoes.push({ pistao, biela, s, z, fase });
    }
  });
  const Y = 0.29;
  raiz.userData.girar = (ang) => {
    for (const { g, razao } of polias) g.rotation.z = -ang * razao;
    marcas.offset.x = -(ang * rVira) / 0.025;
    for (const { pistao, biela, s, z, fase } of pistoes) {
      const a = ang + fase;
      // pino do virabrequim e pino do pistão
      const mx = s * CURSO * Math.cos(a), my = Y + CURSO * Math.sin(a);
      const px = s * (0.2 + CURSO * Math.cos(a));
      pistao.position.set(px, Y, z);
      const cx = (mx + px - s * 0.01) / 2, cy = (my + Y) / 2;
      biela.position.set(cx, cy, z);
      biela.rotation.z = Math.atan2(Y - my, px - s * 0.01 - mx);
      biela.scale.x = Math.hypot(px - s * 0.01 - mx, Y - my) / 0.17;
    }
  };
  raiz.userData.girar(0);
}
