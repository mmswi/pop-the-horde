interface EnemyKindSpec {
  radius: number
  // Multiplies the health of the level's basic jelly
  healthShare: number
  speed: number
  // Astronauts it takes down before it is spent
  bites: number
  // Neighbours within this distance are hurt when it bursts
  blastRadius: number
}

export const ENEMY_KINDS = {
  gloop: { radius: 0.42, healthShare: 1, speed: 1.9, bites: 1, blastRadius: 0 },
  runner: { radius: 0.36, healthShare: 0.7, speed: 4.4, bites: 1, blastRadius: 0 },
  brute: { radius: 0.95, healthShare: 16, speed: 1.5, bites: 7, blastRadius: 0 },
  boomer: { radius: 0.6, healthShare: 2.5, speed: 1.7, bites: 2, blastRadius: 3 },
} as const satisfies Record<string, EnemyKindSpec>

export type EnemyKindId = keyof typeof ENEMY_KINDS
