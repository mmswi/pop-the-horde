import { createRandom } from '../math/random.ts'
import type { Battle, SquadPerks } from './battle-state.ts'
import { BATTLE_EVENTS, BATTLE_PHASES, isBattleOver, isOverdriveOn } from './battle-state.ts'
import { fireBolts, moveBolts } from './bolts.ts'
import { landHazards, moveBoss } from './boss.ts'
import { createCrowdGrid } from './crowd-grid.ts'
import { flyDrones } from './drones.ts'
import { createGate, passGates } from './gates.ts'
import { coolDownCombo, moveHorde, releaseEnemies, removePoppedEnemies } from './horde.ts'
import type { LevelPlan } from './level-plan.ts'
import { passPods, pickUpCoins } from './pods.ts'
import { createSquad, moveSquad } from './squad.ts'

const SECONDS_TO_FIRST_ATTACK = 1.6

interface BattleSetup {
  plan: LevelPlan
  perks: SquadPerks
  seed: number
}

export const createBattle = ({ plan, perks, seed }: BattleSetup): Battle => ({
  plan,
  perks,
  random: createRandom(seed),
  seconds: 0,
  phase: BATTLE_PHASES.marching,
  squad: createSquad(perks),
  enemiesAhead: [...plan.enemies].sort((left, right) => left.z - right.z),
  enemies: [],
  crowd: createCrowdGrid(),
  nextEnemyId: 0,
  bolts: [],
  missiles: [],
  gates: plan.gates.map(createGate),
  pods: plan.pods.map((pod) => ({ ...pod, healthLeft: pod.health, secondsSinceHit: Infinity })),
  coins: [...plan.coins],
  hazards: [],
  boss: {
    x: 0, z: plan.length, health: plan.boss.health, attack: null, secondsInAttack: 0,
    secondsToNextAttack: SECONDS_TO_FIRST_ATTACK, attackCount: 0, secondsSinceHit: Infinity,
  },
  overdriveCharge: 0,
  overdriveSecondsLeft: 0,
  combo: 0,
  bestCombo: 0,
  comboSecondsLeft: 0,
  kills: 0,
  coinsEarned: 0,
  events: [],
})

export interface PlayerOrders {
  // Where on the road the middle of the squad should be
  moveTo: number
  isOverdrivePressed: boolean
}

const runOverdrive = (battle: Battle, isOverdrivePressed: boolean, seconds: number): void => {
  const { perks, events } = battle
  if (isOverdriveOn(battle)) {
    battle.overdriveSecondsLeft = Math.max(0, battle.overdriveSecondsLeft - seconds)
    if (!isOverdriveOn(battle)) events.push({ type: BATTLE_EVENTS.overdriveEnded })
    return
  }
  if (!isOverdrivePressed || battle.overdriveCharge < 1) return
  battle.overdriveCharge = 0
  battle.overdriveSecondsLeft = perks.overdriveSeconds
  events.push({ type: BATTLE_EVENTS.overdriveStarted })
}

export const stepBattle = (
  battle: Battle, { moveTo, isOverdrivePressed }: PlayerOrders, seconds: number,
): void => {
  if (isBattleOver(battle)) return
  battle.seconds += seconds
  runOverdrive(battle, isOverdrivePressed, seconds)
  coolDownCombo(battle, seconds)
  moveSquad(battle, moveTo, seconds)
  passGates(battle, seconds)
  passPods(battle, seconds)
  pickUpCoins(battle)
  releaseEnemies(battle)
  moveHorde(battle, seconds)
  landHazards(battle, seconds)
  moveBoss(battle, seconds)
  // An empty squad has nobody left to shoot
  if (isBattleOver(battle)) return
  fireBolts(battle, seconds)
  moveBolts(battle, seconds)
  flyDrones(battle, seconds)
  removePoppedEnemies(battle)
  // The battle stands still from here on, and shots would hang in the air
  if (isBattleOver(battle)) {
    battle.bolts = []
    battle.missiles = []
  }
}
