import type { Texture, WebGLRenderer } from 'three'
import { BackSide, Color, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, Vector3 } from 'three'
import { NOISE_GLSL } from './noise.glsl.ts'
import type { World } from './worlds.ts'

const SKY_RADIUS = 420

const VERTEX = /* glsl */ `
varying vec3 vDirection;
void main() {
  vDirection = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const FRAGMENT = /* glsl */ `
uniform vec3 top;
uniform vec3 middle;
uniform vec3 horizon;
uniform vec3 sunColor;
uniform vec3 sunDirection;
uniform float stars;
uniform float aurora;
uniform float clouds;
uniform float time;
varying vec3 vDirection;
${NOISE_GLSL}
void main() {
  vec3 direction = normalize(vDirection);
  float height = max(direction.y, 0.0);
  vec3 color = mix(horizon, middle, smoothstep(0.0, 0.2, height));
  color = mix(color, top, smoothstep(0.12, 0.62, height));

  float towardSun = max(dot(direction, sunDirection), 0.0);
  color += sunColor * (pow(towardSun, 900.0) * 6.0 + pow(towardSun, 60.0) * 0.45 + pow(towardSun, 8.0) * 0.18);

  vec2 dome = direction.xz / (height + 0.18);
  if (stars > 0.0) {
    vec2 grid = dome * 46.0;
    float sparkle = hash(floor(grid));
    float point = smoothstep(0.12, 0.0, length(fract(grid) - 0.5));
    float twinkle = 0.6 + 0.4 * sin(time * 2.0 + sparkle * 90.0);
    color += step(0.965, sparkle) * point * twinkle * stars * smoothstep(0.08, 0.35, height) * 1.6;
  }
  if (aurora > 0.0) {
    float curtain = layeredNoise(vec2(dome.x * 1.5 + time * 0.03, dome.y * 0.4 - time * 0.02));
    float band = smoothstep(0.42, 0.56, curtain) * smoothstep(0.74, 0.56, curtain);
    float rays = 0.65 + 0.35 * noise(vec2(dome.x * 22.0, time * 0.4));
    vec3 light = mix(vec3(0.1, 1.0, 0.62), vec3(0.62, 0.25, 1.0), smoothstep(0.15, 0.6, height));
    color += light * band * rays * smoothstep(0.04, 0.2, height) * aurora * 0.95;
  }
  float cover = layeredNoise(dome * 1.25 + vec2(time * 0.012, 0.0));
  float cloud = smoothstep(0.46, 0.78, cover) * clouds * smoothstep(0.015, 0.16, height);
  vec3 cloudColor = mix(horizon, sunColor, 0.45 + 0.5 * pow(towardSun, 3.0));
  color = mix(color, cloudColor, cloud * 0.8);
  gl_FragColor = vec4(color, 1.0);
}
`

export interface Sky {
  mesh: Mesh
  // Returns what glossy things in this world reflect
  dress: (world: World) => Texture
  follow: (cameraPosition: Vector3, seconds: number) => void
}

export const createSky = (renderer: WebGLRenderer): Sky => {
  const uniforms = {
    top: { value: new Color() }, middle: { value: new Color() }, horizon: { value: new Color() },
    sunColor: { value: new Color() }, sunDirection: { value: new Vector3() },
    stars: { value: 0 }, aurora: { value: 0 }, clouds: { value: 0 }, time: { value: 0 },
  }
  const material = new ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: BackSide, depthWrite: false })
  const mesh = new Mesh(new SphereGeometry(SKY_RADIUS, 32, 20), material)
  mesh.frustumCulled = false
  mesh.renderOrder = -1
  const reflectionMaker = new PMREMGenerator(renderer)
  let reflections: ReturnType<typeof reflectionMaker.fromScene> | null = null

  return {
    mesh,
    dress: ({ sky, sun }) => {
      uniforms.top.value.set(sky.top)
      uniforms.middle.value.set(sky.middle)
      uniforms.horizon.value.set(sky.horizon)
      uniforms.sunColor.value.set(sky.sun)
      // The light comes from behind the player, but the sun hangs low ahead, where it can be seen
      uniforms.sunDirection.value.set(sun.direction[0] * 0.7, 0.2, -1).normalize()
      uniforms.stars.value = sky.stars
      uniforms.aurora.value = sky.aurora
      uniforms.clouds.value = sky.clouds

      const skyOnly = new Scene()
      skyOnly.add(new Mesh(mesh.geometry, material))
      reflections?.dispose()
      reflections = reflectionMaker.fromScene(skyOnly, 0.02, 1, SKY_RADIUS * 2)
      return reflections.texture
    },
    follow: (cameraPosition, seconds) => {
      mesh.position.copy(cameraPosition)
      uniforms.time.value = seconds
    },
  }
}
