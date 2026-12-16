// Abertura de cinema (a cortina preta .abertura; quem a comanda é o carro3d.js).
// A página sempre recarrega no topo, para a abertura tocar. Se o código 3D não
// assumir a cortina em 30 s (sem módulos, erro de rede), ela some daqui.
{
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  const cortina = document.querySelector(".abertura");
  if (cortina) {
    setTimeout(() => {
      if (!cortina.isConnected || cortina.classList.contains("abertura--viva")) return;
      cortina.classList.add("abertura--sai");
      setTimeout(() => cortina.remove(), 600);
    }, 30000);
  }
}

// Conta-giros: segurar o pedal sobe o giro até 9.000 rpm; soltar faz voltar à lenta.
const MIN = 1000;
const MAX = 9000;
const LIMITE = 8600; // perto do corte: a faixa-limite acende

const botao = document.getElementById("acelerar");
const saida = document.getElementById("rpm");
const ponteiro = document.getElementById("ponteiro");
const velocidade = document.getElementById("velocidade");
const marcha = document.getElementById("marcha");
const painel = botao.closest(".conta-giros");

let rpm = MIN;
let acelerando = false;
let ultimo = null;
let quadro = null;

const formato = new Intl.NumberFormat("pt-BR");

function desenhar() {
  // o mostrador vai de 0 a 10 mil rpm em 270 graus
  ponteiro.style.setProperty("--giro", `${-135 + (rpm / 10000) * 270}deg`);
  // em primeira marcha: parado na lenta, perto de 60 km/h no corte (ilustrativo)
  const kmh = Math.round(((rpm - MIN) / (MAX - MIN)) * 62);
  velocidade.textContent = String(kmh);
  marcha.textContent = kmh > 0 ? "1" : "N";
  saida.textContent = formato.format(Math.round(rpm / 50) * 50);
  painel.classList.toggle("no-limite", rpm >= LIMITE);
  // o carro 3D acende as lanternas conforme o giro
  window.dispatchEvent(new CustomEvent("rpm", { detail: (rpm - MIN) / (MAX - MIN) }));
}

function passo(agora) {
  const dt = ultimo ? (agora - ultimo) / 1000 : 0;
  ultimo = agora;

  if (acelerando) {
    // sobe mais devagar perto do limite, como um motor de verdade
    rpm += (MAX - rpm) * 2.2 * dt + 900 * dt;
  } else {
    rpm -= (rpm - MIN) * 3 * dt + 400 * dt;
  }
  rpm = Math.min(MAX, Math.max(MIN, rpm));
  desenhar();

  if (acelerando || rpm > MIN) {
    quadro = requestAnimationFrame(passo);
  } else {
    quadro = null;
    ultimo = null;
  }
}

// o som do motor (som-motor.js) ouve o evento "pedal"
function avisarPedal() {
  window.dispatchEvent(new CustomEvent("pedal", { detail: acelerando }));
}
// Pedais: o do conta-giros (#acelerar) e o do cockpit ([data-pedal]) mexem no mesmo motor
const pedais = [...document.querySelectorAll("#acelerar, [data-pedal]")];
function iniciar(pedal) {
  const antes = acelerando;
  acelerando = true;
  pedal.classList.add("ativo");
  if (!antes) avisarPedal();
  if (!quadro) quadro = requestAnimationFrame(passo);
}
function parar() {
  const antes = acelerando;
  acelerando = false;
  pedais.forEach((p) => p.classList.remove("ativo"));
  if (antes) avisarPedal();
}

for (const pedal of pedais) {
  pedal.addEventListener("pointerdown", (e) => { e.preventDefault(); iniciar(pedal); });
  ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => pedal.addEventListener(ev, parar));
  pedal.addEventListener("keydown", (e) => {
    if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); iniciar(pedal); }
  });
  pedal.addEventListener("keyup", (e) => { if (e.key === " " || e.key === "Enter") parar(); });
  pedal.addEventListener("blur", parar);
}

desenhar();

// Formulário de demonstração: valida e confirma, sem enviar nada.
const form = document.getElementById("form-td");
const msg = document.getElementById("form-msg");

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const vazios = [...form.querySelectorAll("input[required]")].filter((i) => !i.value.trim());
  form.querySelectorAll("input").forEach((i) => i.removeAttribute("aria-invalid"));

  if (vazios.length) {
    vazios.forEach((i) => i.setAttribute("aria-invalid", "true"));
    msg.className = "form-msg erro";
    msg.textContent = "Preencha nome, cidade e data para agendar.";
    vazios[0].focus();
    return;
  }

  const nome = form.nome.value.trim().split(" ")[0];
  msg.className = "form-msg";
  msg.textContent = `Test drive agendado, ${nome}. (Demonstração: nenhum dado foi enviado.)`;
  form.reset();
});

// Letreiro do topo: luzes brancas dando voltas sem parar no contorno das letras.
const letreiro = document.querySelector(".hero__letreiro");
if (letreiro) {
  // mantém o traço com a mesma espessura em pixels em qualquer tela
  const ajustar = () => {
    const largura = letreiro.getBoundingClientRect().width;
    if (largura) letreiro.style.setProperty("--k", String(letreiro.viewBox.baseVal.width / largura));
  };
  ajustar();
  window.addEventListener("resize", ajustar);

  // cada camada: tamanho do traço de luz e quanto ele vai à frente (em % do contorno)
  const CAMADAS = { brilho: [6, 4], rastro: [10, 0], luz: [2.5, 7.5] };
  const VOLTA = 4000; // ms para uma volta completa
  const luzes = [];
  letreiro.querySelectorAll(".letra").forEach((letra, i) => {
    for (const nome in CAMADAS) {
      const p = letra.querySelector(`.letra__${nome}`);
      p.removeAttribute("pathLength"); // trabalha com o comprimento real
      const total = p.getTotalLength();
      const [tam, frente] = CAMADAS[nome];
      const traco = (tam / 100) * total;
      p.style.strokeDasharray = `${traco} ${total - traco}`; // período = contorno inteiro, sem emenda
      luzes.push({ p, total, frente: (frente / 100) * total, atraso: i * 0.2 });
    }
  });

  let visivel = true;
  new IntersectionObserver(([e]) => { visivel = e.isIntersecting; if (visivel) pedir(); }).observe(letreiro);
  let quadro = 0;
  const pedir = () => { if (!quadro) quadro = requestAnimationFrame(andar); };
  function andar(agora) {
    quadro = 0;
    if (!visivel || document.hidden) return;
    for (const l of luzes) {
      const fase = (agora / VOLTA + l.atraso) % 1;
      // a ponta vai para a frente ao longo do contorno
      l.p.style.strokeDashoffset = String(-fase * l.total - l.frente);
    }
    pedir();
  }
  document.addEventListener("visibilitychange", pedir);
  pedir();
}

// Peça por peça: a peça ativa é a do marco mais perto do meio da tela.
// A câmera do carro segue os mesmos marcos (data-cena), no carro3d.js.
{
  const pecas = [...document.querySelectorAll("#pecas-lista .peca")];
  const marcos = [...document.querySelectorAll(".pecas__marcos > div")];
  const tracos = [...document.querySelectorAll(".pecas__progresso span")];
  let antes = -1;
  const atualizar = () => {
    const meio = window.innerHeight / 2;
    let ativa = 0, melhor = Infinity;
    marcos.forEach((m, n) => {
      const r = m.getBoundingClientRect();
      const d = Math.abs(r.top + r.height / 2 - meio);
      if (d < melhor) { melhor = d; ativa = n; }
    });
    if (ativa === antes) return;
    antes = ativa;
    pecas.forEach((p, n) => p.classList.toggle("ativa", n === ativa));
    tracos.forEach((t, n) => t.classList.toggle("feito", n <= ativa));
  };
  if (pecas.length && marcos.length) {
    window.addEventListener("scroll", atualizar, { passive: true });
    window.addEventListener("resize", atualizar);
    atualizar();
  }
}

// Monte o seu: cada escolha troca a cor do carro 3D (carro3d.js ouve "configurar")
const monte = document.getElementById("monte-form");
if (monte) {
  const resumo = document.getElementById("monte-resumo");
  const escolha = (grupo) => monte.querySelector(`input[name="${grupo}"]:checked`);
  const weissach = monte.querySelector('input[name="weissach"]');
  const frase = () => weissach?.checked
    ? `${escolha("pintura").dataset.nome}, rodas ${escolha("rodas").dataset.plural}, pinças ${escolha("pincas").dataset.plural} e pacote Weissach.`
    : `${escolha("pintura").dataset.nome}, rodas ${escolha("rodas").dataset.plural} e pinças ${escolha("pincas").dataset.plural}.`;

  // o navegador pode devolver as escolhas da visita anterior ao recarregar
  resumo.textContent = frase();

  monte.addEventListener("submit", (e) => e.preventDefault());
  monte.addEventListener("change", (e) => {
    const campo = e.target;
    if (campo.type !== "radio" && campo.type !== "checkbox") return;
    resumo.textContent = frase();
    const valor = campo.type === "checkbox" ? campo.checked : campo.value;
    window.dispatchEvent(new CustomEvent("configurar", { detail: { parte: campo.name, valor } }));
  });

  // Foto: o carro 3D desenha a imagem e devolve o endereço dela em "foto-pronta"
  const dialogo = document.getElementById("foto");
  const imagem = document.getElementById("foto-img");
  const baixar = document.getElementById("foto-baixar");
  document.getElementById("monte-foto").addEventListener("click", () => {
    window.dispatchEvent(new CustomEvent("tirar-foto", { detail: { legenda: frase().slice(0, -1) } }));
  });
  window.addEventListener("foto-pronta", (e) => {
    if (imagem.src.startsWith("blob:")) URL.revokeObjectURL(imagem.src);
    imagem.src = baixar.href = e.detail.url;
    imagem.alt = `O carro em ${frase().toLowerCase()}`;
    if (dialogo.showModal) dialogo.showModal();
    else dialogo.setAttribute("open", "");
  });
  document.getElementById("foto-fechar").addEventListener("click", () => dialogo.close());
}

// Tela cheia: o site inteiro ocupa a tela. Há um botão no topo e outro no
// "Monte o seu"; o mesmo botão ou o Esc saem.
const botoesTelaCheia = [...document.querySelectorAll("[data-tela-cheia]")];
const paginaInteira = document.documentElement;
const pedirTelaCheia = paginaInteira.requestFullscreen || paginaInteira.webkitRequestFullscreen;
const emTelaCheia = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
if (botoesTelaCheia.length && pedirTelaCheia && (document.fullscreenEnabled || document.webkitFullscreenEnabled)) {
  const marcar = () => {
    const ligada = emTelaCheia();
    for (const b of botoesTelaCheia) {
      b.hidden = false;
      b.setAttribute("aria-pressed", String(ligada));
      b.title = ligada ? "Sair da tela cheia" : "Tela cheia";
    }
  };
  // Alguns navegadores voltam ao topo da página ao entrar ou sair da tela
  // cheia. Guardamos onde a pessoa estava (em proporção, porque as seções
  // mudam de altura com a tela) e voltamos para lá.
  let lugar = null;
  let mudando = null; // logo depois de entrar ou sair, a rolagem é do navegador, não da pessoa
  const segurar = () => { clearTimeout(mudando); mudando = setTimeout(() => { mudando = null; }, 700); };
  const guardar = () => {
    const total = paginaInteira.scrollHeight - innerHeight;
    lugar = total > 0 ? scrollY / total : 0;
  };
  const voltar = () => {
    if (lugar === null) return;
    const ir = () => scrollTo({ top: lugar * (paginaInteira.scrollHeight - innerHeight), behavior: "instant" });
    ir();
    setTimeout(ir, 150); // de novo, caso a tela ainda esteja mudando de tamanho
  };
  for (const b of botoesTelaCheia) {
    b.addEventListener("click", () => {
      guardar();
      segurar();
      if (emTelaCheia()) {
        (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      } else {
        const pedido = pedirTelaCheia.call(paginaInteira);
        if (pedido && pedido.catch) pedido.catch(() => {});
      }
    });
  }
  ["fullscreenchange", "webkitfullscreenchange"].forEach((ev) => document.addEventListener(ev, () => {
    segurar();
    marcar();
    voltar();
  }));
  // o Esc sai da tela cheia sem passar pelo botão: guarda o lugar a cada rolagem
  addEventListener("scroll", () => { if (emTelaCheia() && !mudando) guardar(); }, { passive: true });
  marcar();
}
