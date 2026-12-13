// Motor 3D da seção "Por dentro do boxer".
// A seção é alta e o palco fica preso na tela: conforme a página rola, o motor
// gira e se desmonta em etapas (lados, tampa, escape), e o texto da etapa muda.
// O motor em si é desenhado em motor-boxer.js.
import {
  WebGLRenderer, Scene, PerspectiveCamera, PMREMGenerator, DirectionalLight,
  ACESFilmicToneMapping, SRGBColorSpace, Vector3, Clock, Color, Mesh, PlaneGeometry,
  ShadowMaterial, MeshBasicMaterial, PCFSoftShadowMap, Box3,
} from "three";
import { montarEstudio, manchaSuave } from "./luz.js";
import { criarMotor } from "./motor-boxer.js";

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

// de onde a câmera olha no começo da seção (rad em volta do eixo y): -x e -z
const ANGULO_INICIAL = Math.PI * 1.27;

// Luz de cada etapa do texto, misturada conforme a rolagem.
// chave: de onde vem a luz que faz a sombra; contra: recorte atrás do motor
const LUZES = [
  { chave: [-0.6, 1, 0.5], forca: 3.0, cor: 0xfff1e0, contra: 1.6, expo: 0.85 }, // estúdio
  { chave: [1, 0.6, 0.2],  forca: 3.4, cor: 0xffd7aa, contra: 2.6, expo: 0.8 },  // lateral quente: mostra os lados abrindo
  { chave: [0.1, 1, 0.1],  forca: 3.6, cor: 0xffffff, contra: 1.4, expo: 0.85 }, // de cima: sombra da tampa subindo
  { chave: [-0.4, 0.5, -1], forca: 3.2, cor: 0xdfe8ff, contra: 2.8, expo: 0.82 }, // fria por trás: o escape saindo
];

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
  renderer.toneMappingExposure = 0.85;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false; // refeita só quando peças ou luz mudam
  const celular = window.matchMedia("(max-width: 859px), (pointer: coarse)").matches;

  const cena = new Scene();
  cena.environment = new PMREMGenerator(renderer).fromScene(montarEstudio(), 0.02).texture;
  cena.environmentIntensity = 1.1;
  const luz = new DirectionalLight(0xffffff, 3);
  luz.castShadow = true;
  luz.shadow.mapSize.set(celular ? 1024 : 2048, celular ? 1024 : 2048);
  Object.assign(luz.shadow.camera, { left: -1.6, right: 1.6, top: 1.6, bottom: -1.6, near: 0.5, far: 12 });
  luz.shadow.bias = -0.0005;
  luz.shadow.normalBias = 0.01;
  luz.shadow.radius = celular ? 3 : 5;
  cena.add(luz, luz.target);
  const recorte = new DirectionalLight(0xcfdcff, 1.6);
  cena.add(recorte);

  // chão que só mostra sombra, sombra de contato e poça de luz
  const chao = new Mesh(new PlaneGeometry(12, 12), new ShadowMaterial({ opacity: 0.7 }));
  chao.rotation.x = -Math.PI / 2;
  chao.receiveShadow = true;
  const contato = new Mesh(new PlaneGeometry(1.3, 1.9), new MeshBasicMaterial({
    map: manchaSuave(), transparent: true, depthWrite: false, color: 0x000000, opacity: 0.8,
  }));
  contato.rotation.x = -Math.PI / 2;
  const poca = new Mesh(new PlaneGeometry(4.5, 4.5), new MeshBasicMaterial({
    map: manchaSuave(), transparent: true, depthWrite: false, color: 0x8a9099, opacity: 0.18,
  }));
  poca.rotation.x = -Math.PI / 2;
  cena.add(chao, contato, poca);
  const luzA = { chave: new Vector3(), cor: new Color() };
  const meta = { chave: new Vector3(), cor: new Color() };
  let sombraAntes = "";
  const camera = new PerspectiveCamera(32, 1, 0.05, 30);
  const alvo = new Vector3(0, 0.36, 0);

  const grupos = {};
  let raiz = null;
  let pAtual = progresso();
  const relogio = new Clock();
  let quadro = null;
  const pedir = () => { if (!quadro) quadro = requestAnimationFrame(desenhar); };
  // Pistões e correia trabalham sem parar enquanto o motor está na tela
  // (com "reduzir movimento", ficam parados).
  const GIRO = 4.5; // rad/s do virabrequim: devagar, para dar para acompanhar
  let giro = 0, naTela = false;
  new IntersectionObserver(([e]) => { naTela = e.isIntersecting; if (naTela) { relogio.getDelta(); pedir(); } }).observe(lugar);

  function enquadrar() {
    const w = lugar.clientWidth, h = lugar.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    pedir();
  }

  // o motor é montado aqui mesmo (motor-boxer.js), sem arquivo para baixar
  const pronto = () => {
    raiz = criarMotor({ celular });
    cena.add(raiz);
    raiz.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    const base = new Box3().setFromObject(raiz).min.y;
    chao.position.y = base + 0.001;
    contato.position.y = base + 0.003;
    poca.position.y = base + 0.002;
    for (const nome in PECAS) {
      const o = raiz.getObjectByName(nome);
      if (o) grupos[nome] = { obj: o, base: o.position.clone() };
    }
    lugar.appendChild(renderer.domElement);
    lugar.classList.add("motor-3d--pronto");
    enquadrar();
  };
  pronto();

  const suave = (t) => t * t * (3 - 2 * t);
  const faixa = (p, de, ate) => suave(Math.min(1, Math.max(0, (p - de) / (ate - de))));

  function desenhar() {
    quadro = null;
    const dt = Math.min(relogio.getDelta(), 0.1);
    const pMeta = progresso();
    const k = calmo.matches ? 1 : 1 - Math.exp(-dt * 6);
    pAtual += (pMeta - pAtual) * k;
    const p = pAtual;
    const trabalhando = naTela && !calmo.matches && raiz?.userData.girar;
    if (trabalhando) { giro += dt * GIRO; raiz.userData.girar(giro); }

    for (const nome in grupos) {
      const { obj, base } = grupos[nome];
      const c = PECAS[nome];
      const t = faixa(p, c.de, c.ate);
      obj.position.set(base.x + c.para[0] * t, base.y + c.para[1] * t, base.z + c.para[2] * t);
    }

    // A câmera dá meia volta ao redor do motor durante a seção e se afasta
    // um pouco quando ele está aberto.
    // Começa como na foto de referência: de cima, três quartos pela frente do
    // motor (polias embaixo, câmbio à direita) e dá a volta pelo lado da frente.
    const angulo = ANGULO_INICIAL - p * Math.PI * 0.9;
    const aberto = faixa(p, 0.22, 0.9);
    // distância para o motor (e as peças abertas) caber na largura e na altura
    const meiaV = (camera.fov * Math.PI) / 360;
    const meiaH = Math.atan(Math.tan(meiaV) * camera.aspect);
    const raio = 0.74 + aberto * 0.3;
    const dist = raio / Math.sin(Math.min(meiaV, meiaH));
    const altura = dist * Math.tan(0.62 - Math.sin(p * Math.PI) * 0.22); // ~35° de cima na apresentação
    camera.position.set(Math.sin(angulo) * dist, alvo.y + altura, Math.cos(angulo) * dist);
    camera.lookAt(alvo);

    // luz: mistura as duas etapas em volta da rolagem atual
    const pos = Math.min(LUZES.length - 1, Math.max(0, p * LUZES.length - 0.5));
    const i0 = Math.floor(pos), i1 = Math.min(LUZES.length - 1, i0 + 1), t = suave(pos - i0);
    const a = LUZES[i0], b = LUZES[i1];
    const mix = (x, y) => x + (y - x) * t;
    meta.chave.set(...a.chave).normalize().lerp(new Vector3(...b.chave).normalize(), t).normalize();
    meta.cor.set(a.cor).lerp(new Color(b.cor), t);
    luzA.chave.copy(meta.chave);
    luzA.cor.copy(meta.cor);
    luz.position.copy(luzA.chave).multiplyScalar(5).add(alvo);
    luz.target.position.copy(alvo);
    luz.intensity = mix(a.forca, b.forca);
    luz.color.copy(luzA.cor);
    // contraluz sempre atrás do motor em relação à câmera
    recorte.position.set(-camera.position.x, 2.5, -camera.position.z);
    recorte.intensity = mix(a.contra, b.contra);
    renderer.toneMappingExposure = mix(a.expo, b.expo);
    // os softboxes refletidos no cromo giram ao contrário da câmera
    cena.environmentRotation.y = -angulo * 0.6;
    // sombra das peças se afastando, sem recalcular quando nada mudou
    const sombraAgora = p.toFixed(4);
    if (sombraAgora !== sombraAntes) { renderer.shadowMap.needsUpdate = true; sombraAntes = sombraAgora; }
    renderer.render(cena, camera);
    if (Math.abs(pMeta - pAtual) > 1e-4 || trabalhando) pedir();
  }

  window.addEventListener("scroll", pedir, { passive: true });
  window.addEventListener("resize", enquadrar);
}
