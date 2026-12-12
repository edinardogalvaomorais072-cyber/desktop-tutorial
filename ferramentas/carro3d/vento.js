// Linhas de vento da seção "Aerodinâmica ativa".
// As linhas (vento-linhas.js, geradas por vento_linhas.py) contornam o capô,
// o teto, a asa e as laterais, e giram num redemoinho atrás das pontas da asa.
// Cada linha vira um tubo fino e azul. Pulsos claros correm da frente para trás
// e, ao entrar na seção, as linhas se desenham do nariz até a traseira.
import {
  BufferAttribute, CatmullRomCurve3, Color, Group, Mesh, ShaderMaterial, TubeGeometry,
  Vector3, AdditiveBlending,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { LINHAS } from "./vento-linhas.js";

const RAIO_BASE = 0.004; // raio com que os tubos são montados; o shader engrossa conforme a distância

export function criarVento() {
  const partes = [];
  LINHAS.forEach((plana, n) => {
    const pontos = [];
    for (let i = 0; i < plana.length; i += 3) pontos.push(new Vector3(plana[i], plana[i + 1], plana[i + 2]));
    const curva = new CatmullRomCurve3(pontos, false, "centripetal");
    const g = new TubeGeometry(curva, Math.round(pontos.length * 3), RAIO_BASE, 5, false);
    // fase própria de cada linha, para os pulsos não andarem em fila
    const fase = new Float32Array(g.attributes.position.count).fill(((n * 0.618034) % 1));
    g.setAttribute("aFase", new BufferAttribute(fase, 1));
    partes.push(g);
  });
  const geometria = mergeGeometries(partes);
  partes.forEach((g) => g.dispose());

  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: {
      uTempo: { value: 0 },
      uPeso: { value: 0 },
      uExtra: { value: 0 },
      uCor: { value: new Color(0.1, 0.42, 1.0) },
    },
    vertexShader: /* glsl */ `
      attribute float aFase;
      uniform float uExtra;
      varying float vU;
      varying float vFase;
      varying float vZ;
      varying float vBorda;
      void main() {
        vU = uv.x;
        vFase = aFase;
        vZ = position.z;
        vec4 mv = modelViewMatrix * vec4(position + normal * uExtra, 1.0);
        vec3 n = normalize(normalMatrix * normal);
        vBorda = abs(dot(n, normalize(-mv.xyz)));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTempo;
      uniform float uPeso;
      uniform vec3 uCor;
      varying float vU;
      varying float vFase;
      varying float vZ;
      varying float vBorda;
      void main() {
        // as linhas se desenham do nariz (z = +3,4) até depois da asa (z = -4,8)
        float frente = mix(3.9, -5.6, uPeso);
        float revela = smoothstep(frente, frente + 0.9, vZ);
        // pulsos: cabeça clara e cauda que some para trás
        float s = fract(vU * 3.0 - uTempo * 0.32 + vFase);
        float pulso = pow(s, 7.0) * smoothstep(1.0, 0.975, s);
        // pontas suaves: entra devagar na frente e some atrás do carro
        float pontas = smoothstep(0.0, 0.08, vU) * smoothstep(1.0, 0.78, vU);
        float a = (0.22 + pulso * 1.0) * pontas * revela * smoothstep(0.0, 0.25, uPeso);
        a *= pow(vBorda, 1.4);
        vec3 cor = mix(uCor, vec3(0.55, 0.82, 1.0), pulso * 0.6);
        gl_FragColor = vec4(cor, a);
      }`,
  });

  const malha = new Mesh(geometria, material);
  malha.frustumCulled = false;
  malha.renderOrder = 2;
  malha.layers.set(1); // fica fora do reflexo do chão
  const grupo = new Group();
  grupo.add(malha);
  grupo.visible = false;

  // Avança os pulsos e ajusta a força. Devolve true enquanto precisa de quadros.
  // 'porPixel' é quanto um pixel da tela mede no carro, para a linha ter ~1,8 px.
  function animar(dt, peso, porPixel, calmo) {
    const u = material.uniforms;
    u.uPeso.value = peso;
    grupo.visible = peso > 0.002;
    if (!grupo.visible) return false;
    if (!calmo) u.uTempo.value += dt;
    u.uExtra.value = Math.max(0, porPixel * 0.9 - RAIO_BASE);
    return !calmo;
  }

  return { grupo, animar };
}
