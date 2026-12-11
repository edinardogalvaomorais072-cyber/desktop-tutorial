// Motor 3D da seção "Por dentro do boxer".
// A seção é alta e o palco fica preso na tela: conforme a página rola, o motor
// gira e se desmonta em etapas (lados, tampa, escape), e o texto da etapa muda.
import {
  WebGLRenderer, Scene, PerspectiveCamera, PMREMGenerator, DirectionalLight,
  ACESFilmicToneMapping, SRGBColorSpace, Vector3, Clock,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

const secao = document.getElementById("engenharia");
const lugar = document.getElementById("motor-3d");
const etapas = [...document.querySelectorAll("#etapas .etapa")];
const calmo = window.matchMedia("(prefers-reduced-motion: reduce)");

// Quanto cada grupo de peças se afasta, e em que trecho da rolagem (0 a 1).
const PECAS = {
  Cilindros_Esquerda: { para: [-0.34, 0, 0], de: 0.22, ate: 0.42 },
  Cilindros_Direita:  { para: [0.34, 0, 0],  de: 0.22, ate: 0.42 },
  Tampa:              { para: [0, 0.34, 0],  de: 0.47, ate: 0.67 },
  Escape:             { para: [0, 0, -0.42], de: 0.72, ate: 0.9 },
};

// Etapa do texto: muda a cada quarto da seção.
function marcarEtapa(p) {
  const i = Math.min(etapas.length - 1, Math.floor(p * etapas.length));
  etapas.forEach((e, n) => e.classList.toggle("ativa", n === i));
}

function progresso() {
  const r = secao.getBoundingClientRect();
  const curso = r.height - window.innerHeight;
  return curso > 0 ? Math.min(1, Math.max(0, -r.top / curso)) : 0;
}

if (secao && lugar) {
  // O texto acompanha a rolagem mesmo sem 3D.
  const atualizarTexto = () => marcarEtapa(progresso());
  window.addEventListener("scroll", atualizarTexto, { passive: true });
  atualizarTexto();

  // Só carrega o motor quando a seção está chegando perto.
  const vigia = new IntersectionObserver((entradas) => {
    if (entradas.some((e) => e.isIntersecting)) {
      vigia.disconnect();
      iniciar();
    }
  }, { rootMargin: "100% 0px" });
  vigia.observe(secao);
}

function iniciar() {
  let renderer;
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true });
  } catch (e) {
    return; // fica a imagem
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.8;

  const cena = new Scene();
  cena.environment = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  const luz = new DirectionalLight(0xffffff, 1.4);
  luz.position.set(3, 5, 2);
  cena.add(luz);
  const recorte = new DirectionalLight(0xdfe6ff, 0.9);
  recorte.position.set(-4, 2, -4);
  cena.add(recorte);
  const camera = new PerspectiveCamera(32, 1, 0.05, 30);
  const alvo = new Vector3(0, 0.36, 0);

  const grupos = {};
  let raiz = null;
  let pAtual = progresso();
  const relogio = new Clock();
  let quadro = null;
  const pedir = () => { if (!quadro) quadro = requestAnimationFrame(desenhar); };

  function enquadrar() {
    const w = lugar.clientWidth, h = lugar.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    pedir();
  }

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const pronto = (gltf) => {
    raiz = gltf.scene;
    cena.add(raiz);
    for (const nome in PECAS) {
      const o = raiz.getObjectByName(nome);
      if (o) grupos[nome] = { obj: o, base: o.position.clone() };
    }
    lugar.appendChild(renderer.domElement);
    lugar.classList.add("motor-3d--pronto");
    enquadrar();
  };
  // A prévia não serve arquivos .glb: lá o motor vem embutido num .js.
  if (window.MOTOR_GLB_B64) {
    const bin = Uint8Array.from(atob(window.MOTOR_GLB_B64), (c) => c.charCodeAt(0));
    loader.parse(bin.buffer, "", pronto, () => {});
  } else {
    loader.load(lugar.dataset.modelo, pronto, undefined, () => {});
  }

  const suave = (t) => t * t * (3 - 2 * t);
  const faixa = (p, de, ate) => suave(Math.min(1, Math.max(0, (p - de) / (ate - de))));

  function desenhar() {
    quadro = null;
    const dt = Math.min(relogio.getDelta(), 0.1);
    const pMeta = progresso();
    const k = calmo.matches ? 1 : 1 - Math.exp(-dt * 6);
    pAtual += (pMeta - pAtual) * k;
    const p = pAtual;

    for (const nome in grupos) {
      const { obj, base } = grupos[nome];
      const c = PECAS[nome];
      const t = faixa(p, c.de, c.ate);
      obj.position.set(base.x + c.para[0] * t, base.y + c.para[1] * t, base.z + c.para[2] * t);
    }

    // A câmera dá meia volta ao redor do motor durante a seção e se afasta
    // um pouco quando ele está aberto.
    const angulo = 0.75 + p * Math.PI * 0.9;
    const aberto = faixa(p, 0.22, 0.9);
    // distância para o motor (e as peças abertas) caber na largura e na altura
    const meiaV = (camera.fov * Math.PI) / 360;
    const meiaH = Math.atan(Math.tan(meiaV) * camera.aspect);
    const raio = 0.74 + aberto * 0.3;
    const dist = raio / Math.sin(Math.min(meiaV, meiaH));
    const altura = 0.9 + Math.sin(p * Math.PI) * 0.5;
    camera.position.set(Math.sin(angulo) * dist, alvo.y + altura, Math.cos(angulo) * dist);
    camera.lookAt(alvo);
    renderer.render(cena, camera);
    if (Math.abs(pMeta - pAtual) > 1e-4) pedir();
  }

  window.addEventListener("scroll", pedir, { passive: true });
  window.addEventListener("resize", enquadrar);
}
