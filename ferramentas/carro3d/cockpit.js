// Cockpit detalhado: telas acesas, conta-giros que acompanha o pedal,
// cronômetro no topo do painel, materiais do interior (Alcantara grafite,
// carbono com trama, costura vermelha) e faixa amarela no topo do volante.
// Os seletores do volante ficam como no modelo, sem anéis coloridos.
//
// O modelo não tem coordenadas de textura (UV) nem texturas. Por isso as
// telas são desenhadas em canvas (no próprio navegador, sem baixar nada) e
// projetadas de frente nas malhas, e os mostradores redondos são discos novos
// colocados logo atrás dos vidros. Todo o desenho é próprio: nada de logos.
//
// Espaço do carro: frente = +z, motorista = +x, para cima = +y.
// Quem olha do banco do motorista para a frente vê +x à esquerda.
import {
  CanvasTexture, SRGBColorSpace, MeshBasicMaterial, MeshPhysicalMaterial, Mesh, CircleGeometry,
  PlaneGeometry, Group, Vector3, Box3, BufferAttribute, RepeatWrapping, Color,
  BufferGeometry, DoubleSide, Quaternion,
} from "three";

const MIN = 1000, MAX = 9000;
const FONTE = '"Barlow Semi Condensed", "Barlow", "Arial Narrow", sans-serif';
const VERMELHO = "#e5392e";

function tela(l, a) {
  const c = document.createElement("canvas");
  c.width = l;
  c.height = a;
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return { c, g: c.getContext("2d"), tex };
}

// Pontos de uma malha no espaço do carro
function pontosDe(malha, raiz, filtro) {
  const pos = malha.geometry.attributes.position;
  const v = new Vector3();
  const lista = [];
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    malha.localToWorld(v);
    raiz.worldToLocal(v);
    if (!filtro || filtro(v)) lista.push(v.clone());
  }
  return lista;
}

// Projeta uma textura de frente numa malha (vista do banco): u cresce para a
// direita de quem está sentado (-x), v para cima.
function projetarDeFrente(malha, raiz) {
  const pts = pontosDe(malha, raiz);
  const caixa = new Box3().setFromPoints(pts);
  const uv = new Float32Array(pts.length * 2);
  const l = caixa.max.x - caixa.min.x || 1, a = caixa.max.y - caixa.min.y || 1;
  pts.forEach((p, i) => {
    uv[i * 2] = (caixa.max.x - p.x) / l;
    uv[i * 2 + 1] = (p.y - caixa.min.y) / a;
  });
  malha.geometry.setAttribute("uv", new BufferAttribute(uv, 2));
  return caixa;
}

// Coordenadas de textura em metros, pelo eixo em que a peça mais "olha"
// (serve para a trama do carbono, que se repete).
function projetarPorEixo(malha, raiz, escala) {
  const pts = pontosDe(malha, raiz);
  const nor = malha.geometry.attributes.normal;
  const soma = new Vector3();
  const n = new Vector3();
  if (nor) for (let i = 0; i < nor.count; i++) { n.fromBufferAttribute(nor, i).transformDirection(malha.matrixWorld); soma.x += Math.abs(n.x); soma.y += Math.abs(n.y); soma.z += Math.abs(n.z); }
  const eixo = soma.x >= soma.y && soma.x >= soma.z ? "x" : soma.y >= soma.z ? "y" : "z";
  const [a, b] = eixo === "x" ? ["z", "y"] : eixo === "y" ? ["x", "z"] : ["x", "y"];
  const uv = new Float32Array(pts.length * 2);
  pts.forEach((p, i) => { uv[i * 2] = p[a] * escala; uv[i * 2 + 1] = p[b] * escala; });
  malha.geometry.setAttribute("uv", new BufferAttribute(uv, 2));
}

// Trama de carbono 2x2 (sarja), com brilho em cada fio
function tramaCarbono() {
  const { c, g, tex } = tela(256, 256);
  const n = 8, p = 256 / n;
  g.fillStyle = "#0b0c0e";
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const deitado = ((i + j) >> 1) % 2 === 0;
      const x = i * p, y = j * p;
      const grad = deitado ? g.createLinearGradient(x, y, x, y + p) : g.createLinearGradient(x, y, x + p, y);
      grad.addColorStop(0, "#0e0f11");
      grad.addColorStop(0.5, "#2b2e33");
      grad.addColorStop(1, "#0c0d0f");
      g.fillStyle = grad;
      g.fillRect(x + 1, y + 1, p - 2, p - 2);
    }
  }
  tex.wrapS = tex.wrapT = RepeatWrapping;
  return tex;
}

// Física de material: troca o MeshStandard do modelo por um Physical com os mesmos dados
function fisico(m, extra) {
  const novo = new MeshPhysicalMaterial({
    name: m.name, color: m.color.clone(), roughness: m.roughness, metalness: m.metalness,
    transparent: m.transparent, opacity: m.opacity, ...extra,
  });
  return novo;
}

// ---------------------------------------------------------------------------
// Desenhos das telas

function arco(g, x, y, r, a0, a1, cor, larg) {
  g.beginPath();
  g.arc(x, y, r, a0, a1);
  g.strokeStyle = cor;
  g.lineWidth = larg;
  g.stroke();
}
function texto(g, t, x, y, tam, cor = "#e7e6e1", peso = 600, alinhar = "center") {
  g.font = `${peso} ${tam}px ${FONTE}`;
  g.fillStyle = cor;
  g.textAlign = alinhar;
  g.textBaseline = "middle";
  g.fillText(t, x, y);
}
// relógio de ponteiro com escala em arco (de 135° a 405°, como o conta-giros)
function mostrador(g, x, y, r, { de, ate, passo, marca, valor, rotulo, unidade, limite }) {
  const A0 = Math.PI * 0.75, A1 = Math.PI * 2.25;
  const ang = (v) => A0 + ((v - de) / (ate - de)) * (A1 - A0);
  g.save();
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = "#07080a"; g.fill();
  arco(g, x, y, r - 2, 0, Math.PI * 2, "#2b2f34", 3);
  if (limite != null) arco(g, x, y, r * 0.86, ang(limite), A1, VERMELHO, r * 0.05);
  for (let v = de; v <= ate + 1e-6; v += passo) {
    const a = ang(v), grande = Math.abs(v / marca - Math.round(v / marca)) < 1e-6;
    const r0 = r * (grande ? 0.78 : 0.83), r1 = r * 0.9;
    g.beginPath();
    g.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0);
    g.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1);
    g.strokeStyle = limite != null && v >= limite ? VERMELHO : grande ? "#e7e6e1" : "#7d838a";
    g.lineWidth = grande ? r * 0.025 : r * 0.012;
    g.stroke();
    if (grande) texto(g, String(v), x + Math.cos(a) * r * 0.64, y + Math.sin(a) * r * 0.64, r * 0.13, "#c9ccd0", 600);
  }
  // ponteiro
  const a = ang(Math.min(ate, Math.max(de, valor)));
  g.beginPath();
  g.moveTo(x + Math.cos(a + Math.PI / 2) * r * 0.025, y + Math.sin(a + Math.PI / 2) * r * 0.025);
  g.lineTo(x + Math.cos(a) * r * 0.86, y + Math.sin(a) * r * 0.86);
  g.lineTo(x + Math.cos(a - Math.PI / 2) * r * 0.025, y + Math.sin(a - Math.PI / 2) * r * 0.025);
  g.fillStyle = VERMELHO;
  g.fill();
  g.beginPath(); g.arc(x, y, r * 0.07, 0, Math.PI * 2); g.fillStyle = "#1b1d20"; g.fill();
  texto(g, rotulo, x, y + r * 0.42, r * 0.12, "#9a9ea3", 500);
  if (unidade) texto(g, unidade, x, y + r * 0.58, r * 0.1, "#6d7278", 500);
  g.restore();
}

// Painel de instrumentos (a tela larga atrás do volante): dois mostradores de
// cada lado do conta-giros, que é um relógio de verdade no meio.
function desenharPainel(p, est) {
  const { g, c } = p;
  const W = c.width, H = c.height;
  g.fillStyle = "#030405";
  g.fillRect(0, 0, W, H);
  const cy = H * 0.5, r = H * 0.33;
  const uTaco = est.uTaco ?? 0.5;
  const esq = uTaco * W - est.vaoTaco * W, dir = uTaco * W + est.vaoTaco * W;
  // 1. velocidade (digital grande, escala em arco)
  const x1 = esq * 0.4, x2 = esq * 0.78;
  g.beginPath(); g.arc(x1, cy, r, 0, Math.PI * 2); g.fillStyle = "#07080a"; g.fill();
  arco(g, x1, cy, r - 2, 0, Math.PI * 2, "#2b2f34", 3);
  arco(g, x1, cy, r * 0.86, Math.PI * 0.75, Math.PI * 2.25, "#1c1f23", r * 0.06);
  arco(g, x1, cy, r * 0.86, Math.PI * 0.75, Math.PI * (0.75 + 1.5 * Math.min(1, est.kmh / 320)), "#e7e6e1", r * 0.06);
  texto(g, String(est.kmh), x1, cy - r * 0.05, r * 0.5, "#f2f1ec", 800);
  texto(g, "km/h", x1, cy + r * 0.36, r * 0.13, "#9a9ea3", 500);
  texto(g, est.marcha, x1, cy - r * 0.55, r * 0.16, "#f2c230", 700);
  // 2. óleo
  mostrador(g, x2, cy, r, { de: 0, ate: 150, passo: 10, marca: 50, valor: 92 + est.giro * 14, rotulo: "Óleo", unidade: "°C", limite: 130 });
  // 3. pneus: carro visto de cima com a temperatura de cada pneu
  const x3 = dir + (W - dir) * 0.22, x4 = dir + (W - dir) * 0.6;
  g.beginPath(); g.arc(x3, cy, r, 0, Math.PI * 2); g.fillStyle = "#07080a"; g.fill();
  arco(g, x3, cy, r - 2, 0, Math.PI * 2, "#2b2f34", 3);
  g.save();
  g.translate(x3, cy);
  const cl = r * 0.36, ca = r * 0.92;
  g.fillStyle = "#2a2e33";
  g.beginPath();
  g.roundRect(-cl / 2, -ca / 2, cl, ca, [cl * 0.45, cl * 0.45, cl * 0.25, cl * 0.25]);
  g.fill();
  g.fillStyle = "#0f1113";
  g.fillRect(-cl * 0.36, -ca * 0.18, cl * 0.72, ca * 0.3);
  const temps = [82, 84, 88, 87].map((t) => Math.round(t + est.giro * 6));
  const pneus = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
  pneus.forEach(([sx, sy], i) => {
    const px = sx * cl * 0.62, py = sy * ca * 0.3;
    g.fillStyle = temps[i] > 90 ? "#f2c230" : "#5fbf7a";
    g.beginPath(); g.roundRect(px - r * 0.05, py - r * 0.1, r * 0.1, r * 0.2, r * 0.03); g.fill();
    texto(g, `${temps[i]}°`, px + sx * r * 0.27, py, r * 0.12, "#e7e6e1", 600);
  });
  g.restore();
  texto(g, "Pneus", x3, cy + r * 0.72, r * 0.11, "#9a9ea3", 500);
  // 4. água e combustível (dois arcos)
  g.beginPath(); g.arc(x4, cy, r, 0, Math.PI * 2); g.fillStyle = "#07080a"; g.fill();
  arco(g, x4, cy, r - 2, 0, Math.PI * 2, "#2b2f34", 3);
  arco(g, x4, cy, r * 0.8, Math.PI * 0.8, Math.PI * 1.2, "#1c1f23", r * 0.07);
  arco(g, x4, cy, r * 0.8, Math.PI * 0.8, Math.PI * (0.8 + 0.4 * 0.62), "#e7e6e1", r * 0.07);
  arco(g, x4, cy, r * 0.8, Math.PI * 1.8, Math.PI * 2.2, "#1c1f23", r * 0.07);
  arco(g, x4, cy, r * 0.8, Math.PI * 1.8, Math.PI * (1.8 + 0.4 * 0.7), "#e7e6e1", r * 0.07);
  texto(g, "Água", x4 - r * 0.42, cy - r * 0.18, r * 0.12, "#9a9ea3", 500);
  texto(g, "90 °C", x4 - r * 0.42, cy + r * 0.02, r * 0.14, "#e7e6e1", 600);
  texto(g, "Tanque", x4 + r * 0.42, cy - r * 0.18, r * 0.12, "#9a9ea3", 500);
  texto(g, "70%", x4 + r * 0.42, cy + r * 0.02, r * 0.14, "#e7e6e1", 600);
  // luz de troca de marcha no topo, perto do corte
  if (est.giro > 0.92) {
    g.fillStyle = VERMELHO;
    g.fillRect(esq * 0.08, H * 0.04, esq * 0.84, H * 0.025);
    g.fillRect(dir + (W - dir) * 0.08, H * 0.04, (W - dir) * 0.84, H * 0.025);
  }
}

// Tela central do console: modo pista com a volta e o carro visto de cima
function desenharCentral(p, est) {
  const { g, c } = p;
  const W = c.width, H = c.height;
  const fundo = g.createLinearGradient(0, 0, 0, H);
  fundo.addColorStop(0, "#0c0e11");
  fundo.addColorStop(1, "#050607");
  g.fillStyle = fundo;
  g.fillRect(0, 0, W, H);
  // barra de cima
  g.fillStyle = "#14171b";
  g.fillRect(0, 0, W, H * 0.13);
  texto(g, est.hora, W * 0.05, H * 0.065, H * 0.07, "#e7e6e1", 600, "left");
  texto(g, "Modo pista", W * 0.5, H * 0.065, H * 0.07, "#e7e6e1", 600);
  texto(g, "21 °C", W * 0.95, H * 0.065, H * 0.06, "#9a9ea3", 500, "right");
  // volta
  texto(g, "Volta atual", W * 0.06, H * 0.27, H * 0.06, "#9a9ea3", 500, "left");
  texto(g, est.volta, W * 0.06, H * 0.42, H * 0.17, "#f2f1ec", 800, "left");
  texto(g, "Melhor  1:58,6", W * 0.06, H * 0.58, H * 0.065, "#5fbf7a", 600, "left");
  // barra de diferença para a melhor volta
  g.fillStyle = "#1c1f23";
  g.fillRect(W * 0.06, H * 0.68, W * 0.4, H * 0.025);
  g.fillStyle = "#5fbf7a";
  g.fillRect(W * 0.26, H * 0.68, W * 0.07, H * 0.025);
  texto(g, "−0,4 s", W * 0.06, H * 0.78, H * 0.06, "#5fbf7a", 600, "left");
  // pista estilizada à direita
  g.save();
  g.translate(W * 0.73, H * 0.56);
  g.strokeStyle = "#3a3e44";
  g.lineWidth = H * 0.035;
  g.lineJoin = g.lineCap = "round";
  g.beginPath();
  const s = H * 0.3;
  g.moveTo(-s * 1.1, s * 0.6);
  g.bezierCurveTo(-s * 1.4, -s * 0.2, -s * 0.6, -s * 0.9, 0, -s * 0.6);
  g.bezierCurveTo(s * 0.5, -s * 0.35, s * 0.6, -s * 1.0, s * 1.1, -s * 0.7);
  g.bezierCurveTo(s * 1.5, -s * 0.4, s * 1.2, s * 0.4, s * 0.7, s * 0.55);
  g.bezierCurveTo(s * 0.2, s * 0.7, -s * 0.4, s * 0.9, -s * 1.1, s * 0.6);
  g.stroke();
  g.strokeStyle = "#e7e6e1";
  g.lineWidth = H * 0.012;
  g.stroke();
  g.fillStyle = VERMELHO;
  g.beginPath(); g.arc(s * 1.1, -s * 0.7, H * 0.03, 0, Math.PI * 2); g.fill();
  g.restore();
  // botões de baixo
  const nomes = ["Pneus", "Aero", "Cronômetro", "Ajustes"];
  nomes.forEach((n, i) => {
    const x = W * (0.06 + i * 0.225), y = H * 0.87;
    g.fillStyle = i === 2 ? "#23272c" : "#14171b";
    g.beginPath(); g.roundRect(x, y, W * 0.2, H * 0.1, H * 0.02); g.fill();
    texto(g, n, x + W * 0.1, y + H * 0.05, H * 0.055, i === 2 ? "#f2f1ec" : "#9a9ea3", 600);
  });
}

// Face do conta-giros central (fixa; o ponteiro é uma peça à parte)
function desenharTaco(p) {
  const { g, c } = p;
  const S = c.width, x = S / 2, y = S / 2, r = S / 2;
  g.clearRect(0, 0, S, S);
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = "#060708"; g.fill();
  const A0 = Math.PI * 0.75, A1 = Math.PI * 2.25;
  const ang = (v) => A0 + (v / 10) * (A1 - A0);
  // faixa vermelha a partir de 9 mil
  arco(g, x, y, r * 0.9, ang(9), ang(10), VERMELHO, r * 0.07);
  for (let v = 0; v <= 10; v += 0.25) {
    const a = ang(v), inteiro = Math.abs(v - Math.round(v)) < 1e-6, meio = Math.abs(v * 2 - Math.round(v * 2)) < 1e-6;
    const r0 = r * (inteiro ? 0.74 : meio ? 0.8 : 0.84), r1 = r * 0.92;
    g.beginPath();
    g.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0);
    g.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1);
    g.strokeStyle = v >= 9 ? "#ffd7d3" : "#e7e6e1";
    g.lineWidth = inteiro ? r * 0.028 : r * 0.012;
    g.stroke();
    if (inteiro) texto(g, String(v), x + Math.cos(a) * r * 0.58, y + Math.sin(a) * r * 0.58, r * 0.17, v >= 9 ? "#ff6b61" : "#f2f1ec", 700);
  }
  texto(g, "1/min × 1000", x, y + r * 0.36, r * 0.08, "#8c9197", 500);
}

// Cronômetro do topo do painel: mostra a hora de verdade
function desenharCrono(p, agora) {
  const { g, c } = p;
  const S = c.width, x = S / 2, y = S / 2, r = S / 2;
  g.clearRect(0, 0, S, S);
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = "#08090b"; g.fill();
  arco(g, x, y, r * 0.93, 0, Math.PI * 2, "#7a1d17", r * 0.07);
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2 - Math.PI / 2, grande = i % 5 === 0;
    g.beginPath();
    g.moveTo(x + Math.cos(a) * r * (grande ? 0.7 : 0.78), y + Math.sin(a) * r * (grande ? 0.7 : 0.78));
    g.lineTo(x + Math.cos(a) * r * 0.85, y + Math.sin(a) * r * 0.85);
    g.strokeStyle = grande ? "#f2f1ec" : "#80868c";
    g.lineWidth = grande ? r * 0.04 : r * 0.015;
    g.stroke();
  }
  const h = agora.getHours() % 12, m = agora.getMinutes(), s = agora.getSeconds();
  const ponteiro = (ang, comp, larg, cor) => {
    const a = ang * Math.PI * 2 - Math.PI / 2;
    g.beginPath();
    g.moveTo(x - Math.cos(a) * r * 0.12, y - Math.sin(a) * r * 0.12);
    g.lineTo(x + Math.cos(a) * r * comp, y + Math.sin(a) * r * comp);
    g.strokeStyle = cor;
    g.lineWidth = larg;
    g.lineCap = "round";
    g.stroke();
  };
  ponteiro((h + m / 60) / 12, 0.45, r * 0.07, "#f2f1ec");
  ponteiro((m + s / 60) / 60, 0.68, r * 0.05, "#f2f1ec");
  ponteiro(s / 60, 0.78, r * 0.02, VERMELHO);
  g.beginPath(); g.arc(x, y, r * 0.06, 0, Math.PI * 2); g.fillStyle = VERMELHO; g.fill();
}

// ---------------------------------------------------------------------------

// Modelo Weissach (16/12): o painel já vem com os mostradores desenhados
// (conta-giros amarelo de 0 a 10 mil, telas e avisos). Aqui só o ponteiro
// do conta-giros acompanha o pedal: ele gira no próprio eixo (y do nó),
// 242° de 0 a 10 mil, no sentido horário de quem está no banco.
function ponteiroDoModelo(raiz) {
  const agulha = raiz.getObjectByName("ARROW_RPM_61");
  if (!agulha) return null;
  const q0 = agulha.quaternion.clone();
  const q = new Quaternion();
  const EIXO = new Vector3(0, 1, 0);
  const VARREDURA = (242 * Math.PI) / 180;
  let antes = -1;
  return {
    animar(dt, giro, visivel) {
      // motor ligado: marcha lenta em 1.000, até 9.000 com o pedal no fundo
      const rpm = MIN + giro * (MAX - MIN);
      if (Math.abs(rpm - antes) < 5) return false;
      antes = rpm;
      q.setFromAxisAngle(EIXO, (rpm / 10000) * VARREDURA);
      agulha.quaternion.copy(q0).multiply(q);
      return visivel;
    },
  };
}

export function detalharCockpit(raiz, { celular = false } = {}) {
  raiz.updateMatrixWorld(true);
  const doModelo = ponteiroDoModelo(raiz);
  if (doModelo) return doModelo;
  const malhas = [];
  raiz.traverse((o) => { if (o.isMesh) malhas.push(o); });
  const achar = (re) => malhas.filter((o) => re.test(o.name));
  const uma = (re) => achar(re)[0];

  // peças do modelo que dão lugar às novas (ponteiros fixos, arcos e o aviso DRS)
  for (const o of achar(/^degree_|pointer|^22[5-8]_|Dash_DRS/i)) o.visible = false;

  // ---- materiais do interior ----
  const trocados = new Map();
  const trocar = (m, fazer) => {
    if (!trocados.has(m)) trocados.set(m, fazer(m));
    return trocados.get(m);
  };
  // Alcantara: grafite com brilho aveludado nas bordas (sheen)
  const alcantara = (m) => fisico(m, {
    color: new Color(0x1c1d20), roughness: 1, metalness: 0,
    ...(celular ? {} : { sheen: 1, sheenRoughness: 0.8, sheenColor: new Color(0x3c3f44) }),
  });
  const carbono = tramaCarbono();
  carbono.repeat.set(1, 1);
  for (const o of malhas) {
    const nome = o.material?.name;
    if (nome === "Alcantara" || nome === "Couro") o.material = trocar(o.material, alcantara);
    else if (nome === "Plastico_Interno") o.material = trocar(o.material, (m) => fisico(m, { color: new Color(0x141517), roughness: 0.7 }));
    else if (nome === "Carbono" && /int_Carbon|rollcage|CarPaint_carbon/i.test(o.name)) {
      // carbono do interior: trama de verdade e verniz
      projetarPorEixo(o, raiz, 26);
      o.material = trocar(o.material, (m) => fisico(m, {
        color: new Color(0xffffff), map: carbono, roughness: 0.42, metalness: 0.15,
        ...(celular ? {} : { clearcoat: 1, clearcoatRoughness: 0.08 }),
      }));
    }
  }
  // costura vermelha mais viva
  const costuras = achar(/stitch/i);
  if (costuras.length) {
    const linha = new MeshPhysicalMaterial({ color: new Color(VERMELHO), roughness: 0.6, emissive: new Color(0x5a0d08), emissiveIntensity: 0.35 });
    for (const o of costuras) o.material = linha;
  }
  // faixa do topo do volante: amarela
  const faixa = uma(/^sw_34/);
  if (faixa) faixa.material = new MeshPhysicalMaterial({ color: new Color(0xe8b400), roughness: 0.9 });

  // ---- tela de instrumentos (atrás do volante) ----
  const vidro = uma(/dash_31_int_glass/i);
  const circuloDe = (pts) => {
    const caixa = new Box3().setFromPoints(pts);
    const centro = caixa.getCenter(new Vector3());
    const raio = Math.max(caixa.max.x - caixa.min.x, caixa.max.y - caixa.min.y) / 2;
    return { centro, raio, caixa };
  };
  let taco = null, crono = null;
  if (vidro) {
    const ptsT = pontosDe(vidro, raiz, (v) => v.x > 0.15);
    const ptsC = pontosDe(vidro, raiz, (v) => v.x <= 0.15);
    if (ptsT.length) taco = circuloDe(ptsT);
    if (ptsC.length) crono = circuloDe(ptsC);
  }
  // atrás do vidro, a frente de cada relógio olha para o banco (-z), um pouco para cima
  const olharBanco = new Vector3(0, 0.12, -1).normalize();

  const painelMalha = uma(/Dash_32_display_1/i);
  const centralMalha = uma(/dash_32_2_display_2/i);
  const res = celular ? 0.5 : 1;
  const painel = tela(2048 * res, 600 * res);
  const central = tela(1024 * res, 512 * res);
  const estado = { kmh: 0, marcha: "N", giro: 0, uTaco: 0.5, vaoTaco: 0.12, hora: "", volta: "0:00,0" };
  const materialTela = (tex) => new MeshBasicMaterial({ map: tex, toneMapped: false, color: new Color(0.85, 0.85, 0.85) });
  if (painelMalha) {
    const caixa = projetarDeFrente(painelMalha, raiz);
    if (taco) {
      const l = caixa.max.x - caixa.min.x;
      estado.uTaco = (caixa.max.x - taco.centro.x) / l;
      estado.vaoTaco = (taco.raio * 1.25) / l;
    }
    painelMalha.material = materialTela(painel.tex);
    // a tela tem um recorte retangular onde ficava o aviso DRS: uma tampa com
    // a mesma imagem fecha o furo (z acompanha a inclinação da tela)
    const l = caixa.max.x - caixa.min.x, a = caixa.max.y - caixa.min.y;
    const zEm = (y) => 0.46 - (y - 0.802) * 0.33 - 0.001;
    const cantos = [[0.474, 0.797], [0.416, 0.797], [0.474, 0.826], [0.416, 0.826]];
    const pos = new Float32Array(cantos.flatMap(([x, y]) => [x, y, zEm(y)]));
    const uv = new Float32Array(cantos.flatMap(([x, y]) => [(caixa.max.x - x) / l, (y - caixa.min.y) / a]));
    const tampa = new BufferGeometry();
    tampa.setAttribute("position", new BufferAttribute(pos, 3));
    tampa.setAttribute("uv", new BufferAttribute(uv, 2));
    tampa.setIndex([0, 2, 1, 1, 2, 3]);
    const m = materialTela(painel.tex);
    m.side = DoubleSide;
    raiz.add(new Mesh(tampa, m));
  }
  if (centralMalha) {
    projetarDeFrente(centralMalha, raiz);
    centralMalha.material = materialTela(central.tex);
  }

  // conta-giros central: face nova logo atrás do vidro e ponteiro que gira
  let ponteiro = null;
  const tacoFace = tela(512 * res, 512 * res);
  if (taco) {
    const grupo = new Group();
    grupo.position.copy(taco.centro).addScaledVector(olharBanco, -0.004);
    grupo.lookAt(grupo.position.clone().add(olharBanco));
    const face = new Mesh(new CircleGeometry(taco.raio * 0.98, 64), materialTela(tacoFace.tex));
    grupo.add(face);
    // ponteiro: haste vermelha clara e cubo metálico
    ponteiro = new Group();
    const haste = new Mesh(new PlaneGeometry(taco.raio * 0.045, taco.raio * 0.86), new MeshBasicMaterial({ color: 0xff5a4a, toneMapped: false }));
    haste.position.set(0, taco.raio * 0.33, 0.0006);
    ponteiro.add(haste);
    const cubo = new Mesh(new CircleGeometry(taco.raio * 0.09, 32), new MeshBasicMaterial({ color: 0x2b2d30 }));
    cubo.position.z = 0.001;
    ponteiro.add(cubo);
    grupo.add(ponteiro);
    raiz.add(grupo);
  }
  // cronômetro no topo do painel
  const cronoFace = tela(256 * res, 256 * res);
  if (crono) {
    const grupo = new Group();
    grupo.position.copy(crono.centro).addScaledVector(olharBanco, -0.003);
    grupo.lookAt(grupo.position.clone().add(olharBanco));
    grupo.add(new Mesh(new CircleGeometry(crono.raio * 0.96, 48), materialTela(cronoFace.tex)));
    raiz.add(grupo);
  }

  const desenharTudo = () => {
    desenharPainel(painel, estado);
    painel.tex.needsUpdate = true;
    desenharCentral(central, estado);
    central.tex.needsUpdate = true;
  };
  const horaAgora = () => {
    const d = new Date();
    estado.hora = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    return d;
  };
  horaAgora();
  desenharTaco(tacoFace); tacoFace.tex.needsUpdate = true;
  desenharCrono(cronoFace, new Date()); cronoFace.tex.needsUpdate = true;
  desenharTudo();
  // a fonte da página pode chegar depois: desenha de novo com ela
  document.fonts?.ready.then(() => {
    desenharTaco(tacoFace); tacoFace.tex.needsUpdate = true;
    desenharTudo();
  });

  let giroAntes = -1, segundoAntes = -1, voltaT = 0;
  // Chamado a cada quadro com o giro do pedal (0 a 1). Devolve true quando
  // algo mudou e precisa de outro quadro.
  return {
    animar(dt, giro, visivel) {
      let mudou = false;
      if (ponteiro) {
        const rpm = MIN + giro * (MAX - MIN);
        // 0 a 10 mil em 270°, zero embaixo à esquerda
        ponteiro.rotation.z = -((-135 + (rpm / 10000) * 270) * Math.PI) / 180;
      }
      if (!visivel) return false;
      // relógio e volta andam no tempo real (um redesenho por segundo)
      voltaT += dt;
      const d = new Date();
      if (d.getSeconds() !== segundoAntes) {
        segundoAntes = d.getSeconds();
        horaAgora();
        const t = 42 + (voltaT % 75);
        estado.volta = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")},${Math.floor((t * 10) % 10)}`;
        desenharCrono(cronoFace, d); cronoFace.tex.needsUpdate = true;
        desenharCentral(central, estado); central.tex.needsUpdate = true;
        mudou = true;
      }
      if (Math.abs(giro - giroAntes) > 0.004) {
        giroAntes = giro;
        estado.giro = giro;
        estado.kmh = Math.round(giro * 62);
        estado.marcha = estado.kmh > 0 ? "1" : "N";
        desenharPainel(painel, estado); painel.tex.needsUpdate = true;
        mudou = true;
      }
      return mudou;
    },
  };
}
