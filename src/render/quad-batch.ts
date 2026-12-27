// Many flat pictures that always face the camera, in one draw call. Each has a few vec4 attributes;
// what they mean is up to the shader. Filled from empty every frame, like an instance pool.
import type { ShaderMaterial } from 'three'
import { DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry } from 'three'

export interface QuadBatch {
  mesh: Mesh
  clear: () => void
  // Returns the number of a new quad, or null when there is no room
  add: () => number | null
  write: (attributeIndex: number, quad: number, x: number, y: number, z: number, w: number) => void
  upload: () => void
}

interface QuadBatchOptions {
  material: ShaderMaterial
  capacity: number
  attributeNames: readonly string[]
  renderOrder: number
}

export const createQuadBatch = ({ material, capacity, attributeNames, renderOrder }: QuadBatchOptions): QuadBatch => {
  const geometry = new InstancedBufferGeometry()
  const quadShape = new PlaneGeometry(1, 1)
  geometry.setIndex(quadShape.index)
  geometry.setAttribute('position', quadShape.getAttribute('position'))
  geometry.setAttribute('uv', quadShape.getAttribute('uv'))
  const attributes = attributeNames.map((name) => {
    const attribute = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
    attribute.setUsage(DynamicDrawUsage)
    geometry.setAttribute(name, attribute)
    return attribute
  })
  geometry.instanceCount = 0
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = renderOrder
  let quadCount = 0

  return {
    mesh,
    clear: () => {
      quadCount = 0
    },
    add: () => {
      if (quadCount === capacity) return null
      quadCount += 1
      return quadCount - 1
    },
    write: (attributeIndex, quad, x, y, z, w) => attributes[attributeIndex].setXYZW(quad, x, y, z, w),
    upload: () => {
      geometry.instanceCount = quadCount
      if (quadCount === 0) return
      for (const attribute of attributes) {
        attribute.clearUpdateRanges()
        attribute.addUpdateRange(0, quadCount * 4)
        attribute.needsUpdate = true
      }
    },
  }
}
