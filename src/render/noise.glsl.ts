export const NOISE_GLSL = /* glsl */ `
float hash(vec2 cell) {
  vec3 mixed = fract(vec3(cell.xyx) * 0.1031);
  mixed += dot(mixed, mixed.yzx + 33.33);
  return fract((mixed.x + mixed.y) * mixed.z);
}
float noise(vec2 place) {
  vec2 cell = floor(place);
  vec2 inside = fract(place);
  inside = inside * inside * (3.0 - 2.0 * inside);
  return mix(
    mix(hash(cell), hash(cell + vec2(1.0, 0.0)), inside.x),
    mix(hash(cell + vec2(0.0, 1.0)), hash(cell + vec2(1.0, 1.0)), inside.x),
    inside.y
  );
}
float layeredNoise(vec2 place) {
  float total = 0.0;
  float strength = 0.5;
  for (int layer = 0; layer < 4; layer++) {
    total += noise(place) * strength;
    place = place * 2.03 + 17.7;
    strength *= 0.5;
  }
  return total;
}
// Distance to the nearest cell border: cracks in ice, seams in lava
float cellBorder(vec2 place) {
  vec2 cell = floor(place);
  vec2 inside = fract(place);
  float nearest = 8.0;
  float second = 8.0;
  for (int row = -1; row <= 1; row++) {
    for (int column = -1; column <= 1; column++) {
      vec2 offset = vec2(float(column), float(row));
      vec2 point = offset + vec2(hash(cell + offset), hash(cell + offset + 71.3)) - inside;
      float apart = dot(point, point);
      if (apart < nearest) { second = nearest; nearest = apart; } else if (apart < second) { second = apart; }
    }
  }
  return sqrt(second) - sqrt(nearest);
}
`
