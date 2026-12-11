// Visualizador 3D do GT3 RS.
// O carro fica fixo ao fundo da página. A cada seção, a rolagem leva a câmera
// a um novo ângulo e pode abrir portas e capô. Os botões do topo também abrem
// portas e capô e ligam o giro de 360°.
import {
  WebGLRenderer, Scene, PerspectiveCamera, AnimationMixer, PMREMGenerator, DirectionalLight,
  ACESFilmicToneMapping, SRGBColorSpace, Clock, Vector3,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

const lugar = document.getElementById("carro-3d");      // espaço do carro no topo (tem a foto de espera)
const aviso = document.getElementById("carro-estado");
const controles = document.querySelectorAll("[data-animacao]");
const calmo = window.matchMedia("(prefers-reduced-motion: reduce)");
const ERRO = "Não foi possível abrir o modelo 3D neste navegador. A foto do carro continua aqui.";

// Paradas da câmera, uma por seção (data-cena no HTML).
// dir: de onde a câmera olha (x = lado esquerdo do carro, y = altura, z = frente)
// lado: onde o carro aparece na tela no computador (-1 esquerda, 0 centro, 1 direita)
const CENAS = {
  topo:      { dir: [-0.66, 0.18, 0.73], dist: 10, alvo: [0, 1.05, 0],    lado: 0,  portas: 0, capo: 0 },
  motor:     { dir: [0.62, 0.16, -0.77], dist: 8.6, alvo: [0, 0.6, -0.4],  lado: 1,  portas: 0, capo: 0 },
  pista:     { dir: [1, 0.07, 0.02],     dist: 11, alvo: [0, 0.6, 0],     lado: -1, portas: 0, capo: 0 },
  testdrive: { dir: [0.75, 0.6, 0.55],   dist: 8.2, alvo: [0.1, 0.55, 0],  lado: 1,  portas: 1, capo: 1 },
};

function falhar() {
  lugar.classList.add("carro-3d--falhou");
  aviso.textContent = ERRO;
  controles.forEach((b) => (b.disabled = true));
}

let renderer;
try {
  renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
} catch (e) {
  falhar();
}
if (renderer) iniciar();

function iniciar() {
  const palco = document.createElement("div");
  palco.className = "palco-3d";
  palco.setAttribute("aria-hidden", "true");
  document.body.prepend(palco);

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  palco.appendChild(renderer.domElement);

  const cena = new Scene();
  cena.environment = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  const luz = new DirectionalLight(0xffffff, 1.6);
  luz.position.set(-4, 6, 3);
  cena.add(luz);
  const recorte = new DirectionalLight(0xdfe6ff, 1.2);
  recorte.position.set(5, 3, -6);
  cena.add(recorte);
  const camera = new PerspectiveCamera(30, 1, 0.1, 60);

  // Estado atual (suavizado) e estado pedido pela rolagem e pelos botões.
  const atual = { dir: new Vector3(...CENAS.topo.dir).normalize(), dist: CENAS.topo.dist, alvo: new Vector3(...CENAS.topo.alvo), lado: 0, giro: 0 };
  const pedido = { dir: new Vector3(), dist: 0, alvo: new Vector3(), lado: 0, portas: 0, capo: 0 };
  const botoes = { Porta_Esquerda_Abrir: 0, Porta_Direita_Abrir: 0, Capo_Abrir: 0, girando: false };
  const aberturas = { Porta_Esquerda_Abrir: 0, Porta_Direita_Abrir: 0, Capo_Abrir: 0 };

  let largura = 0, altura = 0, estreito = false;
  function enquadrar() {
    largura = window.innerWidth;
    altura = window.innerHeight;
    estreito = largura < 860;
    renderer.setSize(largura, altura, false);
    camera.aspect = largura / altura;
    camera.updateProjectionMatrix();
    lerRolagem();
    pedirQuadro();
  }

  // Onde fica cada seção: a câmera vai de uma parada à outra conforme o meio
  // da tela passa do meio de uma seção para o da seguinte.
  const secoes = [...document.querySelectorAll("[data-cena]")];
  const engenharia = document.getElementById("engenharia");
  const suave = (t) => t * t * (3 - 2 * t);
  function lerRolagem() {
    const meio = altura / 2;
    const centros = secoes.map((s) => {
      const r = s.getBoundingClientRect();
      return r.top + Math.min(r.height, altura) / 2;
    });
    let i = 0;
    while (i < secoes.length - 1 && centros[i + 1] <= meio) i++;
    let t = 0;
    if (i < secoes.length - 1 && centros[i] < meio) {
      t = (meio - centros[i]) / (centros[i + 1] - centros[i]);
    }
    t = calmo.matches ? Math.round(t) : suave(Math.min(1, Math.max(0, t)));
    const a = CENAS[secoes[i].dataset.cena];
    const b = CENAS[secoes[Math.min(i + 1, secoes.length - 1)].dataset.cena];
    const mix = (x, y) => x + (y - x) * t;
    pedido.dir.set(...a.dir).normalize().lerp(new Vector3(...b.dir).normalize(), t).normalize();
    pedido.dist = mix(a.dist, b.dist) * (estreito ? 1.8 : 1);
    pedido.alvo.set(...a.alvo).lerp(new Vector3(...b.alvo), t);
    pedido.lado = estreito ? 0 : mix(a.lado, b.lado);
    pedido.portas = mix(a.portas, b.portas);
    pedido.capo = mix(a.capo, b.capo);
    // na seção de engenharia o carro some para dar lugar ao motor
    if (engenharia) {
      const r = engenharia.getBoundingClientRect();
      const entra = Math.min(1, Math.max(0, (altura * 0.7 - r.top) / (altura * 0.4)));
      const sai = Math.min(1, Math.max(0, (r.bottom - altura * 0.3) / (altura * 0.4)));
      palco.style.opacity = String(1 - Math.min(entra, sai));
    }
  }

  let mixer = null, raiz = null;
  const acoes = {};
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const pronto = (gltf) => {
    raiz = gltf.scene;
    cena.add(raiz);
    mixer = new AnimationMixer(raiz);
    for (const clipe of gltf.animations) {
      if (clipe.name === "Giro_360") continue; // o giro é feito aqui, somado à rolagem
      const a = mixer.clipAction(clipe);
      a.play();
      a.paused = true;
      acoes[clipe.name] = a;
    }
    ligarBotoes();
    lugar.classList.add("carro-3d--pronto");
    document.documentElement.classList.add("tem-3d");
    aviso.textContent = "Role a página para ver o carro de outros ângulos.";
    enquadrar();
  };
  if (window.MODELO_GLB_B64) {
    try {
      const bin = Uint8Array.from(atob(window.MODELO_GLB_B64), (c) => c.charCodeAt(0));
      loader.parse(bin.buffer, "", pronto, falhar);
    } catch (e) { falhar(); }
  } else {
    loader.load(lugar.dataset.modelo, pronto, undefined, falhar);
  }

  const relogio = new Clock();
  let quadro = null;
  function pedirQuadro() {
    if (!quadro) quadro = requestAnimationFrame(desenhar);
  }
  const chegar = (de, para, k) => de + (para - de) * k;

  function desenhar() {
    quadro = null;
    const dt = Math.min(relogio.getDelta(), 0.1);
    const k = calmo.matches ? 1 : 1 - Math.exp(-dt * 5);
    let mexendo = false;

    atual.dir.lerp(pedido.dir, k).normalize();
    atual.alvo.lerp(pedido.alvo, k);
    atual.dist = chegar(atual.dist, pedido.dist, k);
    atual.lado = chegar(atual.lado, pedido.lado, k);
    if (atual.dir.distanceTo(pedido.dir) > 1e-3 || Math.abs(atual.dist - pedido.dist) > 1e-3 ||
        Math.abs(atual.lado - pedido.lado) > 1e-3) mexendo = true;

    if (botoes.girando) { atual.giro += dt * 0.6; mexendo = true; }
    if (raiz) raiz.rotation.y = atual.giro;

    if (mixer) {
      const kp = calmo.matches ? 1 : 1 - Math.exp(-dt * 4);
      for (const nome in acoes) {
        const daRolagem = nome === "Capo_Abrir" ? pedido.capo : pedido.portas;
        const meta = Math.max(botoes[nome], daRolagem);
        aberturas[nome] = chegar(aberturas[nome], meta, kp);
        if (Math.abs(aberturas[nome] - meta) > 1e-3) mexendo = true;
        const a = acoes[nome];
        a.time = aberturas[nome] * a.getClip().duration;
      }
      mixer.update(0);
    }

    camera.position.copy(atual.dir).multiplyScalar(atual.dist).add(atual.alvo);
    camera.lookAt(atual.alvo);
    // desloca a imagem para o carro ficar do lado oposto ao texto
    const subir = estreito ? altura * 0.16 : 0; // no celular o carro fica na metade de cima
    if (Math.abs(atual.lado) > 1e-3 || subir) {
      camera.setViewOffset(largura, altura, -atual.lado * largura * 0.22, subir, largura, altura);
    } else {
      camera.clearViewOffset();
    }
    renderer.render(cena, camera);
    if (mexendo) pedirQuadro();
  }

  window.addEventListener("scroll", () => { lerRolagem(); pedirQuadro(); }, { passive: true });
  window.addEventListener("resize", enquadrar);
  calmo.addEventListener?.("change", pedirQuadro);
  enquadrar();

  function ligarBotoes() {
    controles.forEach((botao) => {
      const nome = botao.dataset.animacao;
      if (nome !== "Giro_360" && !acoes[nome]) { botao.disabled = true; return; }
      botao.disabled = false;
      botao.addEventListener("click", () => {
        const ligar = botao.getAttribute("aria-pressed") !== "true";
        botao.setAttribute("aria-pressed", String(ligar));
        botao.textContent = ligar ? botao.dataset.rotuloAtivo : botao.dataset.rotulo;
        if (nome === "Giro_360") botoes.girando = ligar;
        else botoes[nome] = ligar ? 1 : 0;
        relogio.getDelta();
        pedirQuadro();
      });
    });
  }
}
