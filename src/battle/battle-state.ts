// Everything one battle is made of. The squad marches forward, everything else stands on the road
// and waits for it, except the enemies, who walk toward it.
//
// The squad has a count and bodies. The count is the number the player sees and every rule uses.
// Bodies are the astronauts standing on the road: past MOST_BODIES the count grows without them, so
// a squad of 900 costs no more to draw than one of 120.
import type { CrowdGrid } from './crowd-grid.ts'
import type { EnemyKindId } from './enemy-kinds.ts'
import type { CoinPlan, EnemyPlan, GatePlan, LevelPlan, PodPlan, PodReward } from './level-plan.ts'
import type { WeaponId } from './weapons.ts'

export const BATTLE_PHASES = { marching: 'marching', boss: 'boss', won: 'won', lost: 'lost' } as const
export type BattlePhase = (typeof BATTLE_PHASES)[keyof typeof BATTLE_PHASES]

// What the workshop has bought so far
export interface SquadPerks {
  startCount: number
  power: number
  fireRate: number
  coinGain: number
  overdriveSeconds: number
}

export interface SquadBody {
  // From the middle of the squad
  offsetX: number
  offsetZ: number
  ageSeconds: number
}

export interface Squad {
  x: number
  z: number
  marchSpeed: number
  count: number
  bodies: SquadBody[]
  weapon: WeaponId
  weaponRank: number
  // Sums of the percentages collected at gates
  fireRatePercent: number
  powerPercent: number
  drones: number
  volleyClock: number
  droneClock: number
}

export interface Enemy {
  id: number
  kind: EnemyKindId
  x: number
  z: number
  health: number
  secondsSinceHit: number
}

export interface Bolt {
  x: number
  z: number
  speedX: number
  speedZ: number
  rangeLeft: number
  damage: number
  pierceLeft: number
  splashRadius: number
  lastHitEnemyId: number
}

export interface Missile {
  x: number
  z: number
  startX: number
  startZ: number
  targetX: number
  targetZ: number
  ageSeconds: number
  damage: number
}

export interface Gate extends GatePlan {
  damageTowardNextPoint: number
  secondsSinceHit: number
  isUsed: boolean
}

export interface Pod extends PodPlan {
  healthLeft: number
  secondsSinceHit: number
}

// Ground that is about to be hit. Every astronaut inside when the time runs out is gone.
export interface Hazard {
  x: number
  z: number
  halfWidth: number
  halfLength: number
  isRound: boolean
  secondsLeft: number
  warningSeconds: number
}

export const BOSS_ATTACKS = { slam: 'slam', spit: 'spit', summon: 'summon' } as const
export type BossAttack = (typeof BOSS_ATTACKS)[keyof typeof BOSS_ATTACKS]

export interface Boss {
  x: number
  z: number
  health: number
  attack: BossAttack | null
  secondsInAttack: number
  secondsToNextAttack: number
  attackCount: number
  secondsSinceHit: number
}

export const BATTLE_EVENTS = {
  boltsFired: 'boltsFired',
  boltLanded: 'boltLanded',
  rocketBurst: 'rocketBurst',
  gatePassed: 'gatePassed',
  gateTurnedGood: 'gateTurnedGood',
  bodyLost: 'bodyLost',
  enemyPopped: 'enemyPopped',
  boomerBurst: 'boomerBurst',
  podBroken: 'podBroken',
  podCrashed: 'podCrashed',
  coinCollected: 'coinCollected',
  overdriveReady: 'overdriveReady',
  overdriveStarted: 'overdriveStarted',
  overdriveEnded: 'overdriveEnded',
  comboReached: 'comboReached',
  bossArrived: 'bossArrived',
  bossAttacked: 'bossAttacked',
  hazardLanded: 'hazardLanded',
  bossDefeated: 'bossDefeated',
  squadLost: 'squadLost',
} as const

export type BattleEvent =
  | { type: typeof BATTLE_EVENTS.boltsFired; count: number }
  | { type: typeof BATTLE_EVENTS.boltLanded; x: number; z: number }
  | { type: typeof BATTLE_EVENTS.rocketBurst; x: number; z: number; radius: number }
  | { type: typeof BATTLE_EVENTS.gatePassed; gate: Gate; countChange: number }
  | { type: typeof BATTLE_EVENTS.gateTurnedGood; gate: Gate }
  | { type: typeof BATTLE_EVENTS.bodyLost; x: number; z: number }
  | { type: typeof BATTLE_EVENTS.enemyPopped; kind: EnemyKindId; x: number; z: number }
  | { type: typeof BATTLE_EVENTS.boomerBurst; x: number; z: number; radius: number }
  | { type: typeof BATTLE_EVENTS.podBroken; x: number; z: number; reward: PodReward }
  | { type: typeof BATTLE_EVENTS.podCrashed; x: number; z: number }
  | { type: typeof BATTLE_EVENTS.coinCollected; x: number; z: number }
  | { type: typeof BATTLE_EVENTS.overdriveReady }
  | { type: typeof BATTLE_EVENTS.overdriveStarted }
  | { type: typeof BATTLE_EVENTS.overdriveEnded }
  | { type: typeof BATTLE_EVENTS.comboReached; count: number }
  | { type: typeof BATTLE_EVENTS.bossArrived }
  | { type: typeof BATTLE_EVENTS.bossAttacked; attack: BossAttack }
  | { type: typeof BATTLE_EVENTS.hazardLanded; hazard: Hazard }
  | { type: typeof BATTLE_EVENTS.bossDefeated; x: number; z: number }
  | { type: typeof BATTLE_EVENTS.squadLost }

export interface Battle {
  plan: LevelPlan
  perks: SquadPerks
  random: () => number
  seconds: number
  phase: BattlePhase
  squad: Squad
  // Sorted by z and not on the road yet; the horde takes them from the front as the squad comes near
  enemiesAhead: EnemyPlan[]
  enemies: Enemy[]
  // Where each enemy stands, rebuilt every step
  crowd: CrowdGrid
  nextEnemyId: number
  bolts: Bolt[]
  missiles: Missile[]
  gates: Gate[]
  pods: Pod[]
  coins: CoinPlan[]
  hazards: Hazard[]
  boss: Boss
  // From 0 to 1; at 1 the player may start overdrive
  overdriveCharge: number
  overdriveSecondsLeft: number
  combo: number
  bestCombo: number
  comboSecondsLeft: number
  kills: number
  coinsEarned: number
  // Filled during a step. The renderer, the sound and the HUD read them, then the game empties them.
  events: BattleEvent[]
}

export const isOverdriveOn = (battle: Battle): boolean => battle.overdriveSecondsLeft > 0

export const isBattleOver = ({ phase }: Battle): boolean =>
  phase === BATTLE_PHASES.won || phase === BATTLE_PHASES.lost
