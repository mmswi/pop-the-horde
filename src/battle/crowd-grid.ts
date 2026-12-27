// Finds the enemies near a point without looking at all of them. The road around the squad is cut
// into square metres and each one lists who stands on it.
import type { Enemy } from './battle-state.ts'
import { ROAD_HALF_WIDTH } from './road.ts'

const COLUMNS = ROAD_HALF_WIDTH * 2 + 2
const ROWS = 100
const METRES_BEHIND_SQUAD = 10

export interface CrowdGrid {
  fill: (enemies: readonly Enemy[], squadZ: number) => void
  forEachNear: (x: number, z: number, radius: number, visit: (enemy: Enemy) => void) => void
}

const clampIndex = (index: number, count: number): number => Math.min(count - 1, Math.max(0, index))

export const createCrowdGrid = (): CrowdGrid => {
  const cells: Enemy[][] = Array.from({ length: COLUMNS * ROWS }, () => [])
  let firstZ = 0

  const findColumn = (x: number): number => clampIndex(Math.floor(x + COLUMNS / 2), COLUMNS)
  const findRow = (z: number): number => clampIndex(Math.floor(z - firstZ), ROWS)

  return {
    fill: (enemies, squadZ) => {
      firstZ = squadZ - METRES_BEHIND_SQUAD
      for (const cell of cells) cell.length = 0
      for (const enemy of enemies) cells[findRow(enemy.z) * COLUMNS + findColumn(enemy.x)].push(enemy)
    },

    forEachNear: (x, z, radius, visit) => {
      const lastRow = findRow(z + radius)
      const lastColumn = findColumn(x + radius)
      for (let row = findRow(z - radius); row <= lastRow; row++) {
        for (let column = findColumn(x - radius); column <= lastColumn; column++) {
          for (const enemy of cells[row * COLUMNS + column]) visit(enemy)
        }
      }
    },
  }
}
