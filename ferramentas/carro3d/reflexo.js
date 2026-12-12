// Reflexo difuso do carro no chão do estúdio, como num piso de epóxi fosco.
// Uma câmera espelhada desenha o carro visto "de baixo do chão" numa textura
// pequena. O chão lê essa textura: o reflexo é nítido onde o pneu toca o chão
// e fica mais borrado e fraco conforme a peça refletida está mais alta.
import {
  Mesh, PlaneGeometry, ShaderMaterial, WebGLRenderTarget, DepthTexture, HalfFloatType,
  PerspectiveCamera, Matrix4, Vector3, Vector2, MathUtils, LinearMipmapLinearFilter,
} from "three";


export function criarReflexo({ tamanho = 30, larguraMax = 1024, escala = 0.5 } = {}) {
  // com mipmaps: o borrão lê níveis menores da textura, liso e barato
  const alvo = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType, depthTexture: new DepthTexture(1, 1),
    generateMipmaps: true, minFilter: LinearMipmapLinearFilter,
  });
  const virtual = new PerspectiveCamera();
  const matriz = new Matrix4();
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      tCor: { value: alvo.texture },
      tProf: { value: alvo.depthTexture },
      uMatriz: { value: matriz },
      perto: { value: 0.1 },
      longe: { value: 60 },
      texel: { value: new Vector2(1, 1) },
      forca: { value: 0.62 },     // quanto o chão reflete
      alcance: { value: 0.6 },    // a que altura (m) da peça o reflexo some
      borrao: { value: 14 },      // borrão máximo, em pixels da textura
      raio: { value: tamanho / 2 },
    },
    vertexShader: /* glsl */ `
      uniform mat4 uMatriz;
      varying vec4 vProj;
      varying float vProf;
      varying float vRasante;
      varying float vCima;
      varying vec2 vPos;
      void main() {
        vec4 mundo = modelMatrix * vec4(position, 1.0);
        vProj = uMatriz * mundo;
        vec4 mv = viewMatrix * mundo;
        vProf = -mv.z;
        // olhar rasante reflete mais (Fresnel)
        vCima = clamp(normalize(cameraPosition - mundo.xyz).y, 0.0, 1.0);
        vRasante = pow(1.0 - vCima, 3.0);
        vPos = position.xy;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      #include <packing>
      uniform sampler2D tCor;
      uniform sampler2D tProf;
      uniform float perto, longe, forca, alcance, borrao, raio;
      uniform vec2 texel;
      varying vec4 vProj;
      varying float vProf;
      varying float vRasante;
      varying float vCima;
      varying vec2 vPos;
      float altura(vec2 uv) {
        float z = texture2D(tProf, uv).x;
        float d = max(0.0, -perspectiveDepthToViewZ(z, perto, longe) - vProf);
        return clamp(d * vCima / alcance, 0.0, 1.0);
      }
      void main() {
        vec2 uv = vProj.xy / vProj.w;
        // altura da peça refletida acima do chão: distância ao longo do olhar
        // vezes a inclinação do olhar (média de 5 pontos, para a borda não serrilhar)
        float t0 = altura(uv);
        float r = 1.0 + borrao * t0;
        vec2 p = 0.6 * r * texel;
        float t = (t0 * 2.0 + altura(uv + vec2(p.x, p.y)) + altura(uv + vec2(-p.x, p.y))
          + altura(uv + vec2(p.x, -p.y)) + altura(uv + vec2(-p.x, -p.y))) / 6.0;
        r = 1.0 + borrao * t;
        float nivel = log2(r);
        vec2 o = 0.5 * r * texel;
        vec4 c = textureLod(tCor, uv, nivel) * 2.0
          + textureLod(tCor, uv + vec2(o.x, o.y), nivel)
          + textureLod(tCor, uv + vec2(-o.x, o.y), nivel)
          + textureLod(tCor, uv + vec2(o.x, -o.y), nivel)
          + textureLod(tCor, uv + vec2(-o.x, -o.y), nivel);
        c /= 6.0;
        float some = 1.0 - smoothstep(0.0, 1.0, t);
        float borda = 1.0 - smoothstep(raio * 0.5, raio, length(vPos));
        float a = c.a * some * borda * forca * mix(0.4, 1.0, vRasante);
        gl_FragColor = vec4(c.rgb / max(c.a, 1e-4), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const chao = new Mesh(new PlaneGeometry(tamanho, tamanho), material);
  chao.rotation.x = -Math.PI / 2;
  chao.layers.set(1); // a câmera espelhada não vê o próprio chão

  const pos = new Vector3(), alvoOlhar = new Vector3(), cima = new Vector3(), rot = new Matrix4();
  const tamanhoTela = new Vector2();
  // Folga no ângulo: a câmera principal desloca a imagem para os lados (texto)
  // e para cima (celular), e o reflexo precisa cobrir isso.
  const FOLGA = 1.45;

  // Desenha o reflexo. Deve rodar antes de cada quadro da câmera principal.
  function desenhar(renderer, cena, camera) {
    const y = chao.position.y;
    camera.updateMatrixWorld();
    pos.setFromMatrixPosition(camera.matrixWorld);
    if (pos.y <= y) return;
    rot.extractRotation(camera.matrixWorld);
    alvoOlhar.set(0, 0, -1).applyMatrix4(rot).add(pos);
    cima.set(0, 1, 0).applyMatrix4(rot);
    // espelha posição, ponto de mira e "para cima" no plano do chão
    virtual.position.set(pos.x, 2 * y - pos.y, pos.z);
    virtual.up.set(cima.x, -cima.y, cima.z);
    virtual.lookAt(alvoOlhar.x, 2 * y - alvoOlhar.y, alvoOlhar.z);
    virtual.fov = 2 * MathUtils.radToDeg(Math.atan(Math.tan(MathUtils.degToRad(camera.fov / 2)) * FOLGA));
    virtual.aspect = camera.aspect;
    virtual.near = camera.near;
    virtual.far = camera.far;
    virtual.updateProjectionMatrix();
    virtual.updateMatrixWorld();
    matriz.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(virtual.projectionMatrix).multiply(virtual.matrixWorldInverse);
    material.uniforms.perto.value = camera.near;
    material.uniforms.longe.value = camera.far;

    // textura com parte da resolução da tela (já ajuda a borrar)
    renderer.getDrawingBufferSize(tamanhoTela);
    const w = Math.max(64, Math.min(larguraMax, Math.round(tamanhoTela.x * escala * FOLGA)));
    const h = Math.max(64, Math.round(w / camera.aspect));
    if (alvo.width !== w || alvo.height !== h) alvo.setSize(w, h);
    material.uniforms.texel.value.set(1 / w, 1 / h);

    const antes = renderer.getRenderTarget();
    renderer.setRenderTarget(alvo);
    renderer.clear();
    renderer.render(cena, virtual);
    renderer.setRenderTarget(antes);
  }

  return { chao, desenhar, material };
}
