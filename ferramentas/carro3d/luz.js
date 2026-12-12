// Peças de luz usadas pelo carro e pelo motor.
import {
  Scene, Mesh, SphereGeometry, BoxGeometry, MeshBasicMaterial, Color, BackSide, CanvasTexture,
} from "three";

// Estúdio fotográfico escuro com softboxes. Ele não aparece na tela: serve só
// para os reflexos na pintura, nos vidros e nas rodas.
export function montarEstudio() {
  const estudio = new Scene();
  const sala = new Mesh(new SphereGeometry(20, 32, 16), new MeshBasicMaterial({ color: 0x1b1d20, side: BackSide }));
  estudio.add(sala);
  const painel = (w, h, cor, forca, x, y, z, olhar = [0, 0, 0]) => {
    const m = new Mesh(new BoxGeometry(w, h, 0.05), new MeshBasicMaterial({ color: new Color(cor).multiplyScalar(forca) }));
    m.position.set(x, y, z);
    m.lookAt(...olhar);
    estudio.add(m);
  };
  painel(10, 4, 0xffffff, 5, 0, 9, 0, [0, 0, 0]);          // teto: brilho longo no capô e no teto
  painel(1.6, 7, 0xfff1de, 6, -8, 3, 3);                   // faixa vertical quente
  painel(1.6, 7, 0xdfe8ff, 5, 8, 3, -2);                   // faixa vertical fria
  painel(9, 0.8, 0xffffff, 4, 0, 1.2, -9);                 // faixa baixa: linha na lateral
  painel(4, 2, 0xffd2a0, 1.2, 3, 0.6, 8);                    // rebatedor quente baixo
  return estudio;
}

// Mancha radial suave para a sombra de contato.
// Brilho concentrado, que cai rápido do centro para fora (sem borda de disco):
// para o farol "estourando" na lente e o risco anamórfico da abertura.
export function brilhoFino() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(0.07, "rgba(255,255,255,.75)");
  r.addColorStop(0.22, "rgba(255,255,255,.22)");
  r.addColorStop(0.5, "rgba(255,255,255,.05)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return new CanvasTexture(c);
}

export function manchaSuave() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const r = g.createRadialGradient(64, 64, 6, 64, 64, 64);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(0.55, "rgba(255,255,255,.55)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return new CanvasTexture(c);
}
