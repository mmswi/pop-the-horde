// Numbers and short words that stand in the world. Every letter is a small picture cut from one
// texture, so all the text on the road is a single draw call and a changing number costs nothing.
import type { Mesh } from 'three'
import { CanvasTexture, Color, ShaderMaterial, SRGBColorSpace } from 'three'
import { createQuadBatch } from './quad-batch.ts'

const LETTERS = '0123456789+-×%!. ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const CELL_PIXELS = 128
const COLUMNS = 8
const ROWS = Math.ceil(LETTERS.length / COLUMNS)
const FONT_PIXELS = 88
const MOST_LETTERS = 700
const INK = '#1b1033'
const ATTRIBUTES = { place: 0, letter: 1, tint: 2 } as const

const VERTEX = /* glsl */ `
attribute vec4 place;
attribute vec4 letter;
attribute vec4 tint;
varying vec2 vUv;
varying vec4 vTint;
void main() {
  vUv = (letter.xy + vec2(uv.x, uv.y)) / vec2(${COLUMNS}.0, ${ROWS}.0);
  vTint = tint;
  // Letters stay side by side on the screen, facing the camera
  vec4 inView = viewMatrix * vec4(place.xyz, 1.0);
  inView.xy += vec2(letter.z, 0.0) + position.xy * place.w;
  inView.z += 0.4;
  gl_Position = projectionMatrix * inView;
}
`

const FRAGMENT = /* glsl */ `
uniform sampler2D letters;
varying vec2 vUv;
varying vec4 vTint;
void main() {
  vec4 ink = texture2D(letters, vUv);
  if (ink.a * vTint.a < 0.02) discard;
  gl_FragColor = vec4(ink.rgb * vTint.rgb, ink.a * vTint.a);
}
`

export interface WorldText {
  text: string
  x: number
  y: number
  z: number
  // Height of a letter in metres
  size: number
  color?: Color
  opacity?: number
}

export interface TextRenderer {
  mesh: Mesh
  clear: () => void
  write: (text: WorldText) => void
  upload: () => void
}

const WHITE = new Color('#ffffff')

export const createTextRenderer = (fontFamily: string): TextRenderer => {
  const canvas = document.createElement('canvas')
  canvas.width = CELL_PIXELS * COLUMNS
  canvas.height = CELL_PIXELS * ROWS
  const context = canvas.getContext('2d')!
  context.font = `${FONT_PIXELS}px ${fontFamily}`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.lineJoin = 'round'
  const widths = new Map<string, number>()
  ;[...LETTERS].forEach((letter, index) => {
    const x = ((index % COLUMNS) + 0.5) * CELL_PIXELS
    const y = (Math.floor(index / COLUMNS) + 0.53) * CELL_PIXELS
    context.strokeStyle = INK
    context.lineWidth = 20
    context.strokeText(letter, x, y)
    context.fillStyle = '#ffffff'
    context.fillText(letter, x, y)
    widths.set(letter, letter === ' ' ? 0.25 : (context.measureText(letter).width + 5) / CELL_PIXELS)
  })
  const picture = new CanvasTexture(canvas)
  picture.colorSpace = SRGBColorSpace
  picture.anisotropy = 4

  const batch = createQuadBatch({
    material: new ShaderMaterial({
      uniforms: { letters: { value: picture } }, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false,
    }),
    capacity: MOST_LETTERS,
    attributeNames: Object.keys(ATTRIBUTES),
    renderOrder: 20,
  })

  return {
    mesh: batch.mesh,
    clear: batch.clear,
    upload: batch.upload,
    write: ({ text, x, y, z, size, color = WHITE, opacity = 1 }) => {
      const textWidth = [...text].reduce((sum, letter) => sum + (widths.get(letter) ?? 0), 0)
      let cursor = -textWidth / 2
      for (const letter of text) {
        const width = widths.get(letter)
        const quad = width === undefined ? null : batch.add()
        if (width === undefined || quad === null) continue
        const index = LETTERS.indexOf(letter)
        batch.write(ATTRIBUTES.place, quad, x, y, z, size)
        batch.write(
          ATTRIBUTES.letter, quad, index % COLUMNS, ROWS - 1 - Math.floor(index / COLUMNS), (cursor + width / 2) * size, 0,
        )
        batch.write(ATTRIBUTES.tint, quad, color.r, color.g, color.b, opacity)
        cursor += width
      }
    },
  }
}
