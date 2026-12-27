// The characters: the squad, the horde and the boss.
import type { BufferGeometry, Object3D } from 'three'
import type { Battle, Boss, Enemy } from '../battle/battle-state.ts'
import { BATTLE_PHASES, BOSS_ATTACKS, isOverdriveOn } from '../battle/battle-state.ts'
import type { EnemyKindId } from '../battle/enemy-kinds.ts'
import { ENEMY_KINDS } from '../battle/enemy-kinds.ts'
import { clamp, smoothstep } from '../math/scalar.ts'
import { createAstronautShape } from './astronaut-shape.ts'
import { createBossShape } from './boss-shapes.ts'
import type { FigureMaterial } from './figure.ts'
import { createFigureMaterial, POSE_ATTRIBUTE } from './figure.ts'
import type { InstancePool } from './instance-pool.ts'
import { createInstancePool } from './instance-pool.ts'
import { createJellyShape } from './jelly-shapes.ts'
import { SQUAD_COLOR } from './road-objects.ts'
import type { World } from './worlds.ts'

const NEAR_METRES = 34
const FLASH_SECONDS = 0.09
const BOSS_SCALE = 1.2
const MOST_ENEMIES_DRAWN = 1100

const createFigurePool = (geometry: BufferGeometry, look: FigureMaterial, capacity: number, castShadow: boolean): InstancePool => {
  const pool = createInstancePool({ geometry, material: look.material, capacity, attributes: POSE_ATTRIBUTE, castShadow, receiveShadow: castShadow })
  pool.mesh.customDepthMaterial = look.depthMaterial
  return pool
}

// Lands a little too big, then settles
const popIn = (ageSeconds: number): number => {
  const progress = clamp(ageSeconds / 0.35, 0, 1)
  return progress === 1 ? 1 : 1 + 2.2 * (progress - 1) ** 3 + 1.2 * (progress - 1) ** 2
}

// How far the arms are raised: up slowly while the ground is marked, down at once with the blow
const findArmLift = ({ attack, secondsInAttack }: Boss): number => {
  if (attack === null) return 0
  const raised = smoothstep(0, 0.7, secondsInAttack) * (1 - smoothstep(1.14, 1.27, secondsInAttack))
  return raised * (attack === BOSS_ATTACKS.slam ? 2.7 : attack === BOSS_ATTACKS.summon ? 2.2 : 0.8)
}

export interface Crowd {
  dress: (world: World) => void
  draw: (battle: Battle, seconds: number) => void
}

export const createCrowd = (scene: Object3D): Crowd => {
  const squadLook = createFigureMaterial({ skin: SQUAD_COLOR, rim: '#8ff5ff', roughness: 0.34, jelly: 0 })
  const squadPool = createFigurePool(createAstronautShape(), squadLook, 130, true)
  scene.add(squadPool.mesh)

  const createEnemyPools = (kind: EnemyKindId) => {
    const look = createFigureMaterial({ skin: '#ffffff', rim: '#ffffff', roughness: 0.2, jelly: 0.13 })
    const near = createFigurePool(createJellyShape(kind, true), look, MOST_ENEMIES_DRAWN, true)
    const far = createFigurePool(createJellyShape(kind, false), look, MOST_ENEMIES_DRAWN, false)
    scene.add(near.mesh, far.mesh)
    return { look, near, far }
  }
  const enemyPools: Record<EnemyKindId, ReturnType<typeof createEnemyPools>> = {
    gloop: createEnemyPools('gloop'), runner: createEnemyPools('runner'), brute: createEnemyPools('brute'), boomer: createEnemyPools('boomer'),
  }
  const bossLook = createFigureMaterial({ skin: '#ffffff', rim: '#ffffff', roughness: 0.24, jelly: 0.05 })
  let bossPool: InstancePool | null = null

  const drawSquad = (battle: Battle, seconds: number): void => {
    const { squad, phase } = battle
    const hasWon = phase === BATTLE_PHASES.won
    const stride = clamp(squad.marchSpeed / 6, 0.12, 0.8)
    squadLook.uniforms.rim.value.set(isOverdriveOn(battle) ? '#ffcf4a' : '#8ff5ff').multiplyScalar(isOverdriveOn(battle) ? 1.6 : 0.5)
    squad.bodies.forEach(({ offsetX, offsetZ, ageSeconds }, index) => {
      const rhythm = index * 1.7
      const jump = hasWon ? Math.abs(Math.sin(seconds * 6 + rhythm)) * 0.75 : 0
      const copy = squadPool.place({
        x: squad.x + offsetX, y: jump, z: -(squad.z + offsetZ), scaleX: 1.08 * popIn(ageSeconds),
        yaw: hasWon ? Math.PI + Math.sin(seconds * 3 + rhythm) * 0.5 : 0,
      })
      if (copy !== null) squadPool.write('pose', copy, [seconds * 12 + rhythm, stride, 0, hasWon ? Math.sin(seconds * 12 + rhythm) * 0.06 : 0])
    })
  }

  const drawEnemy = ({ id, kind, x, z, secondsSinceHit }: Enemy, squadZ: number, seconds: number): void => {
    const { near, far } = enemyPools[kind]
    const pool = z - squadZ < NEAR_METRES ? near : far
    const variation = 0.92 + ((id * 0.618) % 1) * 0.22
    const flash = clamp(1 - secondsSinceHit / FLASH_SECONDS, 0, 1)
    const copy = pool.place({ x, y: 0, z: -z, scaleX: variation, yaw: Math.sin(id * 3.1) * 0.22 })
    const strideSpeed = 5 + ENEMY_KINDS[kind].speed * 1.6
    if (copy !== null) pool.write('pose', copy, [seconds * strideSpeed + id * 1.3, 0.62, flash * 0.85, -flash * 0.16])
  }

  const drawBoss = ({ boss, phase }: Battle, seconds: number): void => {
    if (!bossPool || phase === BATTLE_PHASES.won) return
    const { x, z, attack, secondsInAttack, secondsSinceHit } = boss
    bossLook.uniforms.armLift.value = findArmLift(boss)
    const isWalking = phase === BATTLE_PHASES.boss && attack === null
    const flash = clamp(1 - secondsSinceHit / FLASH_SECONDS, 0, 1)
    const crouch = attack === null ? 0 : -0.16 * smoothstep(0.5, 1.05, secondsInAttack) * (1 - smoothstep(1.1, 1.3, secondsInAttack))
    const copy = bossPool.place({ x, y: 0, z: -z, scaleX: BOSS_SCALE, yaw: Math.sin(seconds * 1.1) * 0.1 })
    if (copy !== null) bossPool.write('pose', copy, [seconds * 3.4, isWalking ? 0.5 : 0.16, flash * 0.1, crouch + Math.sin(seconds * 2.2) * 0.015])
  }

  return {
    dress: ({ enemies, enemyRim, boss }) => {
      for (const [kind, { look }] of Object.entries(enemyPools)) {
        look.uniforms.skin.value.set(enemies[kind as EnemyKindId])
        look.uniforms.rim.value.set(enemyRim).multiplyScalar(0.55)
      }
      bossLook.uniforms.skin.value.set(boss.skin)
      bossLook.uniforms.rim.value.set(enemyRim).multiplyScalar(0.8)
      if (bossPool) {
        scene.remove(bossPool.mesh)
        bossPool.mesh.geometry.dispose()
      }
      bossPool = createFigurePool(createBossShape(boss.kind), bossLook, 1, true)
      scene.add(bossPool.mesh)
    },

    draw: (battle, seconds) => {
      const pools = [squadPool, ...Object.values(enemyPools).flatMap(({ near, far }) => [near, far]), ...(bossPool ? [bossPool] : [])]
      pools.forEach((pool) => pool.clear())
      drawSquad(battle, seconds)
      battle.enemies.forEach((enemy) => drawEnemy(enemy, battle.squad.z, seconds))
      drawBoss(battle, seconds)
      pools.forEach((pool) => pool.upload())
    },
  }
}
