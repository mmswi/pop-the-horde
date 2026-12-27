// The five places the road runs through. Everything that changes from one to the next is here.
import type { EnemyKindId } from '../battle/enemy-kinds.ts'
import type { BossKindId } from '../battle/level-plan.ts'

export const GROUNDS = { water: 0, dunes: 1, ice: 2, wetCity: 3, lava: 4 } as const
export const SCENERIES = { bay: 'bay', canyon: 'canyon', frost: 'frost', city: 'city', volcano: 'volcano' } as const
export const WEATHERS = { petals: 'petals', dust: 'dust', snow: 'snow', rain: 'rain', embers: 'embers' } as const

export interface World {
  name: string
  boss: { kind: BossKindId; name: string; skin: string }
  sky: { top: string; middle: string; horizon: string; sun: string; stars: number; aurora: number; clouds: number }
  sun: { color: string; strength: number; direction: readonly [number, number, number] }
  fill: { sky: string; ground: string; strength: number }
  reflections: number
  fog: { near: number; far: number }
  ground: { style: (typeof GROUNDS)[keyof typeof GROUNDS]; deep: string; light: string; shine: string }
  road: { surface: string; line: string; curbLight: string; curbDark: string; rail: string; lamp: string; roughness: number; curbGlow: number }
  scenery: (typeof SCENERIES)[keyof typeof SCENERIES]
  weather: { kind: (typeof WEATHERS)[keyof typeof WEATHERS]; color: string }
  enemies: Record<EnemyKindId, string>
  enemyRim: string
}

export const WORLDS: readonly World[] = [
  {
    name: 'Sunset Bay',
    boss: { kind: 'king', name: 'King Gloop', skin: '#ff2f6d' },
    sky: { top: '#3f7fe0', middle: '#ffb38a', horizon: '#ffe0b0', sun: '#fff0c0', stars: 0, aurora: 0, clouds: 0.85 },
    sun: { color: '#ffe2b8', strength: 3.4, direction: [-0.55, 0.78, 0.35] },
    fill: { sky: '#a9d4ff', ground: '#ff9d7a', strength: 1.1 },
    reflections: 0.55,
    fog: { near: 60, far: 190 },
    ground: { style: GROUNDS.water, deep: '#0a6f94', light: '#35c9c4', shine: '#fff1cf' },
    road: { surface: '#8d86a0', line: '#fff6e0', curbLight: '#fff3dd', curbDark: '#ff7a59', rail: '#fff3dd', lamp: '#ffd27a', roughness: 0.82, curbGlow: 0 },
    scenery: SCENERIES.bay,
    weather: { kind: WEATHERS.petals, color: '#ffd9e2' },
    enemies: { gloop: '#ff3b6b', runner: '#ff8a1f', brute: '#a52be0', boomer: '#c8e021' },
    enemyRim: '#ffb3c6',
  },
  {
    name: 'Candy Canyon',
    boss: { kind: 'cactus', name: 'Prickles', skin: '#17b26a' },
    sky: { top: '#5b4bd6', middle: '#ff8fb8', horizon: '#ffd3a1', sun: '#fff2d8', stars: 0.15, aurora: 0, clouds: 0.5 },
    sun: { color: '#ffd9a8', strength: 3.5, direction: [0.6, 0.7, 0.4] },
    fill: { sky: '#e0b8ff', ground: '#ff8a5c', strength: 1.05 },
    reflections: 0.5,
    fog: { near: 55, far: 175 },
    ground: { style: GROUNDS.dunes, deep: '#e0637c', light: '#ffc38f', shine: '#fff0d4' },
    road: { surface: '#a8727c', line: '#ffe9c9', curbLight: '#ffe3c0', curbDark: '#8b3fa8', rail: '#8b3fa8', lamp: '#ffb347', roughness: 0.9, curbGlow: 0 },
    scenery: SCENERIES.canyon,
    weather: { kind: WEATHERS.dust, color: '#ffe6bf' },
    enemies: { gloop: '#86d91c', runner: '#ffd21f', brute: '#2f5fe8', boomer: '#ff4fa0' },
    enemyRim: '#c9fbff',
  },
  {
    name: 'Aurora Pass',
    boss: { kind: 'frost', name: 'Frostbite', skin: '#8a5bff' },
    sky: { top: '#0b1240', middle: '#2a4d9c', horizon: '#8fd0e8', sun: '#dff6ff', stars: 1, aurora: 1, clouds: 0.25 },
    sun: { color: '#cfe6ff', strength: 2.6, direction: [-0.45, 0.8, 0.4] },
    fill: { sky: '#7cc4ff', ground: '#6f86d8', strength: 1.25 },
    reflections: 0.7,
    fog: { near: 50, far: 165 },
    ground: { style: GROUNDS.ice, deep: '#1c4f8f', light: '#cdf1ff', shine: '#ffffff' },
    road: { surface: '#8ea4c8', line: '#ffffff', curbLight: '#ffffff', curbDark: '#3f74d8', rail: '#dff2ff', lamp: '#8ff6ff', roughness: 0.5, curbGlow: 0 },
    scenery: SCENERIES.frost,
    weather: { kind: WEATHERS.snow, color: '#ffffff' },
    enemies: { gloop: '#ff5a4a', runner: '#ffb01f', brute: '#7b3ff2', boomer: '#b6f03a' },
    enemyRim: '#ffd9cf',
  },
  {
    name: 'Neon Heights',
    boss: { kind: 'disco', name: 'DJ Voltage', skin: '#8a2be2' },
    sky: { top: '#080518', middle: '#2b0f5c', horizon: '#c23a9a', sun: '#ff9ae0', stars: 0.5, aurora: 0, clouds: 0.2 },
    sun: { color: '#c9b8ff', strength: 1.9, direction: [0.4, 0.85, 0.35] },
    fill: { sky: '#6a5cff', ground: '#ff3dbb', strength: 1.35 },
    reflections: 0.9,
    fog: { near: 45, far: 170 },
    ground: { style: GROUNDS.wetCity, deep: '#07061a', light: '#2b1a6b', shine: '#ff4fd0' },
    road: { surface: '#2c2a52', line: '#29f0ff', curbLight: '#29f0ff', curbDark: '#ff3dbb', rail: '#3a2f7a', lamp: '#ff6be0', roughness: 0.32, curbGlow: 2.2 },
    scenery: SCENERIES.city,
    weather: { kind: WEATHERS.rain, color: '#9fc4ff' },
    enemies: { gloop: '#ff7a1f', runner: '#ffe23d', brute: '#9dff2e', boomer: '#ff3d7f' },
    enemyRim: '#e8fff4',
  },
  {
    name: 'Magma Core',
    boss: { kind: 'magma', name: 'Magmaw', skin: '#5a2a3a' },
    sky: { top: '#1a0716', middle: '#6e1526', horizon: '#ff7a2f', sun: '#ffd08a', stars: 0, aurora: 0, clouds: 1 },
    sun: { color: '#ffc49a', strength: 2.5, direction: [-0.4, 0.82, 0.4] },
    fill: { sky: '#ff8f6b', ground: '#ff4a1c', strength: 1.2 },
    reflections: 0.5,
    fog: { near: 45, far: 160 },
    ground: { style: GROUNDS.lava, deep: '#2a0d12', light: '#ff5a14', shine: '#ffd23d' },
    road: { surface: '#5e4a56', line: '#ffb35c', curbLight: '#ffb35c', curbDark: '#33202c', rail: '#33202c', lamp: '#ff8a2b', roughness: 0.85, curbGlow: 0 },
    scenery: SCENERIES.volcano,
    weather: { kind: WEATHERS.embers, color: '#ff9a3d' },
    enemies: { gloop: '#a35bff', runner: '#c6ff3d', brute: '#ff3da6', boomer: '#ffe03d' },
    enemyRim: '#dff7ff',
  },
]
