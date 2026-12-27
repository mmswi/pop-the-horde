// What lies far below the road: sea, dunes, ice, a wet city or lava. One plane that moves with the
// camera; the picture on it is computed from the place in the world, so it seems to stand still.
import { Color, Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3 } from 'three'
import { NOISE_GLSL } from './noise.glsl.ts'
import type { World } from './worlds.ts'
import { GROUNDS } from './worlds.ts'

export const GROUND_Y = -11
const GROUND_SIZE = 640

const VERTEX = /* glsl */ `
varying vec3 vPlace;
void main() {
  vec4 place = modelMatrix * vec4(position, 1.0);
  vPlace = place.xyz;
  gl_Position = projectionMatrix * viewMatrix * place;
}
`

const FRAGMENT = /* glsl */ `
uniform vec3 deep;
uniform vec3 light;
uniform vec3 shine;
uniform vec3 horizon;
uniform vec3 skyColor;
uniform vec3 sunDirection;
uniform vec2 fogRange;
uniform float time;
varying vec3 vPlace;
${NOISE_GLSL}

float waveHeight(vec2 place) {
  return layeredNoise(place * 0.3 + vec2(time * 0.14, time * 0.24)) + 0.4 * noise(place * 1.1 - vec2(time * 0.5, 0.0));
}

void main() {
  vec2 place = vPlace.xz;
  vec3 toCamera = normalize(cameraPosition - vPlace);
  float away = length(cameraPosition - vPlace);
  // Small waves far away would only flicker
  float near = 1.0 - smoothstep(60.0, 170.0, away);
  vec3 color;

#if STYLE == ${GROUNDS.water}
  float height = waveHeight(place);
  vec3 normal = normalize(vec3(height - waveHeight(place + vec2(0.4, 0.0)), 1.1, height - waveHeight(place + vec2(0.0, 0.4))));
  float fresnel = pow(1.0 - max(dot(normal, toCamera), 0.0), 3.0);
  color = mix(deep, light, smoothstep(0.45, 1.15, height));
  color = mix(color, mix(horizon, skyColor, 0.35), fresnel * 0.75);
  float glitter = pow(max(dot(reflect(-toCamera, normal), sunDirection), 0.0), 90.0);
  color += shine * glitter * 0.9;
  float foam = smoothstep(0.98, 1.04, height + noise(place * 3.1) * 0.12) * near;
  color = mix(color, vec3(1.0), foam * 0.6);
#elif STYLE == ${GROUNDS.dunes}
  float dune = layeredNoise(place * 0.035);
  float slope = layeredNoise(place * 0.035 + vec2(0.05, 0.02)) - dune;
  float ripples = sin((place.y + layeredNoise(place * 0.12) * 14.0) * 1.7) * 0.5 + 0.5;
  color = mix(deep, light, smoothstep(0.25, 0.7, dune) + slope * 5.0);
  color *= 0.93 + 0.12 * ripples * near;
  color += shine * step(0.992, hash(floor(place * 5.0))) * near * 0.7;
#elif STYLE == ${GROUNDS.ice}
  float crack = cellBorder(place * 0.075 + layeredNoise(place * 0.05) * 0.8);
  float depth = layeredNoise(place * 0.06);
  color = mix(deep, light, smoothstep(0.02, 0.09, crack) * (0.5 + depth * 0.55));
  color += light * smoothstep(0.03, 0.0, abs(crack - 0.07)) * 0.45;
  float fresnel = pow(1.0 - max(toCamera.y, 0.0), 3.0);
  color = mix(color, skyColor + vec3(0.05, 0.4, 0.28) * noise(place * 0.03 + time * 0.06), fresnel * 0.55);
#elif STYLE == ${GROUNDS.wetCity}
  // Reflections of the city lights, smeared toward the viewer
  float smear = noise(vec2(place.x * 0.55, place.y * 0.05 + time * 0.25));
  float lights = smoothstep(0.62, 0.95, smear) * (0.7 + 0.3 * noise(place * 1.4 + time));
  vec3 tint = mix(shine, vec3(0.1, 0.75, 1.0), step(0.5, hash(vec2(floor(place.x * 0.16), 3.0))));
  color = mix(deep, light, noise(place * 0.07) * 0.5) + tint * lights * 0.95;
#else
  vec2 flow = place * 0.085 + vec2(layeredNoise(place * 0.05 + time * 0.02), layeredNoise(place * 0.05 - time * 0.024)) * 1.4;
  float seam = cellBorder(flow);
  float heat = smoothstep(0.22, 0.0, seam);
  float pulse = 0.75 + 0.25 * sin(time * 1.3 + layeredNoise(place * 0.04) * 12.0);
  color = deep * (0.6 + layeredNoise(place * 0.4) * 0.9);
  color += light * heat * 2.4 * pulse + shine * smoothstep(0.06, 0.0, seam) * 2.2 * pulse;
#endif

  color = mix(color, horizon, smoothstep(fogRange.x, fogRange.y, away));
  gl_FragColor = vec4(color, 1.0);
}
`

export interface Ground {
  mesh: Mesh
  dress: (world: World) => void
  follow: (cameraPosition: Vector3, seconds: number) => void
}

export const createGround = (): Ground => {
  const uniforms = {
    deep: { value: new Color() }, light: { value: new Color() }, shine: { value: new Color() },
    horizon: { value: new Color() }, skyColor: { value: new Color() }, sunDirection: { value: new Vector3() },
    fogRange: { value: new Vector2() }, time: { value: 0 },
  }
  const material = new ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, defines: { STYLE: 0 } })
  const mesh = new Mesh(new PlaneGeometry(GROUND_SIZE, GROUND_SIZE).rotateX(-Math.PI / 2), material)
  mesh.position.y = GROUND_Y
  mesh.frustumCulled = false

  return {
    mesh,
    dress: ({ ground, sky, sun, fog }) => {
      uniforms.deep.value.set(ground.deep)
      uniforms.light.value.set(ground.light)
      uniforms.shine.value.set(ground.shine)
      uniforms.horizon.value.set(sky.horizon)
      uniforms.skyColor.value.set(sky.middle)
      uniforms.sunDirection.value.set(sun.direction[0] * 0.7, 0.35, -1).normalize()
      uniforms.fogRange.value.set(fog.near, fog.far)
      material.defines.STYLE = ground.style
      material.needsUpdate = true
    },
    follow: (cameraPosition, seconds) => {
      mesh.position.x = cameraPosition.x
      mesh.position.z = cameraPosition.z - GROUND_SIZE * 0.3
      uniforms.time.value = seconds
    },
  }
}
