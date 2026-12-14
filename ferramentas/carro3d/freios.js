// Discos de freio furados.
//
// O modelo traz os discos lisos e sem coordenadas de textura (UV). Os furos
// são desenhados num canvas (no próprio navegador, sem baixar nada) e
// projetados de lado na face de cada disco (malhas disc_*_ma e disc_*_mb).
// O desenho segue o disco do "Peça por peça": furinhos em arcos curvos na
// pista de frenagem, com o centro (o "chapéu") liso.
import { CanvasTexture, SRGBColorSpace, BufferAttribute, Box3, Vector3 } from "three";

// medidas em fração do raio do disco
const PISTA = [0.6, 0.985];   // onde a pastilha encosta
const FUROS = [0.66, 0.935];  // do primeiro ao último furo de cada arco
const ARCOS = 34;
const POR_ARCO = 4;
const CURVA = 0.2;            // quanto cada arco se inclina (rad, do primeiro ao último furo)
const FURO = 0.019;           // raio de cada furo
// aço usinado: claro e quase espelhado na pista (pedido do Edinardo: "mais refletido")
const ACO = { cor: 0xc3c7cb, reflexo: 1.3 };
const RUG = { pista: 0.12, risco: 0.07, chapeu: 0.34, chanfro: 0.28, furo: 1 };

// posição de cada furo (x, y em pixels a partir do centro), igual nos dois desenhos
function cadaFuro(R, fn) {
  for (let a = 0; a < ARCOS; a++) {
    const base = (a / ARCOS) * Math.PI * 2;
    for (let k = 0; k < POR_ARCO; k++) {
      const t = k / (POR_ARCO - 1);
      const r = (FUROS[0] + (FUROS[1] - FUROS[0]) * t) * R;
      const ang = base + t * CURVA;
      fn(Math.cos(ang) * r, Math.sin(ang) * r);
    }
  }
}

function desenharDisco(lado) {
  const tela = document.createElement("canvas");
  tela.width = tela.height = lado;
  const c = tela.getContext("2d");
  const R = lado / 2;
  // branco = a cor do material como está; o desenho só escurece
  c.fillStyle = "#fff";
  c.fillRect(0, 0, lado, lado);
  c.translate(R, R);

  // pista de frenagem um pouco mais clara que o centro, com riscos finos em círculo
  c.fillStyle = "#f4f4f4";
  c.beginPath();
  c.arc(0, 0, PISTA[1] * R, 0, Math.PI * 2);
  c.arc(0, 0, PISTA[0] * R, 0, Math.PI * 2, true);
  c.fill();
  let semente = 7;
  const sorte = () => ((semente = (semente * 16807) % 2147483647) / 2147483647);
  c.lineWidth = Math.max(1, lado / 1024);
  for (let i = 0; i < 70; i++) {
    const r = (PISTA[0] + (PISTA[1] - PISTA[0]) * sorte()) * R;
    const g = 205 + Math.floor(sorte() * 45);
    c.strokeStyle = `rgb(${g},${g},${g})`;
    c.globalAlpha = 0.35 + sorte() * 0.4;
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.stroke();
  }
  c.globalAlpha = 1;

  // furos: cada um com uma borda chanfrada mais clara e o fundo escuro
  const h = FURO * R;
  cadaFuro(R, (x, y) => {
    c.fillStyle = "#d9d9d9";
    c.beginPath(); c.arc(x, y, h * 1.45, 0, Math.PI * 2); c.fill();
    const fundo = c.createRadialGradient(x, y, 0, x, y, h);
    fundo.addColorStop(0, "#060606");
    fundo.addColorStop(0.75, "#141414");
    fundo.addColorStop(1, "#3a3a3a");
    c.fillStyle = fundo;
    c.beginPath(); c.arc(x, y, h, 0, Math.PI * 2); c.fill();
  });
  return tela;
}

// Rugosidade (canal verde): a pista é lisa, com riscos finos em círculo do
// torno; o centro é mais fosco; os furos não refletem.
function desenharRugosidade(lado) {
  const tela = document.createElement("canvas");
  tela.width = tela.height = lado;
  const c = tela.getContext("2d");
  const R = lado / 2;
  const cinza = (v) => { const g = Math.round(Math.min(1, Math.max(0, v)) * 255); return `rgb(${g},${g},${g})`; };
  c.fillStyle = cinza(RUG.chapeu);
  c.fillRect(0, 0, lado, lado);
  c.translate(R, R);
  c.fillStyle = cinza(RUG.pista);
  c.beginPath();
  c.arc(0, 0, PISTA[1] * R, 0, Math.PI * 2);
  c.arc(0, 0, PISTA[0] * R, 0, Math.PI * 2, true);
  c.fill();
  let semente = 11;
  const sorte = () => ((semente = (semente * 16807) % 2147483647) / 2147483647);
  c.lineWidth = Math.max(1, lado / 700);
  for (let i = 0; i < 140; i++) {
    const r = (PISTA[0] + (PISTA[1] - PISTA[0]) * sorte()) * R;
    c.strokeStyle = cinza(RUG.pista + (sorte() * 2 - 1) * RUG.risco);
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.stroke();
  }
  const h = FURO * R;
  cadaFuro(R, (x, y) => {
    c.fillStyle = cinza(RUG.chanfro);
    c.beginPath(); c.arc(x, y, h * 1.45, 0, Math.PI * 2); c.fill();
    c.fillStyle = cinza(RUG.furo);
    c.beginPath(); c.arc(x, y, h, 0, Math.PI * 2); c.fill();
  });
  return tela;
}

export function furarDiscos(raiz, { celular = false, renderer = null } = {}) {
  const lado = celular ? 512 : 1024;
  const aniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
  const tex = new CanvasTexture(desenharDisco(lado));
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = aniso;
  const rug = new CanvasTexture(desenharRugosidade(lado));
  rug.anisotropy = aniso;
  const materiais = new Map();
  let discos = 0;
  raiz.traverse((o) => {
    if (!o.isMesh || !/^disc_[lr][fr]_m[ab]/i.test(o.name)) return;
    const geo = o.geometry;
    const pos = geo.attributes.position;
    // o eixo do disco é a menor medida da caixa; a face fica nos outros dois
    const caixa = new Box3().setFromBufferAttribute(pos);
    const centro = caixa.getCenter(new Vector3());
    const tam = caixa.getSize(new Vector3());
    const eixo = tam.x <= tam.y && tam.x <= tam.z ? "x" : tam.y <= tam.z ? "y" : "z";
    const [a, b] = eixo === "x" ? ["z", "y"] : eixo === "y" ? ["x", "z"] : ["x", "y"];
    const raio = Math.max(tam[a], tam[b]) / 2;
    const ler = { x: (i) => pos.getX(i), y: (i) => pos.getY(i), z: (i) => pos.getZ(i) };
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uv[i * 2] = (ler[a](i) - centro[a]) / (2 * raio) + 0.5;
      uv[i * 2 + 1] = (ler[b](i) - centro[b]) / (2 * raio) + 0.5;
    }
    geo.setAttribute("uv", new BufferAttribute(uv, 2));
    // uma cópia do material só para as faces furadas (a borda do disco continua lisa)
    if (!materiais.has(o.material)) {
      const m = o.material.clone();
      m.map = tex;
      m.roughnessMap = rug;
      m.roughness = 1; // quem manda é o desenho de rugosidade
      m.metalness = 1;
      m.color.setHex(ACO.cor);
      m.envMapIntensity = ACO.reflexo;
      m.needsUpdate = true;
      materiais.set(o.material, m);
    }
    o.material = materiais.get(o.material);
    discos++;
  });
  return discos;
}
