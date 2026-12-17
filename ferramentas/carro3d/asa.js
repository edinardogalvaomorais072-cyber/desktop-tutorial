// Asa traseira com DRS (pedido do Edinardo: na seção "Pensado volta a volta"
// a câmera chega perto da asa e a asa se mexe; em 17/12 ele pediu que um
// botão "Abrir asa" seja o responsável por mexer a asa).
//
// O modelo já traz a asa montada como no jogo de onde veio: o elemento de
// cima (a "aba", nó DRS_1) gira em volta do próprio pivô, e um braço
// hidráulico (DRS_2 a DRS_5) liga a aba ao pescoço de cisne. Aqui a aba
// achata (abre o DRS: a borda de trás desce, a da frente sobe), o braço
// acompanha e a ponta dele continua presa na aba.
//
// A asa não se mexe sozinha: quem pede abrir ou fechar é o botão da seção.
// Daqui só sai o movimento, suave, levando DURACAO segundos.
import { Quaternion, Vector3 } from "three";

const ABERTA = -0.5;           // giro da aba aberta (rad, cerca de 29°: a aba fica quase reta)
const DURACAO = 0.9;           // segundos para abrir ou fechar

const suave = (t) => t * t * (3 - 2 * t);

// eixo lateral do carro (x do carro) escrito no espaço do pai de cada nó
function eixoNoPai(no, raiz) {
  const qPai = new Quaternion();
  const qRaiz = new Quaternion();
  no.parent.getWorldQuaternion(qPai);
  raiz.getWorldQuaternion(qRaiz);
  const deRaizParaPai = qPai.invert().multiply(qRaiz);
  return new Vector3(1, 0, 0).applyQuaternion(deRaizParaPai).normalize();
}

export function prepararAsa(raiz) {
  const aba = raiz.getObjectByName("DRS_1");
  const braco = raiz.getObjectByName("DRS_3");
  const ponta = raiz.getObjectByName("DRS_4");
  if (!aba) return null;
  raiz.updateMatrixWorld(true);

  const nos = [aba, braco, ponta].filter(Boolean).map((no) => ({
    no,
    q0: no.quaternion.clone(),
    p0: no.position.clone(),
    eixo: eixoNoPai(no, raiz),
  }));
  const [nAba, nBraco, nPonta] = [aba, braco, ponta].map((no) => nos.find((n) => n.no === no));

  // pontos no espaço do carro: pivô da aba, pivô do braço e onde a ponta encosta na aba
  const noCarro = (no) => raiz.worldToLocal(no.getWorldPosition(new Vector3()));
  const pAba = noCarro(aba);
  const pBraco = braco ? noCarro(braco) : null;
  const pPonta = ponta ? noCarro(ponta) : null;
  const ang = (v) => Math.atan2(v.y, v.z); // ângulo no plano lateral (y, z)

  const q = new Quaternion();
  const tmp = new Vector3();
  let progresso = 0;     // anda reto no tempo, de 0 (fechada) a 1 (aberta)
  let abertura = 0;      // progresso suavizado: 0 fechada, 1 aberta
  let mostrada = -1;

  function pousar(a) {
    const giro = ABERTA * a;
    q.setFromAxisAngle(nAba.eixo, giro);
    aba.quaternion.copy(q).multiply(nAba.q0);
    if (!nBraco || !nPonta) return;
    // onde a ponta do braço foi parar, presa na aba
    const alvo = tmp.copy(pPonta).sub(pAba).applyAxisAngle(new Vector3(1, 0, 0), giro).add(pAba);
    // o braço gira para apontar para lá...
    const giroBraco = ang(alvo.clone().sub(pBraco)) - ang(pPonta.clone().sub(pBraco));
    q.setFromAxisAngle(nBraco.eixo, -giroBraco);
    braco.quaternion.copy(q).multiply(nBraco.q0);
    braco.updateMatrixWorld(true);
    // ...e a ponta estica (cilindro hidráulico) e fica alinhada com a aba
    ponta.position.copy(braco.worldToLocal(raiz.localToWorld(alvo.clone())));
    q.setFromAxisAngle(nPonta.eixo, giro + giroBraco);
    ponta.quaternion.copy(q).multiply(nPonta.q0);
  }

  return {
    // meta: 1 para abrir, 0 para fechar (vem do botão). Com "reduzir
    // movimento", vai direto. Devolve true enquanto mexe.
    animar(dt, meta, calmo) {
      if (calmo) progresso = meta;
      else if (progresso < meta) progresso = Math.min(meta, progresso + dt / DURACAO);
      else if (progresso > meta) progresso = Math.max(meta, progresso - dt / DURACAO);
      abertura = suave(progresso);
      if (Math.abs(abertura - mostrada) > 1e-4) {
        pousar(abertura);
        mostrada = abertura;
      }
      return progresso !== meta;
    },
    get aberta() { return abertura; },
    // para os testes: deixa a asa num ponto fixo (0 a 1)
    pousar(a) { progresso = abertura = mostrada = a; pousar(a); },
  };
}
