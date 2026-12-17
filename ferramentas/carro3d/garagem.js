// Garagem escura em volta do carro: piso de placas modulares (xadrez grafite com
// uma moldura vermelha em volta da vaga), uma luminária de hexágonos no teto e o
// mesmo desenho de luz refletido na pintura. A foto que o Edinardo mandou serviu
// só de referência: tudo aqui é desenhado no código.
import {
  Scene, Group, Mesh, InstancedMesh, SphereGeometry, PlaneGeometry, CylinderGeometry,
  MeshBasicMaterial, MeshStandardMaterial, MeshPhysicalMaterial, BackSide, DoubleSide, Color, CanvasTexture,
  SRGBColorSpace, Object3D, Vector3, Quaternion, AdditiveBlending,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const PLACA = 0.4;              // placa modular de 40 cm
export const ALTURA_LUZ = 3.3;  // luminária, em metros acima do piso
const RAIO_HEX = 0.55;          // raio de cada hexágono da luminária

// Cores das placas (a textura dá os frisos; a cor vem de cada placa). Ajustadas
// para, já iluminadas, ficarem perto do guia "Hex Garage" que o Edinardo mandou:
// placas #3D4341 e #292F33, faixa #D22A28, área de fora quase preta.
const CLARA = 0x4a514f;
const ESCURA = 0x262c30;
const VERMELHA = 0xe0201a;
const FORA = 0x0e0e10;
// O piso recebe só parte do reflexo do ambiente: a luz principal da cena manda
// nele, e as cores não ficam lavadas pela luminária
const AMBIENTE_PISO = 0.15;
// Vaga: miolo xadrez de 4 x 7,2 m, moldura vermelha de uma placa e uma área
// escura em volta. O tapete todo tem 8,8 x 12 m.
const MIOLO = { x: 2.0, z: 3.6 };
const MOLDURA = { x: 2.4, z: 4.0 };
const NX = 22, NZ = 30;

// Centros dos 24 hexágonos: 5 colunas (4, 5, 6, 5 e 4), uma colmeia de uns
// 4,4 x 6 m em cima da vaga, comprida no sentido do carro (z)
function centros() {
  const r = RAIO_HEX, dz = Math.sqrt(3) * r, lista = [];
  for (const [cx, n] of [[-3 * r, 4], [-1.5 * r, 5], [0, 6], [1.5 * r, 5], [3 * r, 4]]) {
    for (let k = 0; k < n; k++) lista.push([cx, (k - (n - 1) / 2) * dz]);
  }
  return lista;
}

// Arestas da colmeia, sem repetir as que dois hexágonos dividem
function arestas() {
  const r = RAIO_HEX, mapa = new Map();
  for (const [cx, cz] of centros()) {
    const v = [];
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      v.push([cx + r * Math.cos(a), cz + r * Math.sin(a)]);
    }
    for (let i = 0; i < 6; i++) {
      const a = v[i], b = v[(i + 1) % 6];
      const chave = `${Math.round((a[0] + b[0]) * 500)},${Math.round((a[1] + b[1]) * 500)}`;
      if (!mapa.has(chave)) mapa.set(chave, [a, b]);
    }
  }
  return [...mapa.values()];
}

// Um tubo de luz por aresta, tudo numa malha só
function tubos(raio, y = 0) {
  const Y = new Vector3(0, 1, 0), d = new Vector3(), o = new Object3D();
  const partes = arestas().map(([a, b]) => {
    const comprimento = Math.hypot(b[0] - a[0], b[1] - a[1]) + raio * 1.4;
    const g = new CylinderGeometry(raio, raio, comprimento, 6, 1, true);
    d.set(b[0] - a[0], 0, b[1] - a[1]).normalize();
    o.position.set((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2);
    o.quaternion.copy(new Quaternion().setFromUnitVectors(Y, d));
    o.updateMatrix();
    g.applyMatrix4(o.matrix);
    return g;
  });
  return mergeGeometries(partes);
}

// O que a pintura, os vidros e as rodas refletem: sala escura, a luminária de
// hexágonos no alto, réguas de luz fracas nas paredes (para o perfil do carro
// não sumir de lado) e o piso, com a moldura vermelha vista de raspão.
// A origem fica no chão; o centro do carro está uns 0,65 m acima.
export function montarGaragem() {
  const cena = new Scene();
  cena.add(new Mesh(new SphereGeometry(20, 32, 16), new MeshBasicMaterial({ color: 0x0c0d0f, side: BackSide })));
  cena.add(new Mesh(tubos(0.055, ALTURA_LUZ), new MeshBasicMaterial({ color: new Color(0xf6f8fc).multiplyScalar(7) })));
  const painel = (w, h, cor, forca, x, y, z) => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(cor).multiplyScalar(forca), side: DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, y, 0);
    cena.add(m);
  };
  painel(8, 0.35, 0xe8ecf2, 2.4, -6.5, 1.3, 0);   // régua de luz numa parede
  painel(8, 0.35, 0xe8ecf2, 1.7, 6.5, 1.3, 0);    // e na outra, mais fraca
  painel(6, 0.3, 0xffffff, 1.2, 0, 1.1, -7);      // fundo
  const chao = new Mesh(new PlaneGeometry(40, 40), new MeshBasicMaterial({ color: 0x1b1c1f }));
  chao.rotation.x = -Math.PI / 2;
  cena.add(chao);
  const vermelho = new MeshBasicMaterial({ color: 0x4a120d });
  const faixa = (w, l, x, z) => {
    const m = new Mesh(new PlaneGeometry(w, l), vermelho);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.01, z);
    cena.add(m);
  };
  const lx = (MIOLO.x + MOLDURA.x) / 2, lz = (MIOLO.z + MOLDURA.z) / 2;
  faixa(PLACA, MOLDURA.z * 2, lx, 0);
  faixa(PLACA, MOLDURA.z * 2, -lx, 0);
  faixa(MOLDURA.x * 2, PLACA, 0, lz);
  faixa(MOLDURA.x * 2, PLACA, 0, -lz);
  return cena;
}

// Textura de uma placa: barras com frisos e vãos escuros entre elas, e a emenda
// em volta. Uma cópia em relevo (mapa de normais) faz a luz correr pelas barras.
function texturasPlaca(renderer) {
  const n = 256, borda = 9, frisos = 13;
  const cor = document.createElement("canvas");
  const rel = document.createElement("canvas");
  cor.width = cor.height = rel.width = rel.height = n;
  const c = cor.getContext("2d"), r = rel.getContext("2d");
  const dc = c.createImageData(n, n), dr = r.createImageData(n, n);
  const passo = (n - 2 * borda) / frisos;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let v = 205, ny = 0, nx = 0;
      const dentro = x >= borda && x < n - borda && y >= borda && y < n - borda;
      if (!dentro) {
        // aba da placa: um pouco mais escura, caindo para a emenda
        const dist = Math.min(x, y, n - 1 - x, n - 1 - y);
        v = dist < 2 ? 40 : 150;
        if (dist >= 2) { nx = x < borda ? -0.35 : x >= n - borda ? 0.35 : 0; ny = y < borda ? -0.35 : y >= n - borda ? 0.35 : 0; }
      } else {
        const t = ((y - borda) % passo) / passo;   // 0 a 1 dentro de cada friso
        if (t > 0.64) { v = 28; }                  // vão entre as barras
        else {
          const u = t / 0.64;                      // perfil arredondado da barra
          v = 170 + 60 * Math.sin(u * Math.PI);
          ny = (0.5 - u) * 1.1;
        }
      }
      const i = (y * n + x) * 4;
      dc.data[i] = dc.data[i + 1] = dc.data[i + 2] = v;
      dc.data[i + 3] = 255;
      const len = Math.hypot(nx, ny, 1);
      dr.data[i] = ((nx / len) * 0.5 + 0.5) * 255;
      dr.data[i + 1] = ((-ny / len) * 0.5 + 0.5) * 255;
      dr.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      dr.data[i + 3] = 255;
    }
  }
  c.putImageData(dc, 0, 0);
  r.putImageData(dr, 0, 0);
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const mapa = new CanvasTexture(cor);
  mapa.colorSpace = SRGBColorSpace;
  mapa.anisotropy = aniso;
  const normais = new CanvasTexture(rel);
  normais.anisotropy = aniso;
  return { mapa, normais };
}

// Some aos poucos nas bordas: o concreto em volta do tapete se perde no escuro
function sumirNaBorda() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d");
  const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  r.addColorStop(0, "#fff");
  r.addColorStop(0.38, "#fff");
  r.addColorStop(1, "#000");
  g.fillStyle = r;
  g.fillRect(0, 0, 256, 256);
  return new CanvasTexture(c);
}

// Piso e luminária que aparecem na tela. Tudo fica num grupo que gira junto com
// o carro, como um carro parado na vaga com a câmera dando a volta.
export function criarGaragem({ renderer, ambiente }) {
  const grupo = new Group();
  const { mapa, normais } = texturasPlaca(renderer);
  // plástico fosco: pouco brilho especular, senão a contraluz vira um véu claro no piso
  const material = new MeshPhysicalMaterial({
    map: mapa, normalMap: normais, roughness: 0.8, metalness: 0, specularIntensity: 0.35,
    envMap: ambiente, envMapIntensity: AMBIENTE_PISO,
  });
  const placas = new InstancedMesh(new PlaneGeometry(PLACA, PLACA), material, NX * NZ);
  const o = new Object3D(), cor = new Color();
  let i = 0;
  for (let a = 0; a < NX; a++) {
    for (let b = 0; b < NZ; b++) {
      const x = (a - NX / 2 + 0.5) * PLACA, z = (b - NZ / 2 + 0.5) * PLACA;
      o.position.set(x, 0, z);
      // placas vizinhas com os frisos virados 90°, como no piso de verdade
      o.rotation.set(-Math.PI / 2, 0, ((a + b) % 2) * (Math.PI / 2));
      o.updateMatrix();
      placas.setMatrixAt(i, o.matrix);
      const miolo = Math.abs(x) < MIOLO.x && Math.abs(z) < MIOLO.z;
      const moldura = Math.abs(x) < MOLDURA.x && Math.abs(z) < MOLDURA.z;
      placas.setColorAt(i, cor.set(miolo ? ((a + b) % 2 ? CLARA : ESCURA) : moldura ? VERMELHA : FORA));
      i++;
    }
  }
  grupo.add(placas);

  // acabamento preto em volta do tapete
  const acabamento = new MeshStandardMaterial({ color: 0x0e0f10, roughness: 0.7, envMap: ambiente, envMapIntensity: AMBIENTE_PISO });
  const W = (NX * PLACA) / 2, L = (NZ * PLACA) / 2, E = 0.09;
  for (const [w, l, x, z] of [[E, L * 2 + 2 * E, W + E / 2, 0], [E, L * 2 + 2 * E, -W - E / 2, 0], [W * 2, E, 0, L + E / 2], [W * 2, E, 0, -L - E / 2]]) {
    const m = new Mesh(new PlaneGeometry(w, l), acabamento);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0, z);
    grupo.add(m);
  }

  // concreto em volta, sumindo no escuro
  const concreto = new Mesh(new PlaneGeometry(36, 36), new MeshStandardMaterial({
    color: 0x1e1f21, roughness: 0.95, alphaMap: sumirNaBorda(), transparent: true, depthWrite: false,
    envMap: ambiente, envMapIntensity: AMBIENTE_PISO,
  }));
  concreto.rotation.x = -Math.PI / 2;
  concreto.position.y = -0.003;
  concreto.renderOrder = -4;
  grupo.add(concreto);

  // luminária: tubo aceso, um brilho em volta e outro mais largo e fraco
  const luminaria = new Group();
  const nucleo = new Mesh(tubos(0.018), new MeshBasicMaterial({ color: new Color(0xf6f8fc).multiplyScalar(4), transparent: true }));
  const brilho = new Mesh(tubos(0.06), new MeshBasicMaterial({ color: 0xcfdcff, transparent: true, opacity: 0.14, blending: AdditiveBlending, depthWrite: false }));
  const halo = new Mesh(tubos(0.16), new MeshBasicMaterial({ color: 0xb8c8ff, transparent: true, opacity: 0.045, blending: AdditiveBlending, depthWrite: false }));
  luminaria.add(nucleo, brilho, halo);
  luminaria.position.y = ALTURA_LUZ;
  grupo.add(luminaria);

  // tudo na camada 1: a câmera do reflexo no chão só vê o carro
  grupo.traverse((m) => m.layers.set(1));

  // A luminária só aparece quando a câmera está bem abaixo dela: de cima ela
  // taparia o carro, e quase na altura dela vira um risco no alto da tela.
  // Acende junto com a luz da cena na abertura, e o piso também.
  const comAmbiente = [material, acabamento, concreto.material];
  function animar(alturaCamera, ligada) {
    for (const m of comAmbiente) m.envMapIntensity = AMBIENTE_PISO * ligada;
    const f = Math.min(1, Math.max(0, (ALTURA_LUZ - 1.1 - alturaCamera) / 0.6)) * ligada;
    luminaria.visible = f > 0.01;
    nucleo.material.opacity = f;
    brilho.material.opacity = 0.14 * f;
    halo.material.opacity = 0.045 * f;
  }

  return { grupo, animar };
}
