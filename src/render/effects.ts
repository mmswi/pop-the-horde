// Turns what happened in the battle into goo, fire, numbers and shaking.
import { Color } from 'three'
import type { Battle, BattleEvent } from '../battle/battle-state.ts'
import { BATTLE_EVENTS, BATTLE_PHASES, isOverdriveOn } from '../battle/battle-state.ts'
import type { EnemyKindId } from '../battle/enemy-kinds.ts'
import { ENEMY_KINDS } from '../battle/enemy-kinds.ts'
import { GATE_KINDS } from '../battle/level-plan.ts'
import type { ChaseCamera } from './chase-camera.ts'
import type { GlowOptions, Particles } from './particles.ts'
import { GLOW_SHAPES } from './particles.ts'
import { describeReward, findGateColor, findMissileHeight, GATE_COLORS, SQUAD_COLOR, WEAPON_COLORS } from './road-objects.ts'
import { MISSILE_FLIGHT_SECONDS } from '../battle/drones.ts'
import type { TextRenderer } from './text-renderer.ts'
import type { World } from './worlds.ts'
import { WEATHERS } from './worlds.ts'

const CONFETTI = ['#ff3b6b', '#ffc21f', '#1fd6ff', '#5dff9b', '#a46bff', '#fff6e6'].map((color) => new Color(color))
const FIRE = new Color('#ff7a1f')
const CREAM = new Color('#fff6e6')
const SUIT = new Color(SQUAD_COLOR)
const GLASS = new Color('#9fe8ff')
const MOST_BOLT_FLASHES_PER_FRAME = 14
const FLAKES = 130
const WEATHER_BOX = { width: 34, height: 15, length: 46 } as const

interface Floater {
  text: string
  x: number
  y: number
  z: number
  size: number
  color: Color
  ageSeconds: number
  lifeSeconds: number
}

type EventOf<Type extends BattleEvent['type']> = Extract<BattleEvent, { type: Type }>
type EventHandlers = { [Type in BattleEvent['type']]?: (event: EventOf<Type>, battle: Battle) => void }

export interface Effects {
  dress: (world: World) => void
  play: (battle: Battle) => void
  run: (battle: Battle, frameSeconds: number, seconds: number) => void
  writeFloaters: (text: TextRenderer) => void
  clearAll: () => void
}

export const createEffects = (particles: Particles, chaseCamera: ChaseCamera): Effects => {
  let floaters: Floater[] = []
  let gooColors: Record<EnemyKindId, Color>
  let bossColor = new Color()
  let weather: World['weather']
  let weatherColor = new Color()
  let boltFlashesLeft = 0
  let muzzleFlashesLeft = 0
  let confettiSecondsLeft = 0

  const addFloater = (floater: Omit<Floater, 'ageSeconds'>): void => {
    floaters.push({ ...floater, ageSeconds: 0 })
  }

  const explode = (x: number, z: number, radius: number, strength: number): void => {
    const y = radius * 0.35
    particles.addGlow({ x, y, z, size: radius * 3.4, color: new Color(3, 1.7, 0.6), lifeSeconds: 0.16, shape: GLOW_SHAPES.dot })
    particles.addGlow({ x, y: 0.4, z, size: radius * 1.1, growth: 2.9, color: new Color(2.4, 1.3, 0.5), lifeSeconds: 0.34, shape: GLOW_SHAPES.ring, opacity: 0.8 })
    const puffCount = Math.round(3 + strength * 5)
    for (let puff = 0; puff < puffCount; puff++) {
      const angle = Math.random() * Math.PI * 2
      const away = Math.random() * radius * 0.55
      particles.addGlow({
        x: x + Math.cos(angle) * away, y: y + Math.random() * radius * 0.4, z: z + Math.sin(angle) * away,
        size: radius * (0.75 + Math.random() * 0.6), growth: 1.9, color: FIRE, lifeSeconds: 0.45 + Math.random() * 0.4, shape: GLOW_SHAPES.fire,
        speedX: Math.cos(angle) * radius * 1.4, speedY: 1.4 + Math.random() * 1.6, speedZ: Math.sin(angle) * radius * 1.4, drag: 3,
      })
    }
  }

  const throwSparks = (x: number, y: number, z: number, color: Color, count: number, speed: number): void => {
    for (let spark = 0; spark < count; spark++) {
      const angle = Math.random() * Math.PI * 2
      particles.addGlow({
        x, y, z, size: 0.3 + Math.random() * 0.35, growth: 0.2, color, lifeSeconds: 0.3 + Math.random() * 0.4, shape: GLOW_SHAPES.dot, drag: 2.5,
        speedX: Math.cos(angle) * speed * Math.random(), speedY: speed * (0.2 + Math.random() * 0.7), speedZ: Math.sin(angle) * speed * Math.random(),
      })
    }
  }

  const brighten = (color: Color, strength: number): Color => color.clone().multiplyScalar(strength)

  const handlers: EventHandlers = {
    [BATTLE_EVENTS.boltsFired]: ({ count }, { squad }) => {
      const flashCount = Math.min(count, muzzleFlashesLeft)
      muzzleFlashesLeft -= flashCount
      for (let flash = 0; flash < flashCount; flash++) {
        const body = squad.bodies[Math.floor(Math.random() * squad.bodies.length)]
        if (!body) return
        particles.addGlow({
          x: squad.x + body.offsetX, y: 0.55, z: squad.z + body.offsetZ + 0.75, size: 0.95, growth: 0.4,
          color: brighten(WEAPON_COLORS[squad.weapon], 0.8), lifeSeconds: 0.07, shape: GLOW_SHAPES.star, speedZ: squad.marchSpeed,
        })
      }
    },

    [BATTLE_EVENTS.boltLanded]: ({ x, z }, { squad }) => {
      if (boltFlashesLeft === 0) return
      boltFlashesLeft -= 1
      const color = brighten(WEAPON_COLORS[squad.weapon], 1.8)
      particles.addGlow({ x, y: 0.6, z: z - 0.3, size: 0.9, growth: 1.3, color, lifeSeconds: 0.12, shape: GLOW_SHAPES.dot })
      throwSparks(x, 0.6, z - 0.3, color, 2, 5)
    },

    [BATTLE_EVENTS.rocketBurst]: ({ x, z, radius }) => {
      explode(x, z, radius * 0.75, 0.25)
      chaseCamera.shake(0.07)
    },

    [BATTLE_EVENTS.enemyPopped]: ({ kind, x, z }) => {
      const { radius } = ENEMY_KINDS[kind]
      const isBig = kind === 'brute'
      const y = radius * 1.1
      particles.burstGoo({ x, y, z, color: gooColors[kind], count: isBig ? 34 : 6, speed: isBig ? 7.5 : 4.2, size: isBig ? 0.4 : 0.24 })
      particles.addSplat(x, z, radius * (3 + Math.random() * 1.6), gooColors[kind])
      particles.addGlow({ x, y, z, size: radius * 2, growth: 2, color: gooColors[kind], lifeSeconds: 0.2, shape: GLOW_SHAPES.ring, opacity: 0.8 })
      if (isBig) chaseCamera.shake(0.3)
    },

    [BATTLE_EVENTS.boomerBurst]: ({ x, z, radius }) => {
      explode(x, z, radius * 0.8, 0.9)
      chaseCamera.shake(0.28)
    },

    [BATTLE_EVENTS.bodyLost]: ({ x, z }) => {
      particles.burstSplinters({ x, y: 0.6, z, color: SUIT, count: 3, speed: 4.5, size: 0.22 })
      particles.burstSplinters({ x, y: 0.8, z, color: CREAM, count: 2, speed: 4, size: 0.24 })
      particles.addGlow({ x, y: 0.6, z, size: 0.8, growth: 1.7, color: CREAM, lifeSeconds: 0.24, shape: GLOW_SHAPES.ring, opacity: 0.6 })
      // The little spirit that goes home
      particles.addGlow({ x, y: 1, z, size: 0.55, growth: 0.5, color: brighten(GLASS, 1.2), lifeSeconds: 1.1, shape: GLOW_SHAPES.dot, speedY: 3.4, drag: 0.5 })
    },

    [BATTLE_EVENTS.gatePassed]: ({ gate, countChange }, { squad }) => {
      const color = findGateColor(gate)
      const isRail = gate.halfWidth < 2
      const sparkCount = isRail ? 5 : 26
      throwSparks(squad.x, 0.6, squad.z + 0.6, brighten(color, 1.7), sparkCount, isRail ? 5 : 9)
      if (!isRail) {
        particles.addGlow({ x: squad.x, y: 0.7, z: squad.z, size: 2.6, growth: 1.9, color: brighten(color, 1.1), opacity: 0.55, lifeSeconds: 0.3, shape: GLOW_SHAPES.ring })
        chaseCamera.shake(countChange < 0 ? 0.3 : 0.1)
      }
      const isPercent = gate.kind === GATE_KINDS.fireRate || gate.kind === GATE_KINDS.power
      const text = isPercent ? `+${gate.value}%` : `${countChange < 0 ? '-' : '+'}${Math.abs(countChange)}`
      addFloater({ text, x: squad.x, y: 3.6, z: squad.z, size: isRail ? 1.1 : 1.9, color, lifeSeconds: isRail ? 0.5 : 1 })
    },

    [BATTLE_EVENTS.gateTurnedGood]: ({ gate }) => {
      particles.addGlow({ x: gate.x, y: 1.4, z: gate.z, size: 4, growth: 1.9, color: brighten(GATE_COLORS.recruits, 1.6), lifeSeconds: 0.4, shape: GLOW_SHAPES.ring })
      throwSparks(gate.x, 1.4, gate.z, brighten(GATE_COLORS.recruits, 1.6), 18, 8)
    },

    [BATTLE_EVENTS.podBroken]: ({ x, z, reward }) => {
      particles.burstSplinters({ x, y: 1.5, z, color: GLASS, count: 46, speed: 8, size: 0.42 })
      particles.burstSplinters({ x, y: 1.5, z, color: CREAM, count: 12, speed: 6, size: 0.5 })
      particles.addGlow({ x, y: 1.5, z, size: 4.5, growth: 2.4, color: new Color(1.6, 2.4, 3), lifeSeconds: 0.5, shape: GLOW_SHAPES.ring })
      particles.addGlow({ x, y: 1.5, z, size: 8, color: new Color(1.2, 2, 2.6), lifeSeconds: 0.25, shape: GLOW_SHAPES.dot })
      addFloater({ text: `${describeReward(reward)}!`, x, y: 3, z, size: 2, color: GATE_COLORS.multiply, lifeSeconds: 1.5 })
      chaseCamera.shake(0.35)
    },

    [BATTLE_EVENTS.podCrashed]: ({ x, z }) => {
      explode(x, z, 2.6, 1.4)
      particles.burstSplinters({ x, y: 1.5, z, color: GLASS, count: 40, speed: 8, size: 0.42 })
      chaseCamera.shake(0.6)
    },

    [BATTLE_EVENTS.coinCollected]: ({ x, z }) => throwSparks(x, 0.8, z, new Color(2.6, 1.7, 0.4), 5, 4.5),

    [BATTLE_EVENTS.overdriveStarted]: (_, { squad }) => {
      particles.addGlow({ x: squad.x, y: 0.6, z: squad.z, size: 5, growth: 5, color: new Color(3, 2, 0.6), lifeSeconds: 0.6, shape: GLOW_SHAPES.ring })
      particles.addGlow({ x: squad.x, y: 0.6, z: squad.z, size: 15, color: new Color(2, 1.3, 0.4), lifeSeconds: 0.4, shape: GLOW_SHAPES.dot })
      throwSparks(squad.x, 0.6, squad.z, new Color(3, 2, 0.6), 60, 13)
      chaseCamera.shake(0.45)
    },

    [BATTLE_EVENTS.bossArrived]: () => chaseCamera.shake(0.6),

    [BATTLE_EVENTS.hazardLanded]: ({ hazard: { x, z, halfWidth, halfLength, isRound } }) => {
      if (isRound) {
        explode(x, z, halfWidth, 0.8)
        particles.burstGoo({ x, y: 0.4, z, color: bossColor, count: 18, speed: 6, size: 0.32 })
        chaseCamera.shake(0.3)
        return
      }
      for (let along = -halfLength + 1; along < halfLength; along += 2.2) explode(x + (Math.random() - 0.5) * halfWidth, z + along, halfWidth * 0.62, 0.35)
      chaseCamera.shake(0.8)
    },

    [BATTLE_EVENTS.bossDefeated]: ({ x, z }) => {
      for (let wave = 0; wave < 4; wave++) {
        const y = 1 + wave
        particles.burstGoo({ x, y, z, color: bossColor, count: 70, speed: 8 + wave * 2.4, size: 0.55 })
        particles.burstGoo({ x, y, z, color: gooColors.gloop, count: 24, speed: 9 + wave * 2, size: 0.4 })
      }
      explode(x, z, 4.6, 2)
      for (let stain = 0; stain < 22; stain++) {
        particles.addSplat(x + (Math.random() - 0.5) * 11, z + (Math.random() - 0.5) * 12, 1.6 + Math.random() * 3.6, bossColor)
      }
      particles.addGlow({ x, y: 2, z, size: 9, growth: 5, color: new Color(2.4, 2.2, 2), lifeSeconds: 0.9, shape: GLOW_SHAPES.ring })
      confettiSecondsLeft = 3.2
      chaseCamera.shake(1)
    },
  }

  const play = <Type extends BattleEvent['type']>(event: EventOf<Type>, battle: Battle): void =>
    handlers[event.type as Type]?.(event, battle)

  const rainConfetti = ({ squad }: Battle, frameSeconds: number): void => {
    confettiSecondsLeft -= frameSeconds
    const count = Math.round(frameSeconds * 130)
    for (let piece = 0; piece < count; piece++) {
      const color = CONFETTI[Math.floor(Math.random() * CONFETTI.length)]
      particles.burstSplinters({
        x: squad.x + (Math.random() - 0.5) * 13, y: 7 + Math.random() * 3, z: squad.z + (Math.random() - 0.3) * 14, color, count: 1, speed: 1.6, size: 0.26,
      })
    }
  }

  // Every flake has a fixed path; only the box they live in moves with the squad
  const drawWeather = ({ squad }: Battle, seconds: number): void => {
    const isRain = weather.kind === WEATHERS.rain
    const isRising = weather.kind === WEATHERS.embers
    const fallSpeed = isRain ? 15 : isRising ? -1.5 : weather.kind === WEATHERS.snow ? 1.8 : 0.7
    const wrap = (value: number, size: number): number => ((value % size) + size) % size
    for (let flake = 0; flake < FLAKES; flake++) {
      const own = (flake * 0.618) % 1
      const sway = Math.sin(seconds * (0.6 + own) + flake) * (isRain ? 0 : 1.1)
      const y = wrap(own * 97 - seconds * fallSpeed * (0.7 + own * 0.6), WEATHER_BOX.height)
      const z = squad.z - 7 + wrap(flake * 7.31 - squad.z, WEATHER_BOX.length)
      const glow: GlowOptions = {
        x: wrap(flake * 13.7 + sway, WEATHER_BOX.width) - WEATHER_BOX.width / 2, y, z,
        size: isRain ? 0.14 : 0.16 + own * 0.2, color: weatherColor, lifeSeconds: 1, shape: GLOW_SHAPES.dot, opacity: isRain ? 0.5 : 0.8,
      }
      particles.drawGlowOnce(glow)
    }
  }

  const drawTrails = (battle: Battle): void => {
    const { missiles, squad, phase } = battle
    for (const { x, z, ageSeconds } of missiles) {
      const y = findMissileHeight(ageSeconds / MISSILE_FLIGHT_SECONDS)
      particles.addGlow({ x, y, z, size: 0.5, growth: 1.8, color: new Color(2.4, 1, 0.3), lifeSeconds: 0.28, shape: GLOW_SHAPES.dot })
    }
    if (!isOverdriveOn(battle) || phase === BATTLE_PHASES.won) return
    for (let spark = 0; spark < 3; spark++) {
      const body = squad.bodies[Math.floor(Math.random() * squad.bodies.length)]
      if (!body) return
      particles.addGlow({
        x: squad.x + body.offsetX, y: 0.3, z: squad.z + body.offsetZ, size: 0.6, growth: 0.3, color: new Color(3, 1.9, 0.5), lifeSeconds: 0.55,
        shape: GLOW_SHAPES.star, speedY: 3.4, speedZ: squad.marchSpeed * 0.7,
      })
    }
  }

  return {
    dress: (world) => {
      const { gloop, runner, brute, boomer } = world.enemies
      gooColors = { gloop: new Color(gloop), runner: new Color(runner), brute: new Color(brute), boomer: new Color(boomer) }
      bossColor = new Color(world.boss.skin)
      weather = world.weather
      weatherColor = new Color(world.weather.color)
    },
    play: (battle) => battle.events.forEach((event) => play(event, battle)),
    run: (battle, frameSeconds, seconds) => {
      boltFlashesLeft = MOST_BOLT_FLASHES_PER_FRAME
      muzzleFlashesLeft = 9
      floaters = floaters.filter((floater) => {
        floater.ageSeconds += frameSeconds
        return floater.ageSeconds < floater.lifeSeconds
      })
      if (confettiSecondsLeft > 0) rainConfetti(battle, frameSeconds)
      particles.move(frameSeconds)
      drawTrails(battle)
      drawWeather(battle, seconds)
    },
    writeFloaters: (text) => {
      for (const { text: words, x, y, z, size, color, ageSeconds, lifeSeconds } of floaters) {
        const progress = ageSeconds / lifeSeconds
        const swell = 1 + 0.5 * Math.max(0, 1 - ageSeconds * 9)
        text.write({ text: words, x, y: y + Math.sqrt(progress) * 2.1, z: -z, size: size * swell, color, opacity: 1 - progress ** 4 })
      }
    },
    clearAll: () => {
      floaters = []
      confettiSecondsLeft = 0
      particles.clearAll()
    },
  }
}
