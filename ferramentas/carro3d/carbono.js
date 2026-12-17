// Pacote Weissach no "Monte o seu" (pedido do Edinardo, 15/12): capô, teto e
// capas dos retrovisores em carbono aparente, com a trama da fibra à mostra
// e verniz brilhante por cima.
//
// O modelo veio sem coordenadas de textura (UV). A trama é desenhada num
// canvas e projetada aqui: de cima no capô e no teto, e pelo lado que a face
// mais encara nas capas dos retrovisores. As capas fazem parte da malha da
// porta; o pedaço delas é separado numa malha própria, que abre com a porta.
import {
  BufferAttribute, BufferGeometry, CanvasTexture, Matrix3, Matrix4, Mesh,
  MeshPhysicalMaterial, RepeatWrapping, SRGBColorSpace, Vector3,
} from "three";

const TRAMA = 0.065;           // metros por repetição do desenho (8 fios de ~8 mm, para a trama aparecer na tela)
// capô (as partes pintadas e as faixas) e teto
const DE_CIMA = ["hood_040_CarPaint_0", "hood_039_CarPaint_carbon_0", "Object025_CarPaint_carbon_0"];
const PORTAS = ["door_L_01_CarPaint_0", "door_R_01_CarPaint_0"];
// onde fica a capa do retrovisor, no espaço do carro (esquerda = +x, frente = +z)
const naCapa = (p) => Math.abs(p.x) > 0.84 && p.y > 0.84 && p.z > 0.1 && p.z < 0.42;

// sarja 2x2, como a do carbono de carro: cada fio passa por cima de dois e por baixo de dois
function desenharTrama() {
  const N = 8, T = 64;
  const c = document.createElement("canvas");
  c.width = c.height = N * T;
  const g = c.getContext("2d");
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const deEmPe = (i + j) % 4 < 2; // aqui o fio vertical está por cima
      const x = i * T, y = j * T;
      const grad = deEmPe ? g.createLinearGradient(x, 0, x + T, 0) : g.createLinearGradient(0, y, 0, y + T);
      grad.addColorStop(0, "#0b0c0e");
      grad.addColorStop(0.5, deEmPe ? "#3a3e44" : "#272a2f");
      grad.addColorStop(1, "#0b0c0e");
      g.fillStyle = grad;
      g.fillRect(x, y, T, T);
      // fibras finas no sentido do fio
      g.globalAlpha = 0.22;
      g.strokeStyle = "#000";
      g.lineWidth = 1;
      g.beginPath();
      for (let k = 2.5; k < T; k += 4) {
        if (deEmPe) { g.moveTo(x + k, y); g.lineTo(x + k, y + T); }
        else { g.moveTo(x, y + k); g.lineTo(x + T, y + k); }
      }
      g.stroke();
      g.globalAlpha = 1;
    }
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  return t;
}

// coordenadas da trama para cada vértice da malha, no espaço do carro
function projetar(malha, raiz, deCima) {
  const geo = malha.geometry;
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const M = new Matrix4().copy(raiz.matrixWorld).invert().multiply(malha.matrixWorld);
  const N = new Matrix3().getNormalMatrix(M);
  const uv = new Float32Array(pos.count * 2);
  const p = new Vector3(), n = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).applyMatrix4(M);
    n.fromBufferAttribute(nor, i).applyMatrix3(N);
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    let u, v;
    if (deCima || (ay >= ax && ay >= az)) { u = p.x; v = p.z; }
    else if (ax >= az) { u = p.z; v = p.y; }
    else { u = p.x; v = p.y; }
    uv[i * 2] = u / TRAMA;
    uv[i * 2 + 1] = v / TRAMA;
  }
  return new BufferAttribute(uv, 2);
}

// Modelo Weissach (16/12): o carbono do capô, do teto e das capas dos
// retrovisores já vem no modelo, com material próprio (Carbono_Weissach).
// Desligar o pacote pinta essas peças com a pintura do carro.
function carbonoDoModelo(raiz) {
  const pecas = [];
  let pintura = null;
  raiz.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    if (o.material.name === "Carbono_Weissach") pecas.push({ malha: o, carbono: o.material });
    else if (o.material.name === "Pintura") pintura = o.material;
  });
  if (!pecas.length || !pintura) return null;
  let ligado = true;
  return {
    get ligado() { return ligado; },
    ligar(sim) {
      ligado = !!sim;
      for (const p of pecas) p.malha.material = ligado ? p.carbono : pintura;
    },
  };
}

export function prepararCarbono(raiz, { renderer = null } = {}) {
  raiz.updateMatrixWorld(true);
  const doModelo = carbonoDoModelo(raiz);
  if (doModelo) return doModelo;
  const trama = desenharTrama();
  if (renderer) trama.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const carbono = new MeshPhysicalMaterial({
    name: "Carbono_Aparente",
    map: trama,
    metalness: 0.2,
    roughness: 0.42,
    clearcoat: 1,            // o verniz por cima da fibra
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.1,
  });

  const trocas = [];   // capô e teto: só trocam de material
  const capas = [];    // retrovisores: malha separada da porta
  raiz.traverse((o) => {
    if (!o.isMesh) return;
    if (DE_CIMA.includes(o.name)) {
      o.geometry.setAttribute("uv", projetar(o, raiz, true));
      trocas.push({ malha: o, original: o.material });
    } else if (PORTAS.includes(o.name) && o.geometry.index) {
      const geo = o.geometry;
      const M = new Matrix4().copy(raiz.matrixWorld).invert().multiply(o.matrixWorld);
      const pos = geo.attributes.position, idx = geo.index.array;
      const p = new Vector3();
      const dentro = new Uint8Array(pos.count);
      for (let i = 0; i < pos.count; i++) dentro[i] = naCapa(p.fromBufferAttribute(pos, i).applyMatrix4(M)) ? 1 : 0;
      const daCapa = [], semCapa = [];
      for (let t = 0; t < idx.length; t += 3) {
        const alvo = dentro[idx[t]] && dentro[idx[t + 1]] && dentro[idx[t + 2]] ? daCapa : semCapa;
        alvo.push(idx[t], idx[t + 1], idx[t + 2]);
      }
      if (!daCapa.length) return;
      const Tipo = idx.constructor;
      const capaGeo = new BufferGeometry();
      for (const nome in geo.attributes) capaGeo.setAttribute(nome, geo.attributes[nome]);
      capaGeo.setAttribute("uv", projetar(o, raiz, false));
      capaGeo.setIndex(new BufferAttribute(new Tipo(daCapa), 1));
      const capa = new Mesh(capaGeo, carbono);
      capa.name = o.name.replace("CarPaint", "Capa_Carbono");
      capa.castShadow = o.castShadow;
      capa.receiveShadow = o.receiveShadow;
      capa.visible = false;
      o.add(capa); // filha da porta: abre junto
      capas.push({ porta: o, capa, inteira: geo.index, semCapa: new BufferAttribute(new Tipo(semCapa), 1) });
    }
  });

  let ligado = false;
  return {
    get ligado() { return ligado; },
    ligar(sim) {
      ligado = !!sim;
      for (const t of trocas) t.malha.material = ligado ? carbono : t.original;
      for (const c of capas) {
        c.porta.geometry.setIndex(ligado ? c.semCapa : c.inteira);
        c.capa.visible = ligado;
      }
    },
  };
}
