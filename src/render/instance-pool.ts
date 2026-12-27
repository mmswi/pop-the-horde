// Draws many copies of one shape in a single call. Every frame starts empty: whoever draws calls
// clear, place for each copy, then upload.
import type { BufferGeometry, Material } from 'three'
import { DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh } from 'three'

const MATRIX_SIZE = 16

interface Placement {
  x: number
  y: number
  z: number
  scaleX?: number
  scaleY?: number
  scaleZ?: number
  // Radians around the vertical axis
  yaw?: number
  // Radians around the axis that points right, applied before yaw
  pitch?: number
}

export interface InstancePool {
  mesh: InstancedMesh
  clear: () => void
  // Returns the number of the copy, or null when the pool is full
  place: (placement: Placement) => number | null
  // Writes the values of one copy into an extra attribute
  write: (attributeName: string, copy: number, values: readonly number[]) => void
  upload: () => void
}

interface PoolOptions {
  geometry: BufferGeometry
  material: Material | Material[]
  capacity: number
  // Extra attributes and how many numbers each has
  attributes?: Record<string, number>
  castShadow?: boolean
  receiveShadow?: boolean
}

export const createInstancePool = ({
  geometry, material, capacity, attributes = {}, castShadow = false, receiveShadow = false,
}: PoolOptions): InstancePool => {
  const mesh = new InstancedMesh(geometry, material, capacity)
  mesh.instanceMatrix.setUsage(DynamicDrawUsage)
  mesh.castShadow = castShadow
  mesh.receiveShadow = receiveShadow
  // The copies move every frame, so a bounding sphere would always be out of date
  mesh.frustumCulled = false
  mesh.count = 0
  const matrices = mesh.instanceMatrix.array

  const extraAttributes = new Map(
    Object.entries(attributes).map(([name, size]) => {
      const attribute = new InstancedBufferAttribute(new Float32Array(capacity * size), size)
      attribute.setUsage(DynamicDrawUsage)
      geometry.setAttribute(name, attribute)
      return [name, attribute]
    }),
  )
  let copyCount = 0

  const uploadUsedPart = (attribute: InstancedBufferAttribute, valuesPerCopy: number): void => {
    attribute.clearUpdateRanges()
    attribute.addUpdateRange(0, copyCount * valuesPerCopy)
    attribute.needsUpdate = true
  }

  return {
    mesh,
    clear: () => {
      copyCount = 0
    },

    place: ({ x, y, z, scaleX = 1, scaleY = scaleX, scaleZ = scaleX, yaw = 0, pitch = 0 }) => {
      if (copyCount === capacity) return null
      const copy = copyCount
      copyCount += 1
      const start = copy * MATRIX_SIZE
      const cosYaw = Math.cos(yaw)
      const sinYaw = Math.sin(yaw)
      const cosPitch = Math.cos(pitch)
      const sinPitch = Math.sin(pitch)
      matrices[start] = cosYaw * scaleX
      matrices[start + 1] = 0
      matrices[start + 2] = -sinYaw * scaleX
      matrices[start + 3] = 0
      matrices[start + 4] = sinYaw * sinPitch * scaleY
      matrices[start + 5] = cosPitch * scaleY
      matrices[start + 6] = cosYaw * sinPitch * scaleY
      matrices[start + 7] = 0
      matrices[start + 8] = sinYaw * cosPitch * scaleZ
      matrices[start + 9] = -sinPitch * scaleZ
      matrices[start + 10] = cosYaw * cosPitch * scaleZ
      matrices[start + 11] = 0
      matrices[start + 12] = x
      matrices[start + 13] = y
      matrices[start + 14] = z
      matrices[start + 15] = 1
      return copy
    },

    write: (attributeName, copy, values) => {
      const attribute = extraAttributes.get(attributeName)!
      attribute.array.set(values, copy * attribute.itemSize)
    },

    upload: () => {
      mesh.count = copyCount
      if (copyCount === 0) return
      uploadUsedPart(mesh.instanceMatrix, MATRIX_SIZE)
      extraAttributes.forEach((attribute) => uploadUsedPart(attribute, attribute.itemSize))
    },
  }
}
