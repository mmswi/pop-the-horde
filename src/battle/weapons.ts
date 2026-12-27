interface WeaponSpec {
  label: string
  // Volleys per second of one astronaut
  fireRate: number
  boltsPerVolley: number
  damage: number
  range: number
  speed: number
  // Sideways speed of the outermost bolt of a volley
  spread: number
  // Enemies one bolt goes through before it is spent
  pierce: number
  splashRadius: number
}

export const WEAPONS = {
  blaster: { label: 'Blaster', fireRate: 3.2, boltsPerVolley: 1, damage: 1, range: 27, speed: 42, spread: 0, pierce: 1, splashRadius: 0 },
  scatter: { label: 'Scatter', fireRate: 2.3, boltsPerVolley: 3, damage: 0.72, range: 22, speed: 40, spread: 5, pierce: 1, splashRadius: 0 },
  gatling: { label: 'Gatling', fireRate: 8, boltsPerVolley: 1, damage: 0.68, range: 28, speed: 50, spread: 1.2, pierce: 1, splashRadius: 0 },
  rocket: { label: 'Rockets', fireRate: 1.2, boltsPerVolley: 1, damage: 1.9, range: 30, speed: 32, spread: 0, pierce: 1, splashRadius: 1.35 },
  arc: { label: 'Arc beam', fireRate: 2.4, boltsPerVolley: 1, damage: 1.15, range: 31, speed: 62, spread: 0, pierce: 4, splashRadius: 0 },
} as const satisfies Record<string, WeaponSpec>

export type WeaponId = keyof typeof WEAPONS

// Finding the weapon you already hold makes it stronger instead
export const DAMAGE_GAIN_PER_WEAPON_RANK = 0.35
