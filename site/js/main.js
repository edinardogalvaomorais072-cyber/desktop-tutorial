// Prévia ao vivo: o nome e o tipo de negócio mudam o "celular" do hero.
const tipos = {
  padaria: {
    nomePadrao: "Padaria da Dona Cida",
    frase: "Pão quentinho às 6h e às 16h.",
    horario: "Seg a sáb, 6h às 20h",
    botao: "Fazer encomenda",
  },
  oficina: {
    nomePadrao: "Auto Center Silva",
    frase: "Revisão, freio e suspensão com orçamento na hora.",
    horario: "Seg a sex, 8h às 18h",
    botao: "Pedir orçamento",
  },
  salao: {
    nomePadrao: "Studio Bela Flor",
    frase: "Corte, escova e unhas com hora marcada.",
    horario: "Ter a sáb, 9h às 19h",
    botao: "Agendar horário",
  },
};

const form = document.getElementById("montador");
const campoNome = document.getElementById("nome-negocio");
const previa = document.getElementById("previa");
const el = {
  nome: document.getElementById("previa-nome"),
  frase: document.getElementById("previa-frase"),
  horario: document.getElementById("previa-horario"),
  botao: document.getElementById("previa-botao"),
};

function atualizar() {
  const tipo = form.elements.tipo.value;
  const dados = tipos[tipo];
  const nome = campoNome.value.trim();

  previa.dataset.tipo = tipo;
  campoNome.placeholder = dados.nomePadrao;
  el.nome.textContent = nome || dados.nomePadrao;
  el.frase.textContent = dados.frase;
  el.horario.textContent = dados.horario;
  el.botao.textContent = dados.botao;
}

form.addEventListener("input", atualizar);
form.addEventListener("submit", (e) => e.preventDefault());

document.getElementById("ano").textContent = new Date().getFullYear();
