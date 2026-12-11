// Visualizador 3D do GT3 RS: carrega site/modelo/gt3rs.glb e liga os botões
// de portas, capô e giro às animações que vêm dentro do arquivo.
import {
  WebGLRenderer, Scene, PerspectiveCamera, AnimationMixer, LoopOnce, LoopRepeat,
  PMREMGenerator, DirectionalLight, ACESFilmicToneMapping, SRGBColorSpace, Clock, Box3, Vector3,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

const palco = document.getElementById("carro-3d");
const aviso = document.getElementById("carro-estado");
const controles = document.querySelectorAll("[data-animacao]");
const calmo = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function falhar(texto) {
  palco.classList.add("carro-3d--falhou");
  aviso.textContent = texto;
  controles.forEach((b) => (b.disabled = true));
}

let renderer;
try {
  renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
} catch (e) {
  falhar("Seu navegador não abriu o modelo 3D. A foto do carro continua aqui.");
}

if (renderer) iniciar();

function iniciar() {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.domElement.setAttribute("aria-hidden", "true");
  palco.appendChild(renderer.domElement);

  const cena = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  cena.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const luz = new DirectionalLight(0xffffff, 1.6);
  luz.position.set(-4, 6, 3);
  cena.add(luz);
  const recorte = new DirectionalLight(0xdfe6ff, 1.2);
  recorte.position.set(5, 3, -6);
  cena.add(recorte);

  const camera = new PerspectiveCamera(30, 1, 0.1, 60);
  const orbita = new OrbitControls(camera, renderer.domElement);
  orbita.enableDamping = true;
  orbita.enablePan = false;
  orbita.minDistance = 4.5;
  orbita.maxDistance = 13;
  orbita.minPolarAngle = 0.35;
  orbita.maxPolarAngle = 1.52;
  orbita.target.set(0, 0.55, 0);

  function enquadrar() {
    const w = palco.clientWidth, h = palco.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // telas estreitas afastam a câmera para o carro inteiro caber
    const dist = camera.aspect < 1 ? 11 : camera.aspect < 1.6 ? 7.8 : 7.4;
    camera.updateProjectionMatrix();
    return dist;
  }
  const dist = enquadrar();
  camera.position.set(-0.66, 0.18, 0.73).normalize().multiplyScalar(dist).add(new Vector3(0, 0.55, 0));
  orbita.update();
  new ResizeObserver(() => { enquadrar(); pedirQuadro(); }).observe(palco);

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  loader.load(
    palco.dataset.modelo,
    (gltf) => {
      cena.add(gltf.scene);
      const mixer = new AnimationMixer(gltf.scene);
      const acoes = {};
      for (const clipe of gltf.animations) {
        const a = mixer.clipAction(clipe);
        if (clipe.name === "Giro_360") {
          a.setLoop(LoopRepeat);
        } else {
          a.setLoop(LoopOnce);
          a.clampWhenFinished = true;
        }
        acoes[clipe.name] = a;
      }
      ligarBotoes(acoes);
      animando.mixer = mixer;
      palco.classList.add("carro-3d--pronto");
      aviso.textContent = "Modelo 3D carregado. Arraste para girar.";
      pedirQuadro();
    },
    undefined,
    () => falhar("Não foi possível carregar o modelo 3D. A foto do carro continua aqui."),
  );

  // Desenha só quando algo muda: animação tocando, arraste ou redimensionamento.
  const relogio = new Clock();
  const animando = { mixer: null, ativos: 0 };
  let quadro = null;
  function pedirQuadro() {
    if (!quadro) quadro = requestAnimationFrame(desenhar);
  }
  function desenhar() {
    quadro = null;
    const dt = relogio.getDelta();
    if (animando.mixer) animando.mixer.update(dt);
    const mexendo = orbita.update();
    renderer.render(cena, camera);
    if (animando.ativos > 0 || mexendo) pedirQuadro();
  }
  orbita.addEventListener("change", pedirQuadro);
  orbita.addEventListener("start", () => { relogio.getDelta(); pedirQuadro(); });

  function ligarBotoes(acoes) {
    controles.forEach((botao) => {
      const acao = acoes[botao.dataset.animacao];
      if (!acao) { botao.disabled = true; return; }
      botao.disabled = false;
      const [rotuloFechado, rotuloAberto] = [botao.dataset.rotulo, botao.dataset.rotuloAtivo];
      let tocando = false;

      botao.addEventListener("click", () => {
        const ligar = botao.getAttribute("aria-pressed") !== "true";
        botao.setAttribute("aria-pressed", String(ligar));
        botao.textContent = ligar ? rotuloAberto : rotuloFechado;
        if (!tocando) { animando.ativos++; tocando = true; }
        relogio.getDelta();

        if (acao.loop === LoopRepeat) {
          // giro: liga e desliga, retomando de onde parou
          if (ligar) { acao.paused = false; acao.play(); }
          else { acao.paused = true; animando.ativos--; tocando = false; }
        } else {
          // portas e capô: abrem para frente, fecham tocando ao contrário
          acao.paused = false;
          acao.timeScale = ligar ? 1 : -1;
          if (ligar && !acao.isRunning() && acao.time === 0) acao.reset();
          acao.play();
        }
        pedirQuadro();
      });

      if (acao.loop === LoopOnce) {
        acao.getMixer().addEventListener("finished", (e) => {
          if (e.action === acao && tocando) { animando.ativos--; tocando = false; }
        });
      }
    });

    // Sem preferência por menos movimento, o carro já começa girando devagar.
    const giro = [...controles].find((b) => b.dataset.animacao === "Giro_360");
    if (giro && !calmo) giro.click();
  }
}
