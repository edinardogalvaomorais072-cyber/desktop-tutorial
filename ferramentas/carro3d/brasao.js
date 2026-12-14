// Brasão na ponta do capô (pedido do Edinardo em 14/12, para a apresentação).
//
// A malha é a peça do próprio modelo 3D (brasao-malha.js). A imagem do brasão
// é a que o Edinardo mandou, recortada do fundo (site/img/brasao.webp). Ela é
// projetada de cima, no plano do escudo: o "PORSCHE" fica para o lado do
// para-brisa, como no carro. A peça vai presa ao pivô do capô e abre junto.
import {
  BufferGeometry, BufferAttribute, Mesh, MeshStandardMaterial, TextureLoader,
  SRGBColorSpace, Vector3, PlaneGeometry, Matrix4,
} from "three";
import { BRASAO } from "./brasao-malha.js";

function decodificar(b64, Tipo) {
  const txt = atob(b64);
  const bytes = new Uint8Array(txt.length);
  for (let i = 0; i < txt.length; i++) bytes[i] = txt.charCodeAt(i);
  return new Tipo(bytes.buffer);
}

export function porBrasao(raiz, { url = "img/brasao.webp", renderer = null } = {}) {
  const pos = decodificar(BRASAO.posicoes, Float32Array);
  const nor = decodificar(BRASAO.normais, Float32Array);
  const idx = decodificar(BRASAO.indices, Uint16Array);

  // eixos no plano do escudo: u para o lado (x), v para trás e para cima (topo do brasão)
  const n = new Vector3(...BRASAO.normal).normalize();
  const eixoU = new Vector3(1, 0, 0);
  const eixoV = new Vector3().crossVectors(n, eixoU).normalize();
  if (eixoV.z > 0) eixoV.negate();
  const p = new Vector3();
  const us = [], vs = [];
  for (let i = 0; i < pos.length; i += 3) {
    p.set(pos[i], pos[i + 1], pos[i + 2]);
    us.push(p.dot(eixoU));
    vs.push(p.dot(eixoV));
  }
  const [u0, u1] = [Math.min(...us), Math.max(...us)];
  const [v0, v1] = [Math.min(...vs), Math.max(...vs)];
  const uv = new Float32Array((pos.length / 3) * 2);
  for (let k = 0; k < us.length; k++) {
    uv[k * 2] = (us[k] - u0) / (u1 - u0);
    uv[k * 2 + 1] = (vs[k] - v0) / (v1 - v0);
  }

  const geo = new BufferGeometry();
  geo.setAttribute("position", new BufferAttribute(pos, 3));
  geo.setAttribute("normal", new BufferAttribute(nor, 3));
  geo.setAttribute("uv", new BufferAttribute(uv, 2));
  geo.setIndex(new BufferAttribute(idx, 1));

  const mapa = new TextureLoader().load(url);
  mapa.colorSpace = SRGBColorSpace;
  if (renderer) mapa.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  // esmalte e metal dourado: brilha um pouco com o estúdio, sem apagar as cores
  const material = new MeshStandardMaterial({ map: mapa, metalness: 0.3, roughness: 0.4, envMapIntensity: 0.6 });
  const brasao = new Mesh(geo, material);
  brasao.name = "Brasao_Capo";
  brasao.receiveShadow = true;

  raiz.add(brasao);
  raiz.updateMatrixWorld(true);
  const pivo = raiz.getObjectByName("Pivo_Capo");
  if (pivo) pivo.attach(brasao); // abre e fecha junto com o capô
  return brasao;
}

// Brasão no centro do volante (pedido do Edinardo, 14/12). Um plano com a
// mesma imagem, agora com transparência no formato do escudo
// (site/img/brasao-volante.webp), deitado sobre o miolo do volante, com o
// topo do brasão para o alto do volante. centro e normal: o miolo do volante
// e para onde ele olha (para o motorista).
export function brasaoNoVolante(raiz, { centro, normal, altura = 0.05, url = "img/brasao-volante.webp", renderer = null } = {}) {
  const mapa = new TextureLoader().load(url);
  mapa.colorSpace = SRGBColorSpace;
  if (renderer) mapa.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const largura = altura * (253 / 320); // proporção da imagem
  const material = new MeshStandardMaterial({
    map: mapa, transparent: true, alphaTest: 0.4, metalness: 0.3, roughness: 0.4, envMapIntensity: 0.6,
  });
  const brasao = new Mesh(new PlaneGeometry(largura, altura), material);
  brasao.name = "Brasao_Volante";
  const z = normal.clone().normalize();
  const cima = new Vector3(0, 1, 0).sub(z.clone().multiplyScalar(z.y)).normalize(); // alto do volante
  const x = new Vector3().crossVectors(cima, z).normalize();
  brasao.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(x, cima, z));
  brasao.position.copy(centro);
  brasao.layers.set(1);
  raiz.add(brasao);
  return brasao;
}
