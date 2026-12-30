struct View {
  canvas: vec2f,
  center: vec2f, // in cells
  scale: f32, // pixels per cell
  size: f32,
  mode: f32,
  cursor_radius: f32,
  cursor: vec2f,
  marker: vec2f,
  marker_radius: f32,
  lit: u32, // what stays in color: 0 everything, 1 one family, 2 the marked cells
  family: u32,
}
struct Cell {
  chem: vec4f, mem: vec4f,
  energy: f32, age: f32, alive: u32, target_dir: u32,
  generation: u32, founder: u32, traits: u32, tint: u32,
}
// Leaves out what is around the glass, so the page shows behind it.
override SEE_THROUGH: bool = false;

@group(0) @binding(0) var<uniform> V: View;
@group(0) @binding(1) var<storage, read> cells: array<Cell>;
@group(0) @binding(2) var<storage, read> field: array<vec4f>;
@group(0) @binding(3) var<storage, read> genomes: array<u32>;

// The genome layout and the ancestry marks that follow the genomes, as in sim.wgsl.
const GENOME_WORDS = 78u;
const ACTIVE = 77u;
const LIT = 0x40000000u;

@vertex fn vertex(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}

fn oklch(l: f32, c: f32, h: f32) -> vec3f {
  let a = c * cos(h);
  let b = c * sin(h);
  let lms = vec3f(l + 0.3963 * a + 0.2158 * b, l - 0.1056 * a - 0.0639 * b, l - 0.0895 * a - 1.2915 * b);
  let q = lms * lms * lms;
  return max(vec3f(
    dot(q, vec3f(4.0767, -3.3077, 0.2310)),
    dot(q, vec3f(-1.2685, 2.6098, -0.3413)),
    dot(q, vec3f(-0.0042, -0.7034, 1.7076)),
  ), vec3f(0.0));
}

fn cell_at(p: vec2i) -> Cell {
  let q = vec2u(clamp(p, vec2i(0), vec2i(i32(V.size) - 1)));
  return cells[q.y * u32(V.size) + q.x];
}
fn field_at(p: vec2i) -> vec4f {
  let q = vec2u(clamp(p, vec2i(0), vec2i(i32(V.size) - 1)));
  return field[q.y * u32(V.size) + q.x];
}

fn index_of(p: vec2i) -> u32 {
  let q = vec2u(clamp(p, vec2i(0), vec2i(i32(V.size) - 1)));
  return q.y * u32(V.size) + q.x;
}
fn is_lit(c: Cell, p: vec2i) -> bool {
  if (V.lit == 0u) { return true; }
  if (V.lit == 1u) { return c.founder == V.family; }
  let size = u32(V.size);
  return (genomes[size * size * GENOME_WORDS + index_of(p)] & LIT) != 0u;
}

fn pigment(c: Cell, p: vec2i) -> vec3f {
  let color = natural_pigment(c, p);
  if (is_lit(c, p)) { return color; }
  return vec3f(dot(color, vec3f(0.2, 0.7, 0.1))) * 0.16;
}

fn natural_pigment(c: Cell, p: vec2i) -> vec3f {
  let t = unpack2x16snorm(c.tint);
  let traits = unpack4x8snorm(c.traits);
  if (V.mode == 1.0) { // resistance
    let r = max(traits.y, 0.0);
    return oklch(0.38 + 0.42 * r, 0.05 + 0.13 * r, mix(4.6, 1.7, r));
  }
  if (V.mode == 2.0) { // diet
    return oklch(0.68, 0.04 + 0.13 * abs(traits.x), select(4.4, 1.1, traits.x > 0.0));
  }
  if (V.mode == 3.0) { // attack direction and strength
    return oklch(0.35 + 0.4 * length(c.chem.xy), 0.15, atan2(c.chem.y, c.chem.x));
  }
  if (V.mode == 4.0) { // neurons, from 1 to 8
    let share = (f32(countOneBits(genomes[index_of(p) * GENOME_WORDS + ACTIVE])) - 1.0) / 7.0;
    return oklch(mix(0.32, 0.9, share), mix(0.06, 0.13, share), mix(4.3, 2.75, share));
  }
  return oklch(clamp(0.67 + t.y * 0.5, 0.48, 0.88), 0.155, t.x * 11.0 + 0.6);
}

// Growth fronts are full of newborns, so they light up.
fn newborn_glow(c: Cell) -> f32 { return 0.55 * exp(-c.age / 14.0); }

fn close_up(pos: vec2f, background: vec3f) -> vec3f {
  let c = cell_at(vec2i(floor(pos)));
  if (c.alive == 0u) { return background; }
  let from_center = fract(pos) - 0.5;
  let r = length(from_center);
  let pixel = 1.0 / V.scale;
  let body = 1.0 - smoothstep(0.44 - pixel, 0.44 + pixel, r);
  let nucleus = 1.0 - smoothstep(0.13 - pixel, 0.13 + pixel, distance(from_center, vec2f(0.05, 0.03)));
  let wall = smoothstep(0.30, 0.42, r);
  let fill = 0.45 + 0.4 * smoothstep(0.0, 1.0, c.energy) + 0.4 * wall - 0.3 * nucleus + newborn_glow(c);
  return mix(background, pigment(c, vec2i(floor(pos))) * fill, body);
}

@fragment fn fragment(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let pos = (frag.xy - V.canvas * 0.5) / V.scale + V.center;
  let radius = V.size * 0.5;
  let rim = distance(pos, vec2f(radius)) - (radius - 2.0);
  let toward = (pos - vec2f(radius)) / radius;

  var color = vec3f(0.00144, 0.00197, 0.00294);
  var alpha = 1.0;
  if (rim < 0.0) {
    let g = pos - 0.5;
    let base = vec2i(floor(g));
    let close = smoothstep(5.0, 14.0, V.scale);
    let f = smoothstep(vec2f(0.0), vec2f(1.0), fract(g));
    var tissue = vec3f(0.0);
    var cover = 0.0;
    var height = 0.0;
    var slope = vec2f(0.0);
    var mean_tint = vec2f(0.0);
    var spread = 0.0;
    var env = vec4f(0.0);
    for (var k = 0; k < 4; k++) {
      let o = vec2i(k & 1, k >> 1u);
      let c = cell_at(base + o);
      let w = mix(1.0 - f.x, f.x, f32(o.x)) * mix(1.0 - f.y, f.y, f32(o.y));
      env += field_at(base + o) * w;
      if (c.alive == 0u) { continue; }
      let t = unpack2x16snorm(c.tint);
      let young = 0.6 + 0.4 * smoothstep(0.0, 0.9, c.energy);
      tissue += pigment(c, base + o) * (young + newborn_glow(c)) * w;
      cover += w;
      height += c.energy * w;
      slope += c.energy * (vec2f(o) * 2.0 - 1.0) * 0.5;
      mean_tint += t * w;
      spread += dot(t, t) * w;
    }
    let agar = vec3f(0.030, 0.026, 0.018) * (0.5 + 1.2 * env.x) + vec3f(0.012, 0.020, 0.010) * env.y;
    if (cover > 0.0) {
      let variance = max(spread / cover - dot(mean_tint, mean_tint) / (cover * cover), 0.0);
      let membrane = smoothstep(0.002, 0.02, variance) * (1.0 - close);
      let normal = normalize(vec3f(-slope * 0.45 * (1.0 - close), 1.0));
      let light = normalize(vec3f(-0.5, -0.65, 0.75));
      let shade = 0.72 + 0.55 * max(dot(normal, light), 0.0);
      let gloss = pow(max(dot(normal, normalize(light + vec3f(0.0, 0.0, 1.0))), 0.0), 40.0) * 0.05;
      let body = tissue / cover * shade * mix(1.0, 0.55, membrane) + gloss;
      let far = mix(agar, body, smoothstep(0.2, 0.8, cover));
      color = mix(far, close_up(pos, mix(agar, body * 0.22, cover)), close);
    } else {
      color = agar;
    }
    let toxin = 1.0 - exp(-env.z * 1.4);
    let hatch = 0.75 + 0.25 * sin((pos.x + pos.y) * 1.2);
    color = mix(color, vec3f(0.36, 0.06, 0.55) * hatch, toxin * mix(0.55, 0.2, min(cover, 1.0)));
    color *= 1.0 - 0.45 * smoothstep(-26.0, 0.0, rim);
  } else if (rim < 9.0) {
    let glass = sin(rim / 9.0 * 3.14159);
    let glint = pow(max(dot(normalize(toward), normalize(vec2f(-0.6, -0.8))), 0.0), 5.0)
      + 0.5 * pow(max(dot(normalize(toward), normalize(vec2f(0.6, 0.8))), 0.0), 9.0);
    color = vec3f(0.025, 0.030, 0.036) + vec3f(0.30, 0.34, 0.38) * glass * (0.12 + glint);
  } else if (SEE_THROUGH) {
    alpha = 0.0;
  }

  let ring = abs(distance(pos, V.cursor) - V.cursor_radius) * V.scale;
  let ringed = (1.0 - smoothstep(0.6, 1.8, ring)) * step(0.01, V.cursor_radius);
  color = mix(color, vec3f(0.9), ringed);
  alpha = max(alpha, ringed);
  // Light inside dark, so it shows over any color.
  let mark = abs(distance(pos, V.marker) - V.marker_radius) * V.scale;
  let marked = step(0.01, V.marker_radius);
  color = mix(color, vec3f(0.0), (1.0 - smoothstep(2.6, 4.2, mark)) * marked);
  color = mix(color, vec3f(1.0), (1.0 - smoothstep(1.0, 2.2, mark)) * marked);
  return vec4f(pow(color / (1.0 + 0.15 * color), vec3f(1.0 / 2.2)) * alpha, alpha);
}
