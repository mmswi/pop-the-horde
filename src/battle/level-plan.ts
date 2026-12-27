// What stands on the road of one level, before anything moves.
import type { EnemyKindId } from './enemy-kinds.ts'
import type { WeaponId } from './weapons.ts'

export const GATE_KINDS = { recruits: 'recruits', multiply: 'multiply', fireRate: 'fireRate', power: 'power' } as const
export type GateKind = (typeof GATE_KINDS)[keyof typeof GATE_KINDS]

export interface GatePlan {
  kind: GateKind
  x: number
  z: number
  halfWidth: number
  // Astronauts for recruits, the factor for multiply, percent for fireRate and power
  value: number
  // Damage that raises the value by one. Null for a gate that bolts fly through.
  damagePerPoint: number | null
  highestValue: number
}

export const POD_REWARDS = { weapon: 'weapon', drone: 'drone', recruits: 'recruits' } as const
export type PodReward =
  | { type: typeof POD_REWARDS.weapon; weapon: WeaponId }
  | { type: typeof POD_REWARDS.drone }
  | { type: typeof POD_REWARDS.recruits; count: number }

export interface PodPlan {
  x: number
  z: number
  health: number
  reward: PodReward
}

export interface EnemyPlan {
  kind: EnemyKindId
  x: number
  z: number
}

export interface CoinPlan {
  x: number
  z: number
}

// In the order of the worlds they rule
export const BOSS_KINDS = { king: 'king', cactus: 'cactus', frost: 'frost', disco: 'disco', magma: 'magma' } as const
export type BossKindId = (typeof BOSS_KINDS)[keyof typeof BOSS_KINDS]

export interface LevelPlan {
  level: number
  worldIndex: number
  // Where the boss waits
  length: number
  gates: GatePlan[]
  pods: PodPlan[]
  enemies: EnemyPlan[]
  coins: CoinPlan[]
  // Health of the basic jelly
  enemyHealth: number
  boss: { kind: BossKindId; health: number; minionsPerCall: number }
  // Coins for popping every enemy and the boss
  bounty: number
  // Worth of one coin lying on the road
  coinValue: number
}
