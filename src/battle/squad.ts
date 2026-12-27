import { approach, clamp } from '../math/scalar.ts'
import type { Battle, Squad, SquadBody, SquadPerks } from './battle-state.ts'
import { BATTLE_EVENTS, BATTLE_PHASES } from './battle-state.ts'
import { ROAD_HALF_WIDTH } from './road.ts'
import { WEAPONS } from './weapons.ts'

const MOST_BODIES = 120
const MOST_ASTRONAUTS = 9999
const MARCH_SPEED = 6.6
// The squad slows down to hold its ground when the horde is right in front of it
const HOLD_SPEED = 2.1
const HOLD_DISTANCE = 11
const SIDESTEP_SPEED = 17
const BODY_SPACING = 0.46
const WIDEST_FORMATION = 2.6
const LONGEST_FORMATION = 3.6
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))
const EDGE_MARGIN = 0.35

// ---------- Formation ----------

export const findFormationHalfWidth = (bodyCount: number): number =>
  Math.min(BODY_SPACING * Math.sqrt(bodyCount), WIDEST_FORMATION)

export const findFormationHalfLength = (bodyCount: number): number =>
  Math.min(BODY_SPACING * Math.sqrt(bodyCount), LONGEST_FORMATION)

// The seeds of a sunflower: evenly spread for any number of astronauts, and adding one moves the
// others only a little
const findSlot = (index: number, bodyCount: number): { x: number; z: number } => {
  const reach = Math.sqrt((index + 0.5) / bodyCount)
  const angle = index * GOLDEN_ANGLE
  return {
    x: Math.cos(angle) * reach * findFormationHalfWidth(bodyCount),
    z: Math.sin(angle) * reach * findFormationHalfLength(bodyCount),
  }
}

export const createSquad = ({ startCount }: SquadPerks): Squad => {
  const squad: Squad = {
    x: 0, z: 0, marchSpeed: MARCH_SPEED, count: startCount, bodies: [], weapon: 'blaster', weaponRank: 1,
    fireRatePercent: 0, powerPercent: 0, drones: 0, volleyClock: 0, droneClock: 0,
  }
  matchBodiesToCount(squad)
  return squad
}

const matchBodiesToCount = (squad: Squad): void => {
  const bodyCount = Math.min(squad.count, MOST_BODIES)
  squad.bodies.length = Math.min(squad.bodies.length, bodyCount)
  while (squad.bodies.length < bodyCount) {
    const slot = findSlot(squad.bodies.length, bodyCount)
    squad.bodies.push({ offsetX: slot.x * 0.4, offsetZ: slot.z * 0.4, ageSeconds: 0 })
  }
}

// ---------- Growing and shrinking ----------

export const addAstronauts = (squad: Squad, added: number): void => {
  squad.count = Math.min(squad.count + added, MOST_ASTRONAUTS)
  matchBodiesToCount(squad)
}

const checkSquadLost = (battle: Battle): void => {
  if (battle.squad.count > 0 || battle.phase === BATTLE_PHASES.lost) return
  battle.phase = BATTLE_PHASES.lost
  battle.events.push({ type: BATTLE_EVENTS.squadLost })
}

const reportBodyLost = ({ squad, events }: Battle, body: SquadBody): void => {
  events.push({ type: BATTLE_EVENTS.bodyLost, x: squad.x + body.offsetX, z: squad.z + body.offsetZ })
}

export const removeAstronauts = (battle: Battle, removed: number): void => {
  const { squad } = battle
  squad.count = Math.max(0, squad.count - removed)
  while (squad.bodies.length > Math.min(squad.count, MOST_BODIES)) reportBodyLost(battle, squad.bodies.pop()!)
  checkSquadLost(battle)
}

// Takes out the astronauts that stand at these places, so the squad gets a hole where it was hit
export const removeBodies = (battle: Battle, bodies: ReadonlySet<SquadBody>): void => {
  if (bodies.size === 0) return
  const { squad } = battle
  const astronautsPerBody = squad.count / squad.bodies.length
  bodies.forEach((body) => reportBodyLost(battle, body))
  squad.bodies = squad.bodies.filter((body) => !bodies.has(body))
  squad.count = Math.max(squad.bodies.length, Math.round(squad.count - bodies.size * astronautsPerBody))
  matchBodiesToCount(squad)
  checkSquadLost(battle)
}

// A bite costs one astronaut. In a squad larger than its bodies, someone from the back steps in.
export const loseAstronautAt = (battle: Battle, body: SquadBody): void => {
  if (battle.squad.count <= battle.squad.bodies.length) {
    removeBodies(battle, new Set([body]))
    return
  }
  battle.squad.count -= 1
  reportBodyLost(battle, body)
}

export const findBodiesWhere = (
  { x, z, bodies }: Squad,
  isHitAt: (bodyX: number, bodyZ: number) => boolean,
): Set<SquadBody> => new Set(bodies.filter((body) => isHitAt(x + body.offsetX, z + body.offsetZ)))

// ---------- What a shot is worth ----------

export const findDamageBoost = ({ squad, perks }: Battle): number => perks.power * (1 + squad.powerPercent / 100)

export const findFireRate = ({ squad, perks, overdriveSecondsLeft }: Battle): number => {
  const overdriveBoost = overdriveSecondsLeft > 0 ? 2 : 1
  return WEAPONS[squad.weapon].fireRate * perks.fireRate * (1 + squad.fireRatePercent / 100) * overdriveBoost
}

// ---------- Moving ----------

const countEnemiesInTheWay = ({ squad, enemies }: Battle): number =>
  enemies.filter(({ z }) => z > squad.z && z < squad.z + HOLD_DISTANCE).length

export const moveSquad = (battle: Battle, moveTo: number, seconds: number): void => {
  const { squad } = battle
  const isHoldingGround = countEnemiesInTheWay(battle) > squad.count * 0.25
  const isMarching = battle.phase === BATTLE_PHASES.marching
  const marchSpeed = !isMarching ? 0 : isHoldingGround ? HOLD_SPEED : MARCH_SPEED
  squad.marchSpeed = approach(squad.marchSpeed, marchSpeed, 5, seconds)
  squad.z += squad.marchSpeed * seconds

  const farthestX = ROAD_HALF_WIDTH - findFormationHalfWidth(squad.bodies.length) * 0.6
  const longestSidestep = SIDESTEP_SPEED * seconds
  const xStep = clamp(clamp(moveTo, -farthestX, farthestX) - squad.x, -longestSidestep, longestSidestep)
  squad.x += xStep

  const farthestBodyX = ROAD_HALF_WIDTH - EDGE_MARGIN
  squad.bodies.forEach((body, index) => {
    const slot = findSlot(index, squad.bodies.length)
    const slotX = clamp(squad.x + slot.x, -farthestBodyX, farthestBodyX) - squad.x
    // The ones at the back follow a sidestep a moment later, so the squad sways instead of sliding
    const followRate = 9 + (body.offsetZ / LONGEST_FORMATION) * 4
    body.offsetX = approach(body.offsetX - xStep * 0.35, slotX, followRate, seconds)
    body.offsetZ = approach(body.offsetZ, slot.z, 7, seconds)
    body.ageSeconds += seconds
  })
}
