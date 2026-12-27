// The road and everything beside it. The same 72 metres repeat forever: whenever the squad has
// walked that far, the whole set jumps ahead by 72 metres, which cannot be seen.
import type { BufferGeometry, Material } from 'three'
import {
  BoxGeometry, CanvasTexture, CapsuleGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, Group, IcosahedronGeometry, InstancedMesh,
  Matrix4, Euler, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, RepeatWrapping, SphereGeometry, SRGBColorSpace,
  TorusGeometry, Vector3,
} from 'three'
import { ROAD_HALF_WIDTH } from '../battle/road.ts'
import { createRandom, randomBetween } from '../math/random.ts'
import { GROUND_Y } from './ground.ts'
import type { World } from './worlds.ts'
import { SCENERIES } from './worlds.ts'

const PERIOD = 72
// One period behind the squad and three ahead reach past the fog
const PERIODS = [-1, 0, 1, 2, 3] as const
const TEXTURE_METRES = 8
const DECK_WIDTH = ROAD_HALF_WIDTH * 2 + 0.9

type Triple = readonly [number, number, number]

interface Prop {
  at: Triple
  size?: Triple | number
  turn?: Triple
  color?: string
}

interface PropSet {
  shape: BufferGeometry
  material: Material
  props: readonly Prop[]
  castShadow?: boolean
}

const createPropMesh = ({ shape, material, props, castShadow = false }: PropSet): InstancedMesh => {
  const mesh = new InstancedMesh(shape, material, props.length * PERIODS.length)
  const matrix = new Matrix4()
  const paint = new Color()
  PERIODS.forEach((period, periodIndex) =>
    props.forEach(({ at: [x, y, z], size = 1, turn = [0, 0, 0], color }, propIndex) => {
      const copy = periodIndex * props.length + propIndex
      const scale = typeof size === 'number' ? new Vector3(size, size, size) : new Vector3(...size)
      matrix.compose(new Vector3(x, y, z - period * PERIOD), new Quaternion().setFromEuler(new Euler(...turn)), scale)
      mesh.setMatrixAt(copy, matrix)
      mesh.setColorAt(copy, paint.set(color ?? '#ffffff'))
    }),
  )
  mesh.castShadow = castShadow
  mesh.receiveShadow = castShadow
  mesh.frustumCulled = false
  return mesh
}

const repeatAlong = (spacing: number, createProps: (z: number, index: number) => Prop[]): Prop[] =>
  Array.from({ length: Math.round(PERIOD / spacing) }, (_, index) => createProps(-index * spacing, index)).flat()

const onBothSides = (createProp: (side: 1 | -1) => Prop): Prop[] => [createProp(-1), createProp(1)]

const paintGlow = (color: string, strength: number): MeshBasicMaterial =>
  new MeshBasicMaterial({ color: new Color(color).multiplyScalar(strength) })

// ---------- The road ----------

const paintRoadTexture = ({ road }: World): CanvasTexture => {
  const size = 1024
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')!
  const pixelsPerMetreAcross = size / DECK_WIDTH
  const pixelsPerMetreAlong = size / TEXTURE_METRES
  context.fillStyle = road.surface
  context.fillRect(0, 0, size, size)

  const random = createRandom(11)
  for (let speck = 0; speck < 5200; speck++) {
    const isLight = random() < 0.5
    context.fillStyle = isLight ? 'rgb(255 255 255 / 5%)' : 'rgb(20 8 40 / 7%)'
    const speckSize = 1 + random() * 4
    context.fillRect(random() * size, random() * size, speckSize, speckSize)
  }
  for (let slab = 0; slab < 2; slab++) {
    context.fillStyle = 'rgb(20 8 40 / 16%)'
    context.fillRect(0, slab * (size / 2), size, 4)
  }

  const drawLine = (x: number, widthMetres: number, fromMetres: number, lengthMetres: number): void => {
    context.fillRect(
      (x + DECK_WIDTH / 2 - widthMetres / 2) * pixelsPerMetreAcross, fromMetres * pixelsPerMetreAlong,
      widthMetres * pixelsPerMetreAcross, lengthMetres * pixelsPerMetreAlong,
    )
  }
  context.fillStyle = road.line
  context.globalAlpha = 0.85
  for (const x of [-ROAD_HALF_WIDTH + 0.35, ROAD_HALF_WIDTH - 0.35]) drawLine(x, 0.16, 0, TEXTURE_METRES)
  context.globalAlpha = 0.5
  for (const x of [-2, 2]) for (const from of [0.6, 4.6]) drawLine(x, 0.17, from, 2.2)

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.wrapT = RepeatWrapping
  texture.repeat.set(1, (PERIOD * PERIODS.length) / TEXTURE_METRES)
  texture.anisotropy = 8
  return texture
}

const createRoad = (world: World): Group => {
  const { road } = world
  const group = new Group()
  const length = PERIOD * PERIODS.length
  const middleZ = -length / 2 + PERIOD
  const surface = new Mesh(
    new PlaneGeometry(DECK_WIDTH, length).rotateX(-Math.PI / 2),
    new MeshStandardMaterial({ map: paintRoadTexture(world), roughness: road.roughness, metalness: road.curbGlow > 0 ? 0.35 : 0 }),
  )
  surface.position.z = middleZ
  surface.receiveShadow = true
  const deck = new Mesh(new BoxGeometry(DECK_WIDTH + 1.2, 1.3, length), new MeshStandardMaterial({ color: road.rail, roughness: 0.7 }))
  deck.position.set(0, -0.68, middleZ)
  group.add(surface, deck)

  const curbMaterial = road.curbGlow > 0
    ? new MeshBasicMaterial({ color: new Color(1, 1, 1).multiplyScalar(road.curbGlow) })
    : new MeshStandardMaterial({ roughness: 0.45 })
  const railMaterial = new MeshStandardMaterial({ color: road.rail, roughness: 0.4 })
  const edgeX = ROAD_HALF_WIDTH + 0.42
  group.add(
    createPropMesh({
      shape: new BoxGeometry(0.42, 0.34, 2), material: curbMaterial, castShadow: road.curbGlow === 0,
      props: repeatAlong(2, (z, index) =>
        onBothSides((side) => ({ at: [side * edgeX, 0.12, z], color: index % 2 === 0 ? road.curbLight : road.curbDark }))),
    }),
    createPropMesh({
      shape: new CapsuleGeometry(0.09, 0.8, 3, 8), material: railMaterial, castShadow: true,
      props: repeatAlong(4, (z) => onBothSides((side) => ({ at: [side * (edgeX + 0.42), 0.5, z] }))),
    }),
    createPropMesh({
      shape: new BoxGeometry(0.13, 0.13, PERIOD), material: railMaterial, castShadow: true,
      props: onBothSides((side) => ({ at: [side * (edgeX + 0.42), 0.98, -PERIOD / 2 + 2] })),
    }),
  )
  const lampX = edgeX + 0.45
  const lamps = repeatAlong(24, (z) => onBothSides((side) => ({ at: [side * lampX, 0, z - 8] })))
  group.add(
    createPropMesh({
      shape: new CylinderGeometry(0.07, 0.11, 5.4, 8).translate(0, 2.7, 0), material: railMaterial, castShadow: true, props: lamps,
    }),
    createPropMesh({
      shape: new SphereGeometry(0.26, 12, 9).translate(0, 5.55, 0), material: paintGlow(road.lamp, 2.6), props: lamps,
    }),
  )
  return group
}

// ---------- Beside the road ----------

const PLASTER = { roughness: 0.75 } as const

const createBay = (): PropSet[] => {
  const random = createRandom(5)
  const plain = new MeshStandardMaterial({ roughness: 0.5 })
  const towerX = 8.3
  const towerTop = 28
  const cableAt = (z: number): number => {
    // The main cable hangs between towers 72 metres apart
    const share = Math.abs(((((z + PERIOD / 2) % PERIOD) + PERIOD) % PERIOD) - PERIOD / 2) / (PERIOD / 2)
    return 3.4 + (towerTop - 4.4) * share ** 2
  }
  const cablePieces = 24
  const pieceLength = PERIOD / cablePieces
  const islands = Array.from({ length: 7 }, (): Prop => {
    const side = random() < 0.5 ? -1 : 1
    const width = randomBetween(random, 7, 17)
    return { at: [side * randomBetween(random, 42, 120), GROUND_Y - 1, -random() * PERIOD], size: [width, width * 0.55, width], color: random() < 0.5 ? '#3fbf7f' : '#6ed18a' }
  })
  const boats = Array.from({ length: 5 }, (_, index): Prop => ({
    at: [(index % 2 === 0 ? -1 : 1) * randomBetween(random, 20, 46), GROUND_Y + 0.4, -random() * PERIOD], turn: [0, random() * 6, 0], size: 1.5,
  }))
  const balloons = Array.from({ length: 3 }, (_, index): Prop => ({
    at: [(index % 2 === 0 ? -1 : 1) * randomBetween(random, 34, 70), randomBetween(random, 7, 15), -(index / 3) * PERIOD],
    size: 3, color: ['#ff6f61', '#ffd166', '#7ad7f0'][index],
  }))
  return [
    {
      shape: new BoxGeometry(1.5, towerTop + 12, 1.8), material: plain, castShadow: true,
      props: onBothSides((side) => ({ at: [side * towerX, towerTop / 2 - 6, -PERIOD / 2], color: '#fff0dc' })),
    },
    {
      shape: new BoxGeometry(towerX * 2, 1.3, 1.3), material: plain, castShadow: true,
      props: [20, 25.5].map((y): Prop => ({ at: [0, y, -PERIOD / 2], color: '#ff7a59' })),
    },
    {
      shape: new SphereGeometry(0.9, 14, 10), material: paintGlow('#ffcf7a', 2.2),
      props: onBothSides((side) => ({ at: [side * towerX, towerTop + 0.9, -PERIOD / 2] })),
    },
    {
      shape: new CylinderGeometry(0.15, 0.15, 1, 6), material: plain,
      props: Array.from({ length: cablePieces }, (_, index) => {
        const fromZ = -index * pieceLength
        const [fromY, toY] = [cableAt(fromZ), cableAt(fromZ - pieceLength)]
        const slope = Math.atan2(toY - fromY, pieceLength)
        const pieceSize: Triple = [1, Math.hypot(toY - fromY, pieceLength) * 1.03, 1]
        return onBothSides((side) => ({
          at: [side * towerX, (fromY + toY) / 2, fromZ - pieceLength / 2], turn: [-Math.PI / 2 + slope, 0, 0], size: pieceSize, color: '#ff7a59',
        }))
      }).flat(),
    },
    {
      shape: new CylinderGeometry(0.045, 0.045, 1, 5), material: plain,
      props: repeatAlong(4.5, (z) => onBothSides((side) => ({
        at: [side * towerX, cableAt(z) / 2, z], size: [1, cableAt(z), 1], color: '#fff0dc',
      }))),
    },
    { shape: new SphereGeometry(1, 14, 8), material: new MeshStandardMaterial(PLASTER), props: islands },
    {
      shape: new ConeGeometry(1.1, 3.4, 3).translate(0, 2.3, 0), material: new MeshStandardMaterial({ color: '#fffaf0', roughness: 0.8 }), props: boats,
    },
    { shape: new CapsuleGeometry(0.6, 2.2, 3, 8).rotateX(Math.PI / 2), material: new MeshStandardMaterial({ color: '#c4553d' }), props: boats },
    { shape: new SphereGeometry(1, 16, 12).scale(1, 1.15, 1), material: new MeshStandardMaterial({ roughness: 0.35 }), props: balloons },
    { shape: new BoxGeometry(0.34, 0.3, 0.34).translate(0, -1.6, 0), material: new MeshStandardMaterial({ color: '#8a5a3c' }), props: balloons },
  ]
}

const createCanyon = (): PropSet[] => {
  const random = createRandom(23)
  const stone = new MeshStandardMaterial({ roughness: 0.9, flatShading: true })
  const layerColors = ['#c2476f', '#e8697a', '#ff9a7a', '#ffc48f', '#f07f8a']
  const mesas = Array.from({ length: 13 }, (_, index) => {
    const side = index % 2 === 0 ? -1 : 1
    const x = side * randomBetween(random, 19, 74)
    const z = -(index / 13) * PERIOD
    const width = randomBetween(random, 5, 11)
    const layerCount = 4 + Math.floor(random() * 4)
    return Array.from({ length: layerCount }, (_, layer): Prop => ({
      at: [x, GROUND_Y + layer * 4.4 + 2, z], turn: [0, layer * 0.7 + index, 0],
      size: [width * (1 - layer * 0.07) * randomBetween(random, 0.92, 1.08), 4.5, width * (1 - layer * 0.07)],
      color: layerColors[(layer + index) % layerColors.length],
    }))
  }).flat()
  const cactusPlaces = Array.from({ length: 8 }, (_, index): Triple => [
    (index % 2 === 0 ? -1 : 1) * randomBetween(random, 11, 17), GROUND_Y + 3.4, -(index / 8) * PERIOD - 3,
  ])
  const cactus = new MeshStandardMaterial({ color: '#2fae78', roughness: 0.6 })
  return [
    { shape: new CylinderGeometry(0.94, 1, 1, 9), material: stone, props: mesas },
    { shape: new CapsuleGeometry(0.9, 9, 4, 10), material: cactus, props: cactusPlaces.map((at) => ({ at })) },
    {
      shape: new CapsuleGeometry(0.55, 2.6, 4, 8), material: cactus,
      props: cactusPlaces.flatMap(([x, y, z]) => onBothSides((side) => ({ at: [x + side * 1.9, y + 2 + side * 0.6, z] }))),
    },
    {
      shape: new CapsuleGeometry(0.5, 1.2, 4, 8).rotateZ(Math.PI / 2), material: cactus,
      props: cactusPlaces.flatMap(([x, y, z]) => onBothSides((side) => ({ at: [x + side * 1.2, y + 0.8 + side * 0.6, z] }))),
    },
    // A natural arch to run under
    {
      shape: new TorusGeometry(22, 2.7, 7, 18, Math.PI).scale(0.68, 1, 1), material: stone, castShadow: true,
      props: [{ at: [0, -1.5, -PERIOD * 0.62], color: '#e8697a' }, { at: [0, -0.6, -PERIOD * 0.62 - 1.8], size: [1.05, 1.06, 0.9], color: '#ffb48a' }],
    },
    {
      shape: new CylinderGeometry(1.2, 1.7, 12, 8).translate(0, -6.6, 0), material: stone,
      props: repeatAlong(18, (z) => onBothSides((side) => ({ at: [side * 5, 0, z], color: '#c2476f' }))),
    },
  ]
}

const createFrost = (): PropSet[] => {
  const random = createRandom(31)
  const ice = new MeshStandardMaterial({ roughness: 0.12, flatShading: true, emissive: '#1c6fb8', emissiveIntensity: 0.35 })
  const spires = Array.from({ length: 34 }, (_, index): Prop => {
    const side = index % 2 === 0 ? -1 : 1
    const height = randomBetween(random, 12, 38)
    return {
      at: [side * randomBetween(random, 14, 78), GROUND_Y + height * 0.42, -(index / 34) * PERIOD], turn: [randomBetween(random, -0.14, 0.14), random() * 6, side * -0.1],
      size: [height * 0.15, height, height * 0.15], color: ['#a9e4ff', '#d8f5ff', '#7cc0ff'][index % 3],
    }
  })
  const pines = Array.from({ length: 16 }, (_, index): Triple => [
    (index % 2 === 0 ? -1 : 1) * randomBetween(random, 10.5, 24), GROUND_Y, -(index / 16) * PERIOD - 2,
  ])
  const needles = new MeshStandardMaterial({ color: '#2c7f8f', roughness: 0.8 })
  const snow = new MeshStandardMaterial({ color: '#f4fcff', roughness: 0.6 })
  return [
    { shape: new ConeGeometry(1, 1, 5), material: ice, props: spires },
    ...[0, 1, 2].flatMap((tier): PropSet[] => {
      const props = pines.map(([x, y, z]): Prop => ({ at: [x, y + 4.5 + tier * 2.7, z], size: 1 - tier * 0.24 }))
      return [
        { shape: new ConeGeometry(3.4, 4.6, 9), material: needles, props },
        { shape: new ConeGeometry(2.1, 2.8, 9).translate(0, 1.25, 0), material: snow, props },
      ]
    }),
    // Ice gates over the road
    {
      shape: new TorusGeometry(21, 1.3, 5, 11, Math.PI).scale(0.62, 1, 1), material: ice, castShadow: true,
      props: [{ at: [0, -0.5, -PERIOD * 0.5], color: '#bff0ff' }],
    },
    {
      shape: new CylinderGeometry(0.9, 0.5, 13, 6).translate(0, -7, 0), material: ice,
      props: repeatAlong(14.4, (z) => onBothSides((side) => ({ at: [side * 5.2, 0, z], color: '#a9e4ff' }))),
    },
  ]
}

const paintWindows = (): CanvasTexture => {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 256
  const context = canvas.getContext('2d')!
  const random = createRandom(77)
  context.fillStyle = '#05030f'
  context.fillRect(0, 0, 128, 256)
  for (let row = 0; row < 32; row++) {
    for (let column = 0; column < 12; column++) {
      if (random() < 0.52) continue
      context.fillStyle = ['#ffd98a', '#7ae8ff', '#ff8adf', '#c9b0ff'][Math.floor(random() * 4)]
      context.globalAlpha = 0.35 + random() * 0.65
      context.fillRect(column * 10.6 + 2.5, row * 8 + 2, 6, 4.6)
    }
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

const createCity = (): PropSet[] => {
  const random = createRandom(47)
  const windows = paintWindows()
  const tower = new MeshStandardMaterial({ color: '#1a1440', roughness: 0.35, emissive: '#ffffff', emissiveMap: windows, emissiveIntensity: 1.5 })
  const buildings = Array.from({ length: 34 }, (_, index): Prop & { at: Triple; size: Triple } => {
    const side = index % 2 === 0 ? -1 : 1
    const isInFront = index < 16
    const height = isInFront ? randomBetween(random, 18, 42) : randomBetween(random, 40, 80)
    const width = randomBetween(random, 6, 11)
    return {
      at: [side * (isInFront ? randomBetween(random, 17, 28) : randomBetween(random, 34, 80)), GROUND_Y + height / 2, -((index % 17) / 17) * PERIOD],
      size: [width, height, width],
    }
  })
  const roofLights = buildings.map(({ at: [x, y, z], size: [width, height] }, index): Prop => ({
    at: [x, y + height / 2, z], size: [width * 1.03, 0.3, width * 1.03], color: index % 3 === 0 ? '#29f0ff' : index % 3 === 1 ? '#ff3dbb' : '#ffb02e',
  }))
  const cars = Array.from({ length: 14 }, (_, index): Prop => ({
    at: [(index % 2 === 0 ? -1 : 1) * randomBetween(random, 11, 15), randomBetween(random, 5, 17), -(index / 14) * PERIOD],
    color: index % 2 === 0 ? '#ff4a6a' : '#e8fbff',
  }))
  const strongLight = new MeshBasicMaterial({ color: new Color(2.4, 2.4, 2.4) })
  return [
    { shape: new BoxGeometry(1, 1, 1), material: tower, props: buildings },
    { shape: new BoxGeometry(1, 1, 1), material: strongLight, props: roofLights },
    { shape: new CapsuleGeometry(0.16, 1.5, 3, 6).rotateX(Math.PI / 2), material: strongLight, props: cars },
    // Light rings over the road
    {
      shape: new TorusGeometry(19, 0.16, 6, 6), material: strongLight,
      props: [
        { at: [0, 2, -PERIOD * 0.25], size: [0.72, 1, 1], color: '#29f0ff' },
        { at: [0, 2, -PERIOD * 0.75], size: [0.72, 1, 1], color: '#ff3dbb' },
      ],
    },
  ]
}

const createVolcano = (): PropSet[] => {
  const random = createRandom(59)
  const basalt = new MeshStandardMaterial({ roughness: 0.55, flatShading: true })
  const columns = Array.from({ length: 70 }, (_, index): Prop => {
    const side = index % 2 === 0 ? -1 : 1
    const distance = randomBetween(random, 12, 62)
    const height = randomBetween(random, 7, 14) + distance * 0.32
    return {
      at: [side * distance, GROUND_Y + height / 2 - 1, -(index / 70) * PERIOD], turn: [0, random(), 0],
      size: [randomBetween(random, 1.6, 3.2), height, randomBetween(random, 1.6, 3.2)], color: ['#4a2b38', '#38202c', '#5d3442'][index % 3],
    }
  })
  const lavaFalls = Array.from({ length: 6 }, (_, index): Prop => ({
    at: [(index % 2 === 0 ? -1 : 1) * randomBetween(random, 24, 44), GROUND_Y + 8, -(index / 6) * PERIOD - 5], size: [1.6, 20, 0.7],
  }))
  return [
    { shape: new CylinderGeometry(1, 1.05, 1, 6), material: basalt, props: columns },
    { shape: new CapsuleGeometry(0.5, 0.6, 3, 8), material: paintGlow('#ff5a14', 3), props: lavaFalls },
    {
      shape: new ConeGeometry(1, 1, 9, 1, true), material: basalt,
      props: [{ at: [-92, 6, -PERIOD * 0.4], size: [44, 48, 44], color: '#3a1c28' }],
    },
    { shape: new SphereGeometry(5, 12, 8), material: paintGlow('#ff8a2b', 3.4), props: [{ at: [-92, 28, -PERIOD * 0.4] }] },
    // Fangs of rock on both sides of the road
    {
      shape: new ConeGeometry(1.5, 9.5, 6), material: basalt, castShadow: true,
      props: repeatAlong(18, (z) => onBothSides((side) => ({ at: [side * 9.6, 1.5, z - 5], turn: [0, 0, side * 0.32], color: '#4a2b38' }))),
    },
    {
      shape: new IcosahedronGeometry(0.5, 0), material: paintGlow('#ff6a1a', 2.6),
      props: repeatAlong(18, (z) => onBothSides((side) => ({ at: [side * 8.2, 5.8, z - 5] }))),
    },
  ]
}

const SCENERY_BUILDERS = {
  [SCENERIES.bay]: createBay,
  [SCENERIES.canyon]: createCanyon,
  [SCENERIES.frost]: createFrost,
  [SCENERIES.city]: createCity,
  [SCENERIES.volcano]: createVolcano,
} as const

// ---------- The sponsor ----------

const BILLBOARD = { width: 8.4, height: 3.5, x: -11.6, y: 5.6 } as const

const createSponsorBoard = (logo: HTMLImageElement): PropSet[] => {
  const canvas = document.createElement('canvas')
  canvas.width = 1008
  canvas.height = 420
  const context = canvas.getContext('2d')!
  context.fillStyle = '#fff6e6'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.textAlign = 'center'
  context.fillStyle = '#1b1440'
  context.font = '650 50px "Instrument Sans Variable", sans-serif'
  context.fillText('This battle is sponsored by', canvas.width / 2, 96)
  const logoWidth = 690
  context.drawImage(logo, (canvas.width - logoWidth) / 2, 134, logoWidth, (logoWidth * logo.height) / logo.width)
  context.font = '500 42px "Instrument Sans Variable", sans-serif'
  context.fillText('Getting people on the same page', canvas.width / 2, 368)
  const picture = new CanvasTexture(canvas)
  picture.colorSpace = SRGBColorSpace
  picture.anisotropy = 8

  const place: Prop = { at: [BILLBOARD.x, BILLBOARD.y, -PERIOD * 0.86], turn: [0, 0.42, 0] }
  return [
    { shape: new PlaneGeometry(BILLBOARD.width, BILLBOARD.height).translate(0, 0, 0.17), material: new MeshBasicMaterial({ map: picture, side: DoubleSide }), props: [place] },
    { shape: new BoxGeometry(BILLBOARD.width + 0.4, BILLBOARD.height + 0.4, 0.3), material: new MeshStandardMaterial({ color: '#2563eb', roughness: 0.35 }), props: [place] },
    {
      shape: new CylinderGeometry(0.22, 0.22, 16, 8).translate(0, -9.5, -0.1), material: new MeshStandardMaterial({ color: '#1b3276', roughness: 0.5 }),
      props: [place],
    },
  ]
}

// ---------- The entry point ----------

export interface Scenery {
  group: Group
  dress: (world: World) => void
  follow: (squadZ: number) => void
}

export const createScenery = (sponsorLogo: HTMLImageElement): Scenery => {
  const group = new Group()

  const throwAway = (): void => {
    group.traverse((object) => {
      if (!(object instanceof Mesh)) return
      object.geometry.dispose()
      const material: Material = object.material
      if ('map' in material && material.map instanceof CanvasTexture) material.map.dispose()
      material.dispose()
    })
    group.clear()
  }

  return {
    group,
    dress: (world) => {
      throwAway()
      const propSets = [...SCENERY_BUILDERS[world.scenery](), ...createSponsorBoard(sponsorLogo)]
      group.add(createRoad(world), ...propSets.map(createPropMesh))
    },
    follow: (squadZ) => {
      group.position.z = -Math.floor(squadZ / PERIOD) * PERIOD
    },
  }
}
