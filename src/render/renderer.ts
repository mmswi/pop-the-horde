// Draws one frame of a battle: the scene, then glow around bright things, then colors for the screen.
import {
  NeutralToneMapping, Color, DirectionalLight, Fog, HalfFloatType, HemisphereLight, PCFShadowMap, Scene, Vector2, WebGLRenderer, WebGLRenderTarget,
} from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import type { Battle } from '../battle/battle-state.ts'
import { BATTLE_PHASES } from '../battle/battle-state.ts'
import { createChaseCamera } from './chase-camera.ts'
import { createCrowd } from './crowd.ts'
import { createEffects } from './effects.ts'
import { createGround } from './ground.ts'
import { createParticles } from './particles.ts'
import { createResolutionControl } from './resolution-control.ts'
import { createRoadObjects } from './road-objects.ts'
import { createScenery } from './scenery.ts'
import { createSky } from './sky.ts'
import { createTextRenderer } from './text-renderer.ts'
import { WORLDS } from './worlds.ts'

const SHARPEST_PIXEL_RATIO = 2
const SHADOW_HALF_SIZE = 27
const SHADOW_LEAD_METRES = 15

export interface Frame {
  battle: Battle
  frameSeconds: number
  // Slower than frameSeconds in slow motion
  battleSeconds: number
  // The camera swings around while nobody plays
  isShowcase: boolean
}

export interface GameRenderer {
  startBattle: (battle: Battle) => void
  // Reads the events of the steps since the last frame
  playEvents: (battle: Battle) => void
  draw: (frame: Frame) => void
  findMetresAcrossScreen: () => number
}

interface RendererOptions {
  canvas: HTMLCanvasElement
  sponsorLogo: HTMLImageElement
  displayFont: string
}

export const createGameRenderer = ({ canvas, sponsorLogo, displayFont }: RendererOptions): GameRenderer => {
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  renderer.toneMapping = NeutralToneMapping
  renderer.toneMappingExposure = 0.92

  const scene = new Scene()
  const chaseCamera = createChaseCamera()
  const { camera } = chaseCamera
  const sky = createSky(renderer)
  const ground = createGround()
  const scenery = createScenery(sponsorLogo)
  const sun = new DirectionalLight()
  const fill = new HemisphereLight()
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 0.03
  Object.assign(sun.shadow.camera, {
    left: -SHADOW_HALF_SIZE, right: SHADOW_HALF_SIZE, top: SHADOW_HALF_SIZE, bottom: -SHADOW_HALF_SIZE, near: 1, far: 110,
  })
  scene.add(sky.mesh, ground.mesh, scenery.group, sun, sun.target, fill)

  const text = createTextRenderer(displayFont)
  scene.add(text.mesh)
  const crowd = createCrowd(scene)
  const roadObjects = createRoadObjects(scene)
  const particles = createParticles(scene)
  const effects = createEffects(particles, chaseCamera)

  const composer = new EffectComposer(renderer, new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 }))
  const bloom = new UnrealBloomPass(new Vector2(1, 1), 0.32, 0.5, 1)
  composer.addPass(new RenderPass(scene, camera))
  composer.addPass(bloom)
  composer.addPass(new OutputPass())

  const resolutionControl = createResolutionControl()
  let drawnWidth = 0
  let drawnHeight = 0
  let drawnPixelRatio = 0

  const fitToWindow = (resolutionShare: number): void => {
    const { clientWidth, clientHeight } = canvas
    const pixelRatio = Math.min(devicePixelRatio, SHARPEST_PIXEL_RATIO) * resolutionShare
    const isSameSize = clientWidth === drawnWidth && clientHeight === drawnHeight && pixelRatio === drawnPixelRatio
    if (isSameSize) return
    drawnWidth = clientWidth
    drawnHeight = clientHeight
    drawnPixelRatio = pixelRatio
    renderer.setPixelRatio(pixelRatio)
    renderer.setSize(clientWidth, clientHeight, false)
    composer.setPixelRatio(pixelRatio)
    composer.setSize(clientWidth, clientHeight)
    chaseCamera.resize(clientWidth / clientHeight)
  }

  let worldIndex = -1
  let sunDirection: readonly [number, number, number] = [0, 1, 0]
  let seconds = 0

  const dressAs = (nextWorldIndex: number): void => {
    if (worldIndex === nextWorldIndex) return
    worldIndex = nextWorldIndex
    const world = WORLDS[worldIndex]
    scene.environment = sky.dress(world)
    scene.environmentIntensity = world.reflections
    scene.fog = new Fog(new Color(world.sky.horizon), world.fog.near, world.fog.far)
    ground.dress(world)
    scenery.dress(world)
    crowd.dress(world)
    effects.dress(world)
    sun.color.set(world.sun.color)
    sun.intensity = world.sun.strength
    sunDirection = world.sun.direction
    fill.color.set(world.fill.sky)
    fill.groundColor.set(world.fill.ground)
    fill.intensity = world.fill.strength
  }

  return {
    startBattle: (battle) => {
      dressAs(battle.plan.worldIndex)
      effects.clearAll()
      fitToWindow(1)
      chaseCamera.jumpTo(battle)
    },

    playEvents: effects.play,
    findMetresAcrossScreen: chaseCamera.findMetresAcrossScreen,

    draw: ({ battle, frameSeconds, battleSeconds, isShowcase }) => {
      seconds += battleSeconds
      fitToWindow(resolutionControl.measure(frameSeconds))
      const { squad } = battle

      chaseCamera.follow(battle, frameSeconds, isShowcase)
      sky.follow(camera.position, seconds)
      ground.follow(camera.position, seconds)
      scenery.follow(squad.z)
      // Moves in whole metres, or the edges of the shadows would crawl
      const shadowZ = -(Math.round(squad.z) + SHADOW_LEAD_METRES)
      sun.target.position.set(0, 0, shadowZ)
      sun.position.set(sunDirection[0] * 55, sunDirection[1] * 55, shadowZ + sunDirection[2] * 55)

      text.clear()
      crowd.draw(battle, seconds)
      roadObjects.draw(battle, text, seconds)
      if (battle.phase !== BATTLE_PHASES.won && squad.count > 0) {
        text.write({ text: String(squad.count), x: squad.x, y: 2.1, z: -squad.z + 0.6, size: 1.5 })
      }
      effects.run(battle, battleSeconds, seconds)
      effects.writeFloaters(text)
      particles.draw()
      text.upload()
      composer.render(frameSeconds)
    },
  }
}
