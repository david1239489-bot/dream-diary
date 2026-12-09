import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

/** Cielo HDRI de Poly Haven (CC0). Ver public/assets/reino-salvaje/LICENCIAS.md */
const HDRI_URL = '../assets/reino-salvaje/hdri/spruit_sunrise_1k.hdr';

// "Look" de película: brillo en luces (bloom), corrección de color y viñeta suave.

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, vignette: { value: 0.45 }, warmth: { value: 0.03 }, sat: { value: 1.1 }, contrast: { value: 1.12 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float vignette; uniform float warmth; uniform float sat; uniform float contrast; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      c.rgb = mix(vec3(l), c.rgb, sat);
      c.rgb = (c.rgb - 0.5) * contrast + 0.5;
      c.rgb = max(c.rgb, 0.0);
      c.rgb += vec3(warmth, warmth * 0.4, -warmth * 0.6) * (1.0 - l);
      vec2 d = vUv - 0.5;
      c.rgb *= 1.0 - dot(d, d) * vignette * 2.0;
      gl_FragColor = c;
    }`,
};

export class PostFX {
  readonly composer: EffectComposer;
  readonly bloom: UnrealBloomPass;
  readonly grade: ShaderPass;
  enabled = true;
  hdriLoaded = false;

  constructor(private renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, mobile: boolean) {
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: mobile ? 0 : 4 });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.55, 0.82);
    this.composer.addPass(this.bloom);
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
    // Reflejos suaves del ambiente en metales y superficies
    // Mientras carga el HDRI se usa un ambiente neutro generado por código
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.35;
    new HDRLoader().load(HDRI_URL, (hdr) => {
      hdr.mapping = THREE.EquirectangularReflectionMapping;
      const env = pmrem.fromEquirectangular(hdr).texture;
      hdr.dispose();
      pmrem.dispose();
      scene.environment = env;
      this.hdriLoaded = true;
    }, undefined, () => { pmrem.dispose(); console.warn('No se pudo cargar el HDRI; se usa la luz por defecto'); });
  }

  setSize(w: number, h: number) {
    this.composer.setSize(w, h);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
  }

  /** De noche el bloom resalta más (fuego, faroles, hongos, luciérnagas). */
  setNight(n: number, scene: THREE.Scene) {
    this.bloom.strength = 0.22 + n * 0.5;
    // de día solo brilla lo que emite luz (fuego, magia); de noche, faroles y luciérnagas
    this.bloom.threshold = 2.6 - n * 1.8;
    this.grade.uniforms.warmth.value = 0.04 - n * 0.06;
    scene.environmentIntensity = this.hdriLoaded ? 0.4 - n * 0.34 : 0.35 - n * 0.25;
  }

  render() { this.composer.render(); }
}
