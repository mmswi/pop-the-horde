// Characters are built from simple shapes merged into one, so a whole crowd is one draw call. Each
// vertex remembers which limb it belongs to, and the vertex shader swings the limbs: the processor
// only sends a pose of four numbers per character.
import type { BufferGeometry } from 'three'
import { Color, Euler, Float32BufferAttribute, Matrix4, MeshDepthMaterial, MeshStandardMaterial, Quaternion, RGBADepthPacking, Vector3 } from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

export const LIMBS = { body: 0, leftLeg: 1, rightLeg: 2, leftArm: 3, rightArm: 4 } as const
type Limb = (typeof LIMBS)[keyof typeof LIMBS]
type Triple = readonly [number, number, number]

export interface FigurePart {
  shape: BufferGeometry
  // Left out: the part takes the skin color of the material
  color?: string
  at?: Triple
  size?: Triple | number
  turn?: Triple
  limb?: Limb
  // Height of the joint the limb swings around
  jointY?: number
  // Above 0 the part shines by itself
  glow?: number
}

export const buildFigure = (parts: readonly FigurePart[]): BufferGeometry => {
  const shapes = parts.map(({ shape, color, at = [0, 0, 0], size = 1, turn = [0, 0, 0], limb = LIMBS.body, jointY = 0, glow = 0 }) => {
    const painted = shape.index ? shape.clone() : mergeVertices(shape.clone())
    painted.deleteAttribute('uv')
    const scale = typeof size === 'number' ? new Vector3(size, size, size) : new Vector3(...size)
    painted.applyMatrix4(new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), scale))

    const vertexCount = painted.getAttribute('position').count
    const paint = new Color(color ?? '#ffffff')
    const usesSkin = Number(color === undefined)
    const repeat = (values: readonly number[]): number[] => Array.from({ length: vertexCount }, () => values).flat()
    painted.setAttribute('color', new Float32BufferAttribute(repeat([paint.r, paint.g, paint.b]), 3))
    painted.setAttribute('figurePart', new Float32BufferAttribute(repeat([limb, jointY, glow, usesSkin]), 4))
    return painted
  })
  return mergeGeometries(shapes)
}

// pose: where in the stride, how wide the stride is, how white from a hit, how stretched
export const POSE_ATTRIBUTE = { pose: 4 } as const

const POSE_DECLARATIONS = /* glsl */ `
attribute vec4 figurePart;
attribute vec4 pose;
uniform float jelly;
uniform float armLift;
varying vec3 vFigure;
`

const POSE_VERTEX = /* glsl */ `
{
  float limb = figurePart.x;
  float swing = sin(pose.x) * pose.y;
  float angle = 0.0;
  if (limb == 1.0) angle = swing;
  if (limb == 2.0) angle = -swing;
  if (limb == 3.0) angle = -swing * 0.8 - armLift;
  if (limb == 4.0) angle = swing * 0.8 - armLift;
  if (limb > 0.0) {
    vec2 fromJoint = vec2(transformed.y - figurePart.y, transformed.z);
    float cosAngle = cos(angle);
    float sinAngle = sin(angle);
    transformed.y = figurePart.y + fromJoint.x * cosAngle - fromJoint.y * sinAngle;
    transformed.z = fromJoint.x * sinAngle + fromJoint.y * cosAngle;
  }
  float stretch = pose.w + sin(pose.x * 2.0) * pose.y * jelly;
  transformed.y *= 1.0 + stretch;
  transformed.xz *= 1.0 - stretch * 0.5;
  // The top of a jelly arrives a moment after its feet
  transformed.x += cos(pose.x) * pose.y * jelly * transformed.y * 0.6;
  transformed.y += abs(cos(pose.x)) * pose.y * 0.07;
  vFigure = vec3(figurePart.z, figurePart.w, pose.z);
}
`

export interface FigureMaterial {
  material: MeshStandardMaterial
  depthMaterial: MeshDepthMaterial
  uniforms: {
    skin: { value: Color }
    rim: { value: Color }
    jelly: { value: number }
    armLift: { value: number }
  }
}

interface FigureLook {
  skin: string
  rim: string
  roughness: number
  // How much the body wobbles while walking; 0 for something with bones
  jelly: number
}

export const createFigureMaterial = ({ skin, rim, roughness, jelly }: FigureLook): FigureMaterial => {
  const uniforms = {
    skin: { value: new Color(skin) },
    rim: { value: new Color(rim) },
    jelly: { value: jelly },
    armLift: { value: 0 },
  }
  const material = new MeshStandardMaterial({ vertexColors: true, roughness, metalness: 0 })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${POSE_DECLARATIONS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${POSE_VERTEX}`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 skin;\nuniform vec3 rim;\nvarying vec3 vFigure;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, skin, vFigure.y);')
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
        float edge = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.6);
        totalEmissiveRadiance += diffuseColor.rgb * vFigure.x;
        totalEmissiveRadiance += rim * edge * mix(0.12, 0.6, vFigure.y);
        // Characters keep their colour in dark worlds
        totalEmissiveRadiance += diffuseColor.rgb * 0.14;
        totalEmissiveRadiance = mix(totalEmissiveRadiance, vec3(1.15), vFigure.z);
      `)
  }
  // Shadows are drawn with another material, which has to move the limbs too
  const depthMaterial = new MeshDepthMaterial({ depthPacking: RGBADepthPacking })
  depthMaterial.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${POSE_DECLARATIONS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${POSE_VERTEX}`)
  }
  return { material, depthMaterial, uniforms }
}
