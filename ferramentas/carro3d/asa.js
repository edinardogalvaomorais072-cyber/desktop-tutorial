// Asa traseira com DRS (pedido do Edinardo: na seção "Pensado volta a volta"
// a câmera chega perto da asa e a asa se mexe).
//
// O modelo já traz a asa montada como no jogo de onde veio: o elemento de
// cima (a "aba", nó DRS_1) gira em volta do próprio pivô, e um braço
// hidráulico (DRS_2 a DRS_5) liga a aba ao pescoço de cisne. Aqui a aba
// achata (abre o DRS: a borda de trás desce, a da frente sobe), o braço
// acompanha e a ponta dele continua presa na aba.
//
// Ciclo enquanto a câmera está na seção: fechada, abre, segura aberta,
// fecha, segura fechada, e repete. Ao sair, volta fechada e para.
import { Quaternion, Vector3 } from "three";

const ABERTA = -0.5;           // giro da aba aberta (rad, cerca de 29°: a aba fica quase reta)
const CICLO = [                // [tempo em s, quanto aberta]
  [0, 0], [1.2, 0], [2.0, 1], [3.6, 1], [4.4, 0], [5.0, 0],
];
const DURACAO = CICLO[CICLO.length - 1][0];

const suave = (t) => t * t * (3 - 2 * t);
function abertoNoCiclo(t) {
  for (let i = 1; i < CICLO.length; i++) {
    const [t1, v1] = CICLO[i];
    const [t0, v0] = CICLO[i - 1];
    if (t <= t1) return v0 + (v1 - v0) * suave((t - t0) / (t1 - t0 || 1));
  }
  return 0;
}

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
  let fase = 0;          // tempo dentro do ciclo
  let abertura = 0;      // 0 fechada, 1 aberta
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
    // ativa: a câmera está na seção da asa. Devolve true enquanto mexe.
    animar(dt, ativa, calmo) {
      let meta;
      if (ativa && !calmo) {
        fase = (fase + dt) % DURACAO;
        meta = abertoNoCiclo(fase);
        abertura = meta;
      } else {
        fase = 0;
        meta = 0;
        abertura += (meta - abertura) * (calmo ? 1 : 1 - Math.exp(-dt * 4));
        if (abertura < 1e-3) abertura = 0;
      }
      if (Math.abs(abertura - mostrada) > 1e-4) {
        pousar(abertura);
        mostrada = abertura;
      }
      return ativa && !calmo ? true : abertura > 0;
    },
    get aberta() { return abertura; },
    // para os testes: deixa a asa num ponto fixo (0 a 1)
    pousar(a) { abertura = mostrada = a; pousar(a); },
  };
}
