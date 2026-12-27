// Short-lived things: drops of goo that fall and leave a splat, splinters, sparks, fire and rings.
// Places are in battle metres (z forward); the draw calls at the bottom turn them around.
import type { Object3D } from 'three'
import {
  Color, CustomBlending, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, OneFactor,
  OneMinusSrcAlphaFactor, PlaneGeometry, ShaderMaterial, TetrahedronGeometry,
} from 'three'
import { ROAD_HALF_WIDTH } from '../battle/road.ts'
import type { InstancePool } from './instance-pool.ts'
import { createInstancePool } from './instance-pool.ts'
import { NOISE_GLSL } from './noise.glsl.ts'
import { createQuadBatch } from './quad-batch.ts'

const GRAVITY = 17
const MOST_DROPS = 900
const MOST_SPLINTERS = 420
const MOST_GLOWS = 1300
const MOST_SPLATS = 420
const SPLAT_SECONDS = 14

interface Spot {
  x: number
  y: number
  z: number
}

interface Flying extends Spot {
  speedX: number
  speedY: number
  speedZ: number
  size: number
  color: Color
  ageSeconds: number
  lifeSeconds: number
}

export const GLOW_SHAPES = { dot: 0, ring: 1, star: 2, fire: 3 } as const
type GlowShape = (typeof GLOW_SHAPES)[keyof typeof GLOW_SHAPES]

interface Glow extends Flying {
  shape: GlowShape
  // Size at the end of its life, as a multiple of the size at the start
  growth: number
  opacity: number
  drag: number
}

export type GlowOptions = Spot & Pick<Glow, 'size' | 'color' | 'lifeSeconds' | 'shape'>
  & Partial<Pick<Glow, 'growth' | 'opacity' | 'speedX' | 'speedY' | 'speedZ' | 'drag'>>

interface BurstOptions extends Spot {
  color: Color
  count: number
  // Metres per second away from the middle
  speed: number
  size: number
}

// ---------- Shaders ----------

const GLOW_VERTEX = /* glsl */ `
attribute vec4 place;
attribute vec4 paint;
attribute vec4 look;
varying vec2 vUv;
varying vec4 vPaint;
varying vec4 vLook;
void main() {
  vUv = uv * 2.0 - 1.0;
  vPaint = paint;
  vLook = look;
  vec4 inView = viewMatrix * vec4(place.xyz, 1.0);
  float cosTurn = cos(look.y);
  float sinTurn = sin(look.y);
  inView.xy += mat2(cosTurn, sinTurn, -sinTurn, cosTurn) * position.xy * place.w;
  gl_Position = projectionMatrix * inView;
}
`
const GLOW_FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec4 vPaint;
varying vec4 vLook;
${NOISE_GLSL}
void main() {
  float shape = vLook.x;
  float progress = vLook.z;
  float away = length(vUv);
  if (away > 1.0) discard;
  float strength;
  vec3 color = vPaint.rgb;
  float cover = 0.0;
  if (shape < 0.5) {
    strength = pow(1.0 - away, 2.2);
  } else if (shape < 1.5) {
    strength = smoothstep(0.62, 0.86, away) * smoothstep(1.0, 0.9, away);
  } else if (shape < 2.5) {
    vec2 arm = abs(vUv);
    strength = max(0.0, 1.0 - away) * (0.05 / (arm.x + 0.04) + 0.05 / (arm.y + 0.04)) * 0.9;
  } else {
    // Starts as white-hot fire, cools down, ends as smoke
    float swirl = layeredNoise(vUv * 2.4 + vLook.y * 7.0 + progress * 1.6);
    float body = smoothstep(1.0, 0.35, away + (swirl - 0.45) * 0.9);
    float heat = clamp(1.25 - progress * 1.9 - away * 0.45 + (swirl - 0.4) * 0.6, 0.0, 1.0);
    color = mix(vec3(0.16, 0.12, 0.18), vPaint.rgb * 2.6, smoothstep(0.0, 0.55, heat));
    color = mix(color, vec3(5.0, 3.6, 1.9), smoothstep(0.6, 1.0, heat));
    strength = body * (1.0 - smoothstep(0.55, 1.0, progress)) * smoothstep(1.0, 0.72, away);
    cover = 0.85;
  }
  float alpha = strength * vPaint.a;
  gl_FragColor = vec4(color * alpha, alpha * cover);
}
`
const SPLAT_VERTEX = /* glsl */ `
attribute vec4 stain;
varying vec2 vUv;
varying vec4 vStain;
void main() {
  vUv = uv * 2.0 - 1.0;
  vStain = stain;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`
const SPLAT_FRAGMENT = /* glsl */ `
uniform float time;
varying vec2 vUv;
varying vec4 vStain;
void main() {
  float age = time - vStain.a;
  float seed = fract(vStain.a * 7.31) * 40.0;
  float angle = atan(vUv.y, vUv.x);
  // Round lobes of different widths, so it reads as something thick that fell
  float lobes = 0.08 * sin(angle * 2.0 + seed) + 0.06 * sin(angle * 3.0 - seed * 1.7) + 0.035 * sin(angle * 7.0 + seed * 2.3);
  vec2 drip = vUv - 0.78 * vec2(cos(seed * 3.1), sin(seed * 3.1));
  float inside = max(0.6 + lobes - length(vUv), 0.13 - length(drip));
  float alpha = smoothstep(0.0, 0.035, inside) * (1.0 - smoothstep(${(SPLAT_SECONDS * 0.5).toFixed(1)}, ${SPLAT_SECONDS.toFixed(1)}, age));
  if (alpha < 0.01) discard;
  // A wet edge toward the light makes it look thick
  float shine = smoothstep(0.07, 0.0, abs(inside - 0.13)) * smoothstep(0.15, 0.7, vUv.y - vUv.x * 0.5);
  gl_FragColor = vec4(vStain.rgb * (0.62 + inside * 0.5) + shine * 0.35, alpha * 0.86);
}
`

// ---------- The entry point ----------

export interface Particles {
  burstGoo: (options: BurstOptions) => void
  burstSplinters: (options: BurstOptions) => void
  addSplat: (x: number, z: number, size: number, color: Color) => void
  addGlow: (options: GlowOptions) => void
  move: (frameSeconds: number) => void
  draw: () => void
  // For weather and trails, which are computed anew each frame. Call it before draw.
  drawGlowOnce: (options: GlowOptions) => void
  clearAll: () => void
}

export const createParticles = (scene: Object3D): Particles => {
  let drops: Flying[] = []
  let splinters: Flying[] = []
  let glows: Glow[] = []
  let now = 0

  const glossy = new MeshStandardMaterial({ roughness: 0.16 })
  const dropPool = createInstancePool({ geometry: new IcosahedronGeometry(0.5, 1), material: glossy, capacity: MOST_DROPS })
  const splinterPool = createInstancePool({
    geometry: new TetrahedronGeometry(0.6), material: new MeshStandardMaterial({ roughness: 0.25, emissive: '#ffffff', emissiveIntensity: 0.12 }), capacity: MOST_SPLINTERS,
  })
  const glowBatch = createQuadBatch({
    material: new ShaderMaterial({
      vertexShader: GLOW_VERTEX, fragmentShader: GLOW_FRAGMENT, transparent: true, depthWrite: false,
      // Light adds up, smoke covers: both in one draw call, chosen by the alpha the shader returns
      blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    }),
    capacity: MOST_GLOWS, attributeNames: ['place', 'paint', 'look'], renderOrder: 12,
  })

  const splatTime = { value: 0 }
  const splatShape = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  const stains = new InstancedBufferAttribute(new Float32Array(MOST_SPLATS * 4), 4)
  splatShape.setAttribute('stain', stains)
  const splatMesh = new InstancedMesh(
    splatShape,
    new ShaderMaterial({ uniforms: { time: splatTime }, vertexShader: SPLAT_VERTEX, fragmentShader: SPLAT_FRAGMENT, transparent: true, depthWrite: false }),
    MOST_SPLATS,
  )
  splatMesh.frustumCulled = false
  splatMesh.renderOrder = 2
  splatMesh.count = 0
  let nextSplat = 0
  const splatMatrix = new Matrix4()
  scene.add(dropPool.mesh, splinterPool.mesh, glowBatch.mesh, splatMesh)

  const addSplat = (x: number, z: number, size: number, color: Color): void => {
    if (Math.abs(x) > ROAD_HALF_WIDTH) return
    // Stacked by age, or two splats on one spot would flicker
    splatMatrix.makeScale(size, 1, size).setPosition(x, 0.015 + (nextSplat % 60) * 0.0004, -z)
    splatMesh.setMatrixAt(nextSplat, splatMatrix)
    stains.setXYZW(nextSplat, color.r, color.g, color.b, now)
    splatMesh.instanceMatrix.needsUpdate = true
    stains.needsUpdate = true
    nextSplat = (nextSplat + 1) % MOST_SPLATS
    splatMesh.count = Math.min(MOST_SPLATS, splatMesh.count + 1)
  }

  const createBurst = ({ x, y, z, color, count, speed, size }: BurstOptions, lifeSeconds: number): Flying[] =>
    Array.from({ length: count }, () => {
      const angle = Math.random() * Math.PI * 2
      const outward = speed * (0.3 + Math.random() * 0.7)
      return {
        x, y, z, color, ageSeconds: 0, lifeSeconds: lifeSeconds * (0.7 + Math.random() * 0.6),
        speedX: Math.cos(angle) * outward, speedZ: Math.sin(angle) * outward, speedY: speed * (0.55 + Math.random() * 0.75),
        size: size * (0.5 + Math.random() * 0.8),
      }
    })

  const fly = (thing: Flying, seconds: number): void => {
    thing.ageSeconds += seconds
    thing.x += thing.speedX * seconds
    thing.y += thing.speedY * seconds
    thing.z += thing.speedZ * seconds
  }
  const isAlive = ({ ageSeconds, lifeSeconds }: Flying): boolean => ageSeconds < lifeSeconds
  const isOverRoad = ({ x }: Flying): boolean => Math.abs(x) < ROAD_HALF_WIDTH + 0.4

  const drawGlow = ({ x, y, z, size, color, shape, growth = 1, opacity = 1 }: GlowOptions, progress: number, turn: number): void => {
    const quad = glowBatch.add()
    if (quad === null) return
    const fade = shape === GLOW_SHAPES.fire ? 1 : 1 - progress ** 2
    glowBatch.write(0, quad, x, y, -z, size * (1 + (growth - 1) * Math.sqrt(progress)))
    glowBatch.write(1, quad, color.r, color.g, color.b, opacity * fade)
    glowBatch.write(2, quad, shape, turn, progress, 0)
  }

  const paintCopy = ({ mesh }: InstancePool, copy: number | null, color: Color): void => {
    if (copy !== null) mesh.setColorAt(copy, color)
  }

  return {
    addSplat,
    burstGoo: (options) => {
      drops.push(...createBurst(options, 1.4))
      if (drops.length > MOST_DROPS) drops = drops.slice(-MOST_DROPS)
    },
    burstSplinters: (options) => {
      splinters.push(...createBurst(options, 1.5))
      if (splinters.length > MOST_SPLINTERS) splinters = splinters.slice(-MOST_SPLINTERS)
    },
    addGlow: ({ growth = 1, opacity = 1, speedX = 0, speedY = 0, speedZ = 0, drag = 0, ...glow }) => {
      if (glows.length < MOST_GLOWS) glows.push({ ...glow, growth, opacity, speedX, speedY, speedZ, drag, ageSeconds: 0 })
    },

    move: (frameSeconds) => {
      now += frameSeconds
      drops = drops.filter((drop) => {
        drop.speedY -= GRAVITY * frameSeconds
        fly(drop, frameSeconds)
        const hasLanded = drop.y < 0.05 && drop.speedY < 0 && isOverRoad(drop)
        if (hasLanded && drop.size > 0.13) addSplat(drop.x, drop.z, drop.size * 3.4, drop.color)
        return !hasLanded && isAlive(drop)
      })
      splinters = splinters.filter((splinter) => {
        splinter.speedY -= GRAVITY * frameSeconds
        fly(splinter, frameSeconds)
        if (splinter.y < 0.08 && splinter.speedY < 0 && isOverRoad(splinter)) {
          splinter.y = 0.08
          splinter.speedY *= -0.42
          splinter.speedX *= 0.7
          splinter.speedZ *= 0.7
        }
        return isAlive(splinter)
      })
      glows = glows.filter((glow) => {
        const slowdown = Math.exp(-glow.drag * frameSeconds)
        glow.speedX *= slowdown
        glow.speedY *= slowdown
        glow.speedZ *= slowdown
        fly(glow, frameSeconds)
        return isAlive(glow)
      })
    },

    drawGlowOnce: (options) => drawGlow(options, 0, 0),

    draw: () => {
      splatTime.value = now
      dropPool.clear()
      splinterPool.clear()
      for (const { x, y, z, size, color, speedY } of drops) {
        const stretch = 1 + Math.min(0.8, Math.abs(speedY) * 0.06)
        paintCopy(dropPool, dropPool.place({ x, y, z: -z, scaleX: size / Math.sqrt(stretch), scaleY: size * stretch, scaleZ: size / Math.sqrt(stretch) }), color)
      }
      for (const { x, y, z, size, color, ageSeconds, lifeSeconds, speedX } of splinters) {
        const shrink = Math.min(1, (lifeSeconds - ageSeconds) * 4)
        const spin = ageSeconds * (6 + speedX)
        paintCopy(splinterPool, splinterPool.place({ x, y, z: -z, scaleX: size * shrink, yaw: spin, pitch: spin * 1.3 }), color)
      }
      glows.forEach((glow, index) => drawGlow(glow, glow.ageSeconds / glow.lifeSeconds, glow.shape === GLOW_SHAPES.fire ? index * 1.9 : 0))
      for (const pool of [dropPool, splinterPool]) {
        pool.upload()
        if (pool.mesh.instanceColor) pool.mesh.instanceColor.needsUpdate = true
      }
      glowBatch.upload()
      glowBatch.clear()
    },

    clearAll: () => {
      drops = []
      splinters = []
      glows = []
      splatMesh.count = 0
      nextSplat = 0
    },
  }
}
