struct Params {
  size: u32,
  step: u32,
  seed: u32,
  brush_mode: u32,
  brush: vec4f, // x, y, radius, strength (or the species number when seeding)
  mutation_rate: f32,
  mutation_size: f32,
  light: f32,
  toxin_decay: f32,
  neuron_cost: f32,
  resize_rate: f32,
  first_neurons: u32, // 0 draws a size for each founder
  unused: u32,
}

struct Cell {
  chem: vec4f, // attack.xy, defense.xy
  mem: vec4f,
  energy: f32,
  age: f32,
  alive: u32,
  target_dir: u32,
  generation: u32,
  founder: u32,
  traits: u32, // snorm8: metabolism, tolerance, secretion, reproduction
  tint: u32, // snorm16 x2: genome projection, used as species coordinates
}

const GENOME_WORDS = 78u;
const MAX_NEURONS = 8u;
// A neuron owns its 24 input weights and its 12 output weights, so it can be copied or lost whole.
const NEURON_WORDS = 9u;
const BIASES = 72u;
const STEER = 75u;
const ACTIVE = 77u; // one bit for each neuron in use; the others hold only zeros
// Ancestry marks, written by the page's family tree. No rule reads them.
const DEAD = 0xffffffffu;
const FRESH = 0x80000000u;
const LIT = 0x40000000u;
const MARK_VALUE = 0x3fffffffu;
const WEIGHT_SCALE = 2.0;
const NO_TARGET = 8u;
const LIFESPAN = 300.0;
const MAX_ENERGY = 2.0;
// OFFSETS[7 - d] is the opposite of OFFSETS[d].
const OFFSETS = array<vec2i, 8>(
  vec2i(-1, -1), vec2i(0, -1), vec2i(1, -1), vec2i(-1, 0),
  vec2i(1, 0), vec2i(-1, 1), vec2i(0, 1), vec2i(1, 1),
);

@group(0) @binding(0) var<uniform> P: Params;
@group(0) @binding(1) var<storage, read_write> cells: array<Cell>;
@group(0) @binding(2) var<storage, read_write> next_cells: array<Cell>;
@group(0) @binding(3) var<storage, read_write> field: array<vec4f>; // sugar, waste, toxin, unused
@group(0) @binding(4) var<storage, read_write> next_field: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> genomes: array<u32>;
@group(0) @binding(6) var<storage, read_write> newborn: array<u32>;
@group(0) @binding(7) var<storage, read_write> winner: array<u32>;
@group(0) @binding(8) var<storage, read_write> stats: array<atomic<u32>>;

fn hash(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn hash3(a: u32, b: u32, c: u32) -> u32 { return hash(a ^ hash(b ^ hash(c))); }
fn unit(h: u32) -> f32 { return f32(h >> 8u) / 16777216.0; }

fn at(p: vec2i) -> u32 { return u32(p.y) * P.size + u32(p.x); }
/// Marks live after the last genome, in the same buffers.
fn mark_at(cell: u32) -> u32 { return P.size * P.size * GENOME_WORDS + cell; }
fn inside(p: vec2i) -> bool {
  let half_size = f32(P.size) * 0.5;
  return distance(vec2f(p) + 0.5, vec2f(half_size)) < half_size - 2.0;
}

fn weights(cell: u32, slot: u32) -> vec4f {
  return unpack4x8snorm(genomes[cell * GENOME_WORDS + slot]) * WEIGHT_SCALE;
}

fn neurons_of(cell: u32) -> u32 { return countOneBits(genomes[cell * GENOME_WORDS + ACTIVE]); }

fn edge_over(a: Cell, b: Cell) -> f32 {
  return dot(a.chem.xy, b.chem.zw) - dot(a.chem.zw, b.chem.xy);
}
fn capped(v: vec2f) -> vec2f { return v / max(1.0, length(v)); }

@compute @workgroup_size(8, 8)
fn think(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy);
  let i = at(p);
  var me = cells[i];
  var env = field[i];
  if (me.alive == 0u || !inside(p)) {
    me.alive = 0u;
    next_cells[i] = me;
    next_field[i] = env;
    return;
  }

  let rnd = hash3(i, P.step, P.seed);
  var near_chem = vec4f(0.0);
  var near_mem = vec4f(0.0);
  var crowd = 0.0;
  var best = -1e9;
  var dir = NO_TARGET;
  let steer_a = weights(i, STEER);
  let steer_b = weights(i, STEER + 1u);
  for (var d = 0u; d < 8u; d++) {
    let q = p + OFFSETS[d];
    if (!inside(q)) { continue; }
    let j = at(q);
    let other = cells[j];
    let around = field[j];
    var rivalry = 0.0;
    var empty = 1.0;
    if (other.alive == 1u) {
      near_chem += other.chem;
      near_mem += other.mem;
      crowd += 1.0;
      rivalry = edge_over(me, other);
      empty = 0.0;
    }
    let score = dot(steer_a, vec4f(empty, around.x, around.y, around.z))
      + dot(steer_b.xy, vec2f(rivalry, other.energy * (1.0 - empty)))
      + 2.0 * max(empty, rivalry) + unit(hash(rnd + d));
    if (score > best) { best = score; dir = d; }
  }
  let n = max(crowd, 1.0);

  let inputs = array<vec4f, 6>(
    me.chem, me.mem, near_chem / n, near_mem / n,
    vec4f(env.x, env.y, env.z, me.energy),
    vec4f(1.0, crowd / 8.0, me.age / LIFESPAN, unit(hash(rnd + 9u)) * 2.0 - 1.0),
  );
  var out = array<vec4f, 3>(weights(i, BIASES), weights(i, BIASES + 1u), weights(i, BIASES + 2u));
  let working = genomes[i * GENOME_WORDS + ACTIVE];
  for (var n = 0u; n < MAX_NEURONS; n++) {
    if (((working >> n) & 1u) == 0u) { continue; }
    let first = n * NEURON_WORDS;
    var sum = 0.0;
    for (var k = 0u; k < 6u; k++) { sum += dot(weights(i, first + k), inputs[k]); }
    let signal = tanh(sum);
    for (var k = 0u; k < 3u; k++) { out[k] += weights(i, first + 6u + k) * signal; }
  }
  for (var k = 0u; k < 3u; k++) { out[k] = tanh(out[k]); }

  me.chem = mix(me.chem, out[0], 0.2);
  me.chem = vec4f(capped(me.chem.xy), capped(me.chem.zw));
  me.mem = mix(me.mem, out[1], 0.2);
  let metabolism = out[2].x;
  let tolerance = max(out[2].y, 0.0);
  let secretion = max(out[2].z - 0.3, 0.0);
  let threshold = 0.6 + 0.35 * out[2].w;
  me.traits = pack4x8snorm(vec4f(metabolism, tolerance, secretion, out[2].w));

  // Specialists eat better than generalists; sugar eaters leave waste that others can eat.
  let skill = pow(vec2f(1.0 + metabolism, 1.0 - metabolism) * 0.5, vec2f(1.6));
  let eaten = min(env.xy, 0.09 * skill * env.xy / (env.xy + 0.25));
  env.x -= eaten.x;
  env.y += 0.6 * eaten.x - eaten.y;
  env.z += secretion * 0.003;

  let upkeep = 0.006 + P.neuron_cost * (f32(countOneBits(working)) - 4.0) + 0.003 * dot(me.chem, me.chem) + 0.010 * tolerance + 0.012 * secretion + 0.006 * me.energy;
  let poison = 0.12 * env.z * (1.0 - 0.95 * tolerance);
  me.energy = min(me.energy + eaten.x + eaten.y - upkeep - poison, MAX_ENERGY);
  me.age += 1.0;
  me.target_dir = select(NO_TARGET, dir, me.energy > threshold);

  let old = pow(me.age / LIFESPAN, 6.0) * 0.03;
  if (me.energy <= 0.0 || unit(hash(rnd + 10u)) < old) {
    env.y += max(me.energy, 0.0) * 0.5;
    me.alive = 0u;
    me.energy = 0.0;
    me.target_dir = NO_TARGET;
  }
  next_cells[i] = me;
  next_field[i] = env;
}

@compute @workgroup_size(8, 8)
fn resolve(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy);
  let i = at(p);
  winner[i] = 0u;
  if (!inside(p)) { return; }
  let me = next_cells[i];
  var best = 0.0;
  for (var d = 0u; d < 8u; d++) {
    let q = p + OFFSETS[d];
    if (!inside(q)) { continue; }
    let j = at(q);
    let rival = next_cells[j];
    if (rival.alive == 0u || rival.target_dir != 7u - d) { continue; }
    var force = 1.0 + rival.energy;
    if (me.alive == 1u) {
      force = edge_over(rival, me) + 0.15 * (rival.energy - me.energy) - 0.2;
    }
    if (force > best) { best = force; winner[i] = j + 1u; }
  }
}

/// Position of the nth bit set in `bits`.
fn nth_bit(bits: u32, nth: u32) -> u32 {
  var left = bits;
  for (var k = 0u; k < nth; k++) { left &= left - 1u; }
  return firstTrailingBit(left);
}

struct Resize { working: u32, copied: u32, into: u32 }

/// Rarely, a child is born with one neuron fewer, or with a copy of one of them.
fn resize(working: u32, birth: u32) -> Resize {
  var plan = Resize(working, NO_TARGET, NO_TARGET);
  let r = hash(birth ^ 0x51ed270bu);
  if (unit(r) >= P.resize_rate) { return plan; }
  let count = countOneBits(working);
  let chosen = nth_bit(working, hash(r) % count);
  if ((hash(r + 1u) & 1u) == 0u) {
    if (count > 1u) { plan.working = working & ~(1u << chosen); }
  } else if (count < MAX_NEURONS) {
    plan.copied = chosen;
    plan.into = firstTrailingBit(~working);
    plan.working = working | (1u << plan.into);
  }
  return plan;
}

/// The projection of a genome used as species coordinates. Every neuron counts the same way wherever it sits. Its input
/// weights count in proportion to its output weights, which twins share, so a copied neuron leaves the color as it was.
struct Portrait { senses: vec2f, strength: f32, rest: vec2f, inputs: vec2f, outputs: f32 }
fn paint_gene(portrait: ptr<function, Portrait>, w: u32, k: u32, gene: f32) {
  let in_neuron = w < BIASES;
  let part = w % NEURON_WORDS;
  let h = hash(select(w, part, in_neuron) * 4u + k + 7919u);
  let signed_gene = gene * vec2f(select(-1.0, 1.0, (h & 1u) == 1u), select(-1.0, 1.0, (h & 2u) == 2u));
  if (in_neuron && part < 6u) {
    (*portrait).inputs += signed_gene;
    return;
  }
  (*portrait).rest += signed_gene;
  if (!in_neuron) { return; }
  (*portrait).outputs += abs(gene);
  if (part == NEURON_WORDS - 1u && k == 3u) {
    (*portrait).senses += (*portrait).inputs * (*portrait).outputs;
    (*portrait).strength += (*portrait).outputs;
    (*portrait).inputs = vec2f(0.0);
    (*portrait).outputs = 0.0;
  }
}
fn tint_of(portrait: Portrait) -> u32 {
  let sum = portrait.senses / max(portrait.strength, 0.001) + portrait.rest;
  return pack2x16snorm(clamp(sum / 16.0, vec2f(-1.0), vec2f(1.0)));
}

@compute @workgroup_size(8, 8)
fn commit(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy);
  let i = at(p);
  var me = next_cells[i];
  if (winner[i] == 0u) {
    if (me.alive == 1u && me.target_dir != NO_TARGET) {
      if (winner[at(p + OFFSETS[me.target_dir])] == i + 1u) { me.energy *= 0.5; }
    }
    cells[i] = me;
    return;
  }

  let parent_index = winner[i] - 1u;
  var child = next_cells[parent_index];
  let spoils = select(0.0, me.energy * 0.5, me.alive == 1u);
  child.energy = min(child.energy * 0.5 + spoils, MAX_ENERGY);
  child.age = 0.0;
  child.generation += 1u;
  child.target_dir = NO_TARGET;

  let birth = hash3(i, P.step, P.seed ^ 0x9e3779b9u);
  let plan = resize(genomes[parent_index * GENOME_WORDS + ACTIVE], birth);
  var portrait: Portrait;
  for (var w = 0u; w < ACTIVE; w++) {
    let neuron = w / NEURON_WORDS;
    let part = w % NEURON_WORDS;
    if (neuron < MAX_NEURONS && ((plan.working >> neuron) & 1u) == 0u) {
      newborn[i * GENOME_WORDS + w] = 0u;
      continue;
    }
    let origin = select(w, plan.copied * NEURON_WORDS + part, neuron == plan.into);
    var genes = unpack4x8snorm(genomes[parent_index * GENOME_WORDS + origin]);
    // The twins share the work at first, so the copy alone changes nothing until one of them mutates.
    if (plan.into != NO_TARGET && part >= 6u && (neuron == plan.into || neuron == plan.copied)) { genes *= 0.5; }
    for (var k = 0u; k < 4u; k++) {
      let r = hash(birth + w * 4u + k);
      if (unit(r) < P.mutation_rate) {
        genes[k] = clamp(genes[k] + (unit(hash(r)) * 2.0 - 1.0) * P.mutation_size, -1.0, 1.0);
      }
      paint_gene(&portrait, w, k, genes[k]);
    }
    newborn[i * GENOME_WORDS + w] = pack4x8snorm(genes);
  }
  newborn[i * GENOME_WORDS + ACTIVE] = plan.working;
  newborn[mark_at(i)] = genomes[mark_at(parent_index)];
  child.tint = tint_of(portrait);
  cells[i] = child;
}

@compute @workgroup_size(8, 8)
fn deliver(@builtin(global_invocation_id) id: vec3u) {
  let i = at(vec2i(id.xy));
  if (winner[i] == 0u) { return; }
  for (var w = 0u; w < GENOME_WORDS; w++) {
    genomes[i * GENOME_WORDS + w] = newborn[i * GENOME_WORDS + w];
  }
  genomes[mark_at(i)] = newborn[mark_at(i)];
}

fn value_noise(p: vec2f) -> f32 {
  let c = vec2i(floor(p));
  let f = smoothstep(vec2f(0.0), vec2f(1.0), fract(p));
  let v = vec4f(
    unit(hash3(bitcast<u32>(c.x), bitcast<u32>(c.y), P.seed)),
    unit(hash3(bitcast<u32>(c.x + 1), bitcast<u32>(c.y), P.seed)),
    unit(hash3(bitcast<u32>(c.x), bitcast<u32>(c.y + 1), P.seed)),
    unit(hash3(bitcast<u32>(c.x + 1), bitcast<u32>(c.y + 1), P.seed)),
  );
  return mix(mix(v.x, v.y, f.x), mix(v.z, v.w, f.x), f.y);
}

@compute @workgroup_size(8, 8)
fn diffuse(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy);
  let i = at(p);
  if (!inside(p)) { field[i] = vec4f(0.0); return; }
  let here = next_field[i];
  var flow = vec4f(0.0);
  for (var d = 0u; d < 8u; d++) {
    let q = p + OFFSETS[d];
    if (inside(q)) { flow += next_field[at(q)] - here; }
  }
  var env = here + flow * vec4f(0.04, 0.08, 0.05, 0.0);
  // Fertile patches drift slowly, so no territory stays good forever.
  let drift = f32(P.step) * 0.0004;
  let rich = value_noise(vec2f(p) / f32(P.size) * 7.0 + vec2f(drift, -drift * 0.6));
  let cap = P.light * (0.25 + 1.1 * rich);
  env.x += 0.02 * max(cap - env.x, 0.0);
  env.y *= 0.998;
  env.z *= P.toxin_decay;
  field[i] = env;
}

fn found(i: u32, genome_seed: u32) {
  var portrait: Portrait;
  let neurons = select(P.first_neurons, 1u + hash(genome_seed ^ 0x2545f491u) % MAX_NEURONS, P.first_neurons == 0u);
  genomes[i * GENOME_WORDS + ACTIVE] = (1u << neurons) - 1u;
  for (var w = 0u; w < ACTIVE; w++) {
    if (w >= neurons * NEURON_WORDS && w < BIASES) {
      genomes[i * GENOME_WORDS + w] = 0u;
      continue;
    }
    var genes = vec4f(0.0);
    for (var k = 0u; k < 4u; k++) {
      genes[k] = (unit(hash3(genome_seed, w * 4u + k, 17u)) * 2.0 - 1.0) * 0.6;
      paint_gene(&portrait, w, k, genes[k]);
    }
    genomes[i * GENOME_WORDS + w] = pack4x8snorm(genes);
  }
  genomes[mark_at(i)] = FRESH | (genome_seed & MARK_VALUE);
  var c: Cell;
  c.energy = 0.8;
  c.alive = 1u;
  c.target_dir = NO_TARGET;
  c.founder = genome_seed;
  c.tint = tint_of(portrait);
  cells[i] = c;
}

@compute @workgroup_size(8, 8)
fn paint(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy);
  let i = at(p);
  if (P.brush_mode >= 5u) {
    var empty: Cell;
    cells[i] = empty;
    field[i] = select(vec4f(0.0), vec4f(P.light * 0.6, 0.0, 0.0, 0.0), inside(p));
    if (P.brush_mode == 6u) { return; }
    let block = id.xy / 48u;
    let colony = hash3(block.x, block.y, P.seed);
    let center = vec2f(block * 48u) + 8.0 + 32.0 * vec2f(unit(hash(colony)), unit(hash(colony + 1u)));
    if (inside(p) && distance(vec2f(id.xy), center) < 3.5) { found(i, colony); }
    return;
  }
  let reach = distance(vec2f(p) + 0.5, P.brush.xy) / P.brush.z;
  if (reach > 1.0 || !inside(p)) { return; }
  let amount = P.brush.w * (1.0 - reach * reach);
  switch P.brush_mode {
    case 1u: { field[i].x = min(field[i].x + amount, 3.0); }
    case 2u: { field[i].z = min(field[i].z + amount, 3.0); }
    case 3u: { cells[i].alive = 0u; cells[i].energy = 0.0; }
    case 4u: { found(i, hash(u32(P.brush.w) ^ P.seed)); }
    default: {}
  }
}

@compute @workgroup_size(8, 8)
fn measure(@builtin(global_invocation_id) id: vec3u) {
  let i = at(vec2i(id.xy));
  let c = cells[i];
  if (c.alive == 0u) { return; }
  let traits = unpack4x8snorm(c.traits);
  atomicAdd(&stats[0], 1u);
  atomicAdd(&stats[1], u32(c.energy * 1000.0));
  atomicAdd(&stats[2], u32(max(traits.y, 0.0) * 1000.0));
  atomicAdd(&stats[3], select(0u, 1u, traits.x < 0.0));
  atomicMax(&stats[4], c.generation);
  atomicAdd(&stats[5], (c.generation + 2u) >> 2u);
  let bin = vec2u(clamp((unpack2x16snorm(c.tint) + 1.0) * 12.0, vec2f(0.0), vec2f(23.0)));
  atomicAdd(&stats[8u + bin.y * 24u + bin.x], 1u);
  atomicAdd(&stats[8u + 576u + neurons_of(i) - 1u], 1u);
}

/// Reports who each living cell descends from since the last census, and marks it as the new ancestor.
@compute @workgroup_size(8, 8)
fn census(@builtin(global_invocation_id) id: vec3u) {
  let i = at(vec2i(id.xy));
  let mark = genomes[mark_at(i)];
  winner[i] = select(DEAD, mark & ~LIT, cells[i].alive == 1u);
  genomes[mark_at(i)] = i | (mark & LIT);
}

@compute @workgroup_size(8, 8)
fn light(@builtin(global_invocation_id) id: vec3u) {
  let i = at(vec2i(id.xy));
  let mark = genomes[mark_at(i)] & ~LIT;
  let chosen = (mark & FRESH) == 0u && winner[mark & MARK_VALUE] == 1u;
  genomes[mark_at(i)] = select(mark, mark | LIT, chosen);
}
