import type { Battle, Pod } from './battle-state.ts'
import { BATTLE_EVENTS, isOverdriveOn } from './battle-state.ts'
import { POD_REWARDS } from './level-plan.ts'
import { addAstronauts, findBodiesWhere, findFormationHalfLength, findFormationHalfWidth, removeBodies } from './squad.ts'

export const POD_HALF_SIZE = 1.35
const CRASH_RADIUS = 2.9
const COIN_REACH = 0.6

const openPod = ({ squad, events }: Battle, { x, z, reward }: Pod): void => {
  if (reward.type === POD_REWARDS.drone) squad.drones += 1
  if (reward.type === POD_REWARDS.recruits) addAstronauts(squad, reward.count)
  if (reward.type === POD_REWARDS.weapon) {
    squad.weaponRank = squad.weapon === reward.weapon ? squad.weaponRank + 1 : 1
    squad.weapon = reward.weapon
  }
  events.push({ type: BATTLE_EVENTS.podBroken, x, z, reward })
}

export const hurtPod = (battle: Battle, pod: Pod, damage: number): void => {
  if (pod.healthLeft <= 0) return
  pod.healthLeft -= damage
  pod.secondsSinceHit = 0
  if (pod.healthLeft <= 0) openPod(battle, pod)
}

const crashPod = (battle: Battle, pod: Pod): void => {
  if (isOverdriveOn(battle)) {
    hurtPod(battle, pod, Infinity)
    return
  }
  pod.healthLeft = 0
  battle.events.push({ type: BATTLE_EVENTS.podCrashed, x: pod.x, z: pod.z })
  removeBodies(battle, findBodiesWhere(battle.squad, (x, z) => Math.hypot(x - pod.x, z - pod.z) < CRASH_RADIUS))
}

export const passPods = (battle: Battle, seconds: number): void => {
  const isInsidePod = ({ x, z }: Pod): boolean =>
    findBodiesWhere(
      battle.squad,
      (bodyX, bodyZ) => Math.abs(bodyX - x) < POD_HALF_SIZE && Math.abs(bodyZ - z) < POD_HALF_SIZE,
    ).size > 0

  for (const pod of battle.pods) {
    pod.secondsSinceHit += seconds
    if (pod.healthLeft > 0 && isInsidePod(pod)) crashPod(battle, pod)
  }
  battle.pods = battle.pods.filter(({ healthLeft, z }) => healthLeft > 0 && z > battle.squad.z - 12)
}

export const pickUpCoins = (battle: Battle): void => {
  const { squad, plan, perks, events } = battle
  const reachX = findFormationHalfWidth(squad.bodies.length) + COIN_REACH
  const reachZ = findFormationHalfLength(squad.bodies.length) + COIN_REACH
  battle.coins = battle.coins.filter(({ x, z }) => {
    const isPickedUp = Math.abs(x - squad.x) < reachX && Math.abs(z - squad.z) < reachZ
    if (isPickedUp) {
      battle.coinsEarned += plan.coinValue * perks.coinGain
      events.push({ type: BATTLE_EVENTS.coinCollected, x, z })
    }
    return !isPickedUp && z > squad.z - 12
  })
}
