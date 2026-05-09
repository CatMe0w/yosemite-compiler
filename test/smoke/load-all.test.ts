import { describe, it, expect, beforeAll } from 'vitest'
import { compile, compileScript, ALL_SHIMS } from '../../src/index'
import { setupLuaTest } from '../helpers/lua'

const lua = setupLuaTest()

/**
 * Verify compiled Lua code is syntactically valid.
 *
 * Lua 5.4's load() requires a valid chunk (statements). Bare expressions
 * (literals, identifiers, member access, arithmetic, etc.) are rejected even
 * though they are perfectly valid Lua when used as part of a larger construct
 * (e.g. as a bbmodel keyframe value, assignment RHS, or ternary branch).
 *
 * We use a two-strategy approach where Lua itself does the string manipulation
 * to avoid double-escaping problems:
 *   1. load(code) — works for statements (assignments, loops, function calls)
 *   2. load("local _ = " .. code) — works for bare expressions (single-line only;
 *      multi-line compiled output is always statements)
 */
function loadOk(code: string): boolean {
  return lua.loadOk(code)
}

/** compile and then doString (load + execute). Returns the Lua result. */
function compileAndRun(expressions: string[]): unknown {
  lua.run(compileScript(expressions))
  return null
}

// =============================================================================
// Bulk load() verification — every expression is compiled and its Lua output
// is checked for syntactic validity by Lua's own load() function.
// =============================================================================

interface LoadCase {
  category: string
  expressions: string[]
}

const loadCases: LoadCase[] = [
  // ---- literals ----
  {
    category: 'number literals',
    expressions: ['42', '3.14', '0.5', '.5', '1e5', '2.5e-3', '0'],
  },
  {
    category: 'string literals',
    expressions: ['"hello"', '"line\\nbreak"', '"unicode: 喵"', "''"],
  },
  {
    category: 'boolean / null',
    expressions: ['true', 'false', 'null'],
  },

  // ---- identifiers ----
  {
    category: 'bare identifiers',
    expressions: ['foo', 'bar', 'this_local'],
  },

  // ---- all scope kinds ----
  {
    category: 'query scope (q.* / query.*)',
    expressions: [
      'q.anim_time',
      'q.life_time',
      'q.health',
      'q.max_health',
      'q.is_on_ground',
      'q.is_jumping',
      'q.is_sneaking',
      'q.is_sprinting',
      'q.is_swimming',
      'q.is_in_water',
      'q.is_in_water_or_rain',
      'q.is_on_fire',
      'q.is_first_person',
      'q.is_riding',
      'q.is_eating',
      'q.is_sleeping',
      'q.is_playing_dead',
      'q.is_spectator',
      'q.is_using_item',
      'q.has_rider',
      'q.has_cape',
      'q.ground_speed',
      'q.vertical_speed',
      'q.yaw_speed',
      'q.time_of_day',
      'q.time_stamp',
      'q.moon_phase',
      'q.actor_count',
      'q.player_level',
      'q.equipment_count',
      'q.hurt_time',
      'q.distance_from_camera',
      'q.cardinal_facing_2d',
      'q.modified_distance_moved',
      'q.walk_distance',
      'q.cape_flap_amount',
      'q.head_x_rotation',
      'q.head_y_rotation',
      'q.body_x_rotation',
      'q.body_y_rotation',
      'q.eye_target_x_rotation',
      'q.eye_target_y_rotation',
      'q.all_animations_finished',
      'q.any_animation_finished',
      'q.item_in_use_duration',
      'q.item_max_use_duration',
      'q.item_remaining_use_duration',
      'query.is_on_ground',
      'query.anim_time',
    ],
  },
  {
    category: 'query scope — with arguments',
    expressions: [
      'q.position(0)',
      'q.position(1)',
      'q.position(2)',
      'q.position_delta(0)',
      'q.position_delta(1)',
      'q.position_delta(2)',
      'q.rotation_to_camera(0)',
      'q.rotation_to_camera(1)',
      "q.debug_output('msg', 1, 2, 3)",
      "q.max_durability('mainhand')",
      "q.remaining_durability('mainhand')",
      "q.is_item_name_any('mainhand', 'apple', 'bread')",
      "q.equipped_item_all_tags('mainhand', 'minecraft:tools', 'minecraft:swords')",
      "q.equipped_item_any_tag('mainhand', 'arrows')",
      "q.biome_has_all_tags('forest', 'plains')",
      "q.biome_has_any_tag('ocean', 'river')",
      "q.relative_block_has_all_tags(0, -0.5, 0, 'minecraft:sand', 'minecraft:enderman_holdable')",
      "q.relative_block_has_any_tag(0, -1, 0, 'sand')",
    ],
  },
  {
    category: 'variable scope (v.* / variable.*)',
    expressions: [
      'v.x',
      'v.y',
      'v.scale',
      'variable.jump',
      'variable.counter',
      'v.roaming.x',
      'variable.roaming.flag',
    ],
  },
  {
    category: 'temp scope (t.* / temp.*)',
    expressions: ['t.x', 't.sum', 'temp.y', 't.a'],
  },
  {
    category: 'math scope (math.*)',
    expressions: [
      'math.pi',
      'math.e',
      'math.sin(90)',
      'math.cos(180)',
      'math.asin(1)',
      'math.acos(0)',
      'math.atan(1)',
      'math.atan(1, 0)',
      'math.abs(-5)',
      'math.floor(3.14)',
      'math.ceil(3.14)',
      'math.sqrt(16)',
      'math.exp(1)',
      'math.ln(1)',
      'math.mod(10, 3)',
      'math.pow(2, 3)',
      'math.min(1, 2)',
      'math.max(1, 2)',
      'math.clamp(15, 0, 10)',
      'math.round(3.6)',
      'math.trunc(-3.14)',
      'math.lerp(0, 10, 0.5)',
      'math.lerprotate(0, 180, 0.5)',
      'math.min_angle(400)',
      'math.random(0, 1)',
      'math.random_integer(1, 6)',
      'math.randomi(1, 10)',
      'math.die_roll(2, 1, 6)',
      'math.die_roll_integer(3, 1, 20)',
      'math.roll(2, 1, 6)',
      'math.rolli(3, 1, 20)',
      'math.hermite_blend(0.5)',
      'math.hermite(0.5)',
    ],
  },
  {
    category: 'ysm scope (ysm.*) — core variables',
    expressions: [
      'ysm.has_helmet',
      'ysm.has_chest_plate',
      'ysm.has_leggings',
      'ysm.has_boots',
      'ysm.has_mainhand',
      'ysm.has_offhand',
      'ysm.has_elytra',
      'ysm.is_riptide',
      'ysm.armor_value',
      'ysm.food_level',
      'ysm.head_yaw',
      'ysm.head_pitch',
      'ysm.elytra_rot_x',
      'ysm.elytra_rot_y',
      'ysm.elytra_rot_z',
      'ysm.is_close_eyes',
      'ysm.fps',
      'ysm.person_view',
      'ysm.is_open_air',
      'ysm.eye_in_water',
      'ysm.weather',
      'ysm.dimension_name',
      'ysm.on_ladder',
      'ysm.ladder_facing',
      'ysm.frozen_ticks',
      'ysm.air_supply',
      'ysm.arrow_count',
      'ysm.stinger_count',
      'ysm.is_passenger',
      'ysm.is_sleep',
      'ysm.is_sneak',
      'ysm.attack_damage',
      'ysm.attack_speed',
      'ysm.attack_knockback',
      'ysm.movement_speed',
      'ysm.knockback_resistance',
      'ysm.luck',
      'ysm.block_reach',
      'ysm.entity_reach',
      'ysm.swim_speed',
      'ysm.entity_gravity',
      'ysm.step_height_addition',
      'ysm.nametag_distance',
      'ysm.has_left_shoulder_parrot',
      'ysm.has_right_shoulder_parrot',
      'ysm.left_shoulder_parrot_variant',
      'ysm.right_shoulder_parrot_variant',
      'ysm.is_fishing',
      'ysm.swinging',
      'ysm.swing_time',
      'ysm.swinging_arm',
      'ysm.attack_time',
      'ysm.input_vertical',
      'ysm.input_horizontal',
      'ysm.time_delta',
      'ysm.ground_speed2',
      'ysm.block_light',
      'ysm.sky_light',
      'ysm.mainhand_charged_crossbow',
      'ysm.offhand_charged_crossbow',
      'ysm.in_shield_block_cooldown',
      'ysm.entity_type',
      'ysm.is_player',
      'ysm.is_maid',
      'ysm.hit_target_id',
      'ysm.hit_target_type',
      'ysm.xxa',
      'ysm.yya',
      'ysm.zza',
      'ysm.texture_name',
      'ysm.biome_category',
    ],
  },
  {
    category: 'ysm scope — with arguments',
    expressions: [
      "ysm.particle('flame', 1, 2, 3, 0, 0, 0, 1, 5, 20)",
      "ysm.abs_particle('flame', 1, 2, 3, 0, 0, 0, 1, 5, 20)",
      "ysm.play_sound('id', 'name', true, 1, 1)",
      "ysm.stop_sound('id')",
      "ysm.stop_all_sounds(true)",
      'ysm.sync(1, 2, 3)',
      "ysm.first_order('test', 1, 0.5)",
      "ysm.second_order('test2', 1, 2, 0.7, 1)",
      'ysm.perlin_noise(42, 1, 2, 3)',
      "ysm.relative_block_name(0, -1, 0)",
      "ysm.relative_block_name_any(0, -1, 0, 'sand', 'gravel')",
      "ysm.equipped_enchantment_level('mainhand', 'minecraft:flame')",
      "ysm.effect_level('minecraft:regeneration')",
      "ysm.mod_version('tac')",
      "ysm.bone_rot('LeftLeg').x",
      "ysm.bone_pos('Head').y",
      "ysm.bone_scale('Body').z",
      "ysm.bone_pivot_abs('LeftHand').x",
      "ysm.has_any_curios('head', 'minecraft:diamond', 'minecraft:gold_ingot')",
      'ysm.keyboard(32)',
      'ysm.keyboard(87, 83, 65, 68)',
      'ysm.mouse(0)',
      'ysm.mouse(1)',
    ],
  },
  {
    category: 'ysm scope — projectile stubs',
    expressions: [
      'ysm.in_ground',
      'ysm.on_ground_time',
      'ysm.delta_movement_length',
      'ysm.is_spectral_arrow',
      'ysm.shoot_item_id',
      'ysm.throwable_item',
      'ysm.projectile_owner',
    ],
  },
  {
    category: 'ctrl scope',
    expressions: [
      'ctrl.idle',
      'ctrl.death',
      'ctrl.sleep',
      'ctrl.swim',
      'ctrl.climb',
      'ctrl.climbing',
      'ctrl.ladder_up',
      'ctrl.ladder_down',
      'ctrl.ladder_stillness',
      'ctrl.fly',
      'ctrl.elytra_fly',
      'ctrl.swim_stand',
      'ctrl.attacked',
      'ctrl.jump',
      'ctrl.sneak',
      'ctrl.sneaking',
      'ctrl.run',
      'ctrl.walk',
      'ctrl.playing_extra_animation',
      "ctrl.hold('mainhand', '$minecraft:apple')",
      "ctrl.swing('offhand', '#minecraft:axes')",
      "ctrl.use('offhand', ':eat')",
      "ctrl.armor('head', '$minecraft:iron_helmet')",
      "ctrl.ride('vehicle', '$minecraft:pig')",
      "ctrl.ride('passenger', '$minecraft:pig')",
      "ctrl.set_animation('walk', ctrl.loop)",
      "ctrl.set_animation('run')",
    ],
  },
  {
    category: 'tlm scope',
    expressions: [
      'tlm.is_begging',
      'tlm.is_sitting',
      'tlm.has_backpack',
      'tlm.favorability_point',
      'tlm.favorability_level',
      'tlm.task_id',
      'tlm.schedule',
      'tlm.activity',
      'tlm.is_entity',
      'tlm.is_statue',
    ],
  },

  // ---- operators ----
  {
    category: 'arithmetic operators',
    expressions: [
      '1 + 2',
      '3 - 4',
      '5 * 6',
      '8 / 2',
      '10 % 3',
      '2 ** 3',
      '-x',
      '-(1 + 2)',
    ],
  },
  {
    category: 'comparison operators',
    expressions: [
      'a == b',
      'a != b',
      'a < b',
      'a > b',
      'a <= b',
      'a >= b',
    ],
  },
  {
    category: 'logical operators',
    expressions: ['a && b', 'a || b', '!flag', '!!flag', '!true'],
  },
  {
    category: 'assignment',
    expressions: ['v.x = 1', 'v.x = 42', 'v.x = v.y'],
  },

  // ---- ternary / coalesce ----
  {
    category: 'ternary expressions',
    expressions: [
      'a ? b : c',
      'a ? b : c ? d : e',
      'ysm.is_close_eyes ? 0 : 1',
      'ysm.is_close_eyes ? -1 : 0',
      '(ysm.head_pitch > 0) ? -ysm.head_pitch : 0',
    ],
  },
  {
    category: 'null coalescing',
    expressions: [
      'v.x ?? 1',
      'v.x ?? v.y ?? 0',
      'v.x = v.x ?? 1',
      'variable.jump = variable.jump ?? 1',
      'a ?? b ?? c',
    ],
  },

  // ---- arrays / structs / subscripts ----
  {
    category: 'array and struct literals',
    expressions: [
      '[]',
      '[1, 2, 3]',
      '{}',
      '{ x = 1, y = 2 }',
    ],
  },
  {
    category: 'subscript expressions',
    expressions: [
      'arr[0]',
      'arr[1]',
      'args[0]',
      'args[1]',
      'arr[t.a]',
      'args[t.a]',
    ],
  },

  // ---- member access ----
  {
    category: 'member access / arrow',
    expressions: [
      'a.b.c',
      "ysm.projectile_owner->ysm.equipped_enchantment_level('mainhand', 'minecraft:flame')",
      "ysm.projectile_owner->ysm.entity_type",
    ],
  },

  // ---- function calls ----
  {
    category: 'function calls',
    expressions: [
      'foo(1, 2)',
      'fn.my_func(1, 2)',
      'fn.my_func()',
      'fn.b',
    ],
  },

  // ---- statements ----
  {
    category: 'loop / for_each statements',
    expressions: [
      'loop(5, { v.count = v.count + 1; })',
      'loop(10, { v.x = v.x + 1; })',
      'loop(3, { break; })',
      'loop(3, { continue; })',
      'loop(3, { (x > 5) ? break; })',
      'loop(3, { (x > 5) ? break : continue; })',
      'for_each(v, arr, { v.x = this; })',
      'for_each(v, arr, { t.sum = t.sum + v; })',
      'for_each(item, args, { v.x = v.x + item; })',
      'for_each(arg, args, { t.sum = t.sum + arg; })',
    ],
  },
  {
    category: 'return statements',
    expressions: ['return 42', 'return', 'return v.x + 1'],
  },

  // ---- multi-statement ----
  {
    category: 'multi-statement scripts',
    expressions: [
      't.a = 1; return t.a + args[0]',
      'v.x = 1; v.y = 2; v.z = 3',
      'a = 1; b = 2; c = 3',
    ],
  },

  // ---- complex ----
  {
    category: 'complex / composed expressions',
    expressions: [
      'v.x = math.sin(q.anim_time * 90) * v.scale + 1',
      'math.clamp(ysm.head_yaw, -60, 60)',
      'ysm.head_yaw / 180',
      'ysm.head_pitch / 360',
      'q.is_on_ground ? v.ground : v.air',
      'v.bv = math.cos(q.anim_time * 360) * 3',
    ],
  },

  // ---- edge cases ----
  {
    category: 'edge cases',
    expressions: [
      '(1 + 2) * 3',
      '1 + 2 * 3',
      '2 ** 3 ** 0',
      "ysm.biome_category == 'forest'",
    ],
  },
]

// =============================================================================
// Test: every expression's compiled output must load() in Lua without errors
// =============================================================================

describe('bulk load() verification', () => {
  // load ALL_SHIMS once so all shim-referencing expressions can be checked
  beforeAll(() => {
    expect(loadOk(ALL_SHIMS)).toBe(true)
  })

  it('compiles and loads curated expressions', () => {
    let totalExpressions = 0
    const failures: { category: string; molang: string; error: string }[] = []

    for (const group of loadCases) {
      for (const molang of group.expressions) {
        totalExpressions++
        try {
          const lua = compile(molang)
          if (lua.trim() !== '' && !loadOk(lua)) {
            failures.push({ category: group.category, molang, error: lua.slice(0, 160) })
          }
        } catch (e) {
          failures.push({ category: group.category, molang, error: String(e).slice(0, 160) })
        }
      }
    }

    if (failures.length > 0) {
      const detail = failures
        .slice(0, 20)
        .map(f => `[${f.category}] ${f.molang}\n  ${f.error}`)
        .join('\n')
      throw new Error(`bulk load failures: ${failures.length}/${totalExpressions}\n${detail}`)
    }

    expect(totalExpressions).toBeGreaterThan(0)
    expect(failures).toEqual([])
  })
})

// =============================================================================
// Round-trip execution tests — compile → execute → verify mathematical truth
// =============================================================================

describe('round-trip: math identities', () => {
  beforeAll(() => {
    // Load the full shim environment once
    lua.run(ALL_SHIMS)
  })

  it('math.sin — Molang degrees → Lua radians → correct result', () => {
    compileAndRun(['v.a = math.sin(0)'])
    expect(lua.run('return __var.v.a')).toBeCloseTo(0, 5)

    compileAndRun(['v.a = math.sin(90)'])
    expect(lua.run('return __var.v.a')).toBeCloseTo(1, 5)

    compileAndRun(['v.a = math.sin(180)'])
    expect(lua.run('return __var.v.a')).toBeCloseTo(0, 5)
  })

  it('math.cos — Molang degrees → correct result', () => {
    compileAndRun(['v.a = math.cos(0)'])
    expect(lua.run('return __var.v.a')).toBeCloseTo(1, 5)

    compileAndRun(['v.a = math.cos(90)'])
    expect(lua.run('return __var.v.a')).toBeCloseTo(0, 5)

    compileAndRun(['v.a = math.cos(180)'])
    expect(lua.run('return __var.v.a')).toBeCloseTo(-1, 5)
  })

  it('math.asin → degrees output', () => {
    compileAndRun(['v.a = math.asin(1)'])
    expect(lua.run('return __var.v.a')).toBeCloseTo(90, 5)

    compileAndRun(['v.a = math.asin(0)'])
    expect(lua.run('return __var.v.a')).toBeCloseTo(0, 5)
  })

  it('math.acos → degrees output', () => {
    compileAndRun(['v.a = math.acos(0)'])
    expect(lua.run('return __var.v.a')).toBeCloseTo(90, 5)

    compileAndRun(['v.a = math.acos(1)'])
    expect(lua.run('return __var.v.a')).toBeCloseTo(0, 5)
  })

  it('math.atan → degrees output', () => {
    compileAndRun(['v.a = math.atan(1)'])
    expect(lua.run('return __var.v.a')).toBeCloseTo(45, 5)

    compileAndRun(['v.a = math.atan(0)'])
    expect(lua.run('return __var.v.a')).toBeCloseTo(0, 5)
  })

  it('math.atan2 → math.atan(y, x) 2-arg form → degrees output', () => {
    // atan2 maps to math.atan(y, x) (Lua 5.4 2-arg form), result wrapped in math.deg
    compileAndRun(['v.a = math.atan2(1, 0)'])
    expect(lua.run('return __var.v.a')).toBeCloseTo(90, 5)

    compileAndRun(['v.a = math.atan2(0, 1)'])
    expect(lua.run('return __var.v.a')).toBeCloseTo(0, 5)
  })

  it('math.abs', () => {
    compileAndRun(['v.a = math.abs(-5)'])
    expect(lua.run('return __var.v.a')).toBe(5)

    compileAndRun(['v.a = math.abs(3)'])
    expect(lua.run('return __var.v.a')).toBe(3)

    compileAndRun(['v.a = math.abs(0)'])
    expect(lua.run('return __var.v.a')).toBe(0)
  })

  it('math.floor', () => {
    compileAndRun(['v.a = math.floor(3.14)'])
    expect(lua.run('return __var.v.a')).toBe(3)

    compileAndRun(['v.a = math.floor(-3.14)'])
    expect(lua.run('return __var.v.a')).toBe(-4)
  })

  it('math.ceil', () => {
    compileAndRun(['v.a = math.ceil(3.14)'])
    expect(lua.run('return __var.v.a')).toBe(4)

    compileAndRun(['v.a = math.ceil(-3.14)'])
    expect(lua.run('return __var.v.a')).toBe(-3)
  })

  it('math.sqrt', () => {
    compileAndRun(['v.a = math.sqrt(16)'])
    expect(lua.run('return __var.v.a')).toBe(4)

    compileAndRun(['v.a = math.sqrt(0)'])
    expect(lua.run('return __var.v.a')).toBe(0)

    compileAndRun(['v.a = math.sqrt(2)'])
    expect(lua.run('return __var.v.a') as number).toBeCloseTo(1.4142, 3)
  })

  it('math.ln → math.log', () => {
    compileAndRun(['v.a = math.ln(1)'])
    expect(lua.run('return __var.v.a')).toBeCloseTo(0, 5)

    compileAndRun(['v.a = math.ln(math.e)'])
    expect(lua.run('return __var.v.a')).toBeCloseTo(1, 5)
  })

  it('math.mod → math.fmod', () => {
    compileAndRun(['v.a = math.mod(10, 3)'])
    expect(lua.run('return __var.v.a')).toBeCloseTo(1, 5)

    compileAndRun(['v.a = math.mod(7, 7)'])
    expect(lua.run('return __var.v.a')).toBeCloseTo(0, 5)
  })

  it('math.pow', () => {
    compileAndRun(['v.a = math.pow(2, 3)'])
    expect(lua.run('return __var.v.a')).toBe(8)

    compileAndRun(['v.a = math.pow(9, 0.5)'])
    expect(lua.run('return __var.v.a')).toBeCloseTo(3, 5)

    compileAndRun(['v.a = math.pow(5, 0)'])
    expect(lua.run('return __var.v.a')).toBe(1)
  })

  it('math.min / math.max', () => {
    compileAndRun(['v.a = math.min(1, 2)'])
    expect(lua.run('return __var.v.a')).toBe(1)

    compileAndRun(['v.a = math.max(1, 2)'])
    expect(lua.run('return __var.v.a')).toBe(2)
  })

  it('math.clamp', () => {
    compileAndRun(['v.a = math.clamp(15, 0, 10)'])
    expect(lua.run('return __var.v.a')).toBe(10)

    compileAndRun(['v.a = math.clamp(-5, 0, 10)'])
    expect(lua.run('return __var.v.a')).toBe(0)

    compileAndRun(['v.a = math.clamp(5, 0, 10)'])
    expect(lua.run('return __var.v.a')).toBe(5)
  })

  it('math.round', () => {
    compileAndRun(['v.a = math.round(3.6)'])
    expect(lua.run('return __var.v.a')).toBe(4)

    compileAndRun(['v.a = math.round(3.2)'])
    expect(lua.run('return __var.v.a')).toBe(3)

    compileAndRun(['v.a = math.round(-3.6)'])
    expect(lua.run('return __var.v.a')).toBe(-4)
  })

  it('math.trunc', () => {
    compileAndRun(['v.a = math.trunc(3.14)'])
    expect(lua.run('return __var.v.a')).toBe(3)

    compileAndRun(['v.a = math.trunc(-3.14)'])
    expect(lua.run('return __var.v.a')).toBe(-3) // trunc toward zero

    compileAndRun(['v.a = math.trunc(0)'])
    expect(lua.run('return __var.v.a')).toBe(0)
  })

  it('math.lerp', () => {
    compileAndRun(['v.a = math.lerp(0, 10, 0)'])
    expect(lua.run('return __var.v.a')).toBeCloseTo(0, 5)

    compileAndRun(['v.a = math.lerp(0, 10, 0.5)'])
    expect(lua.run('return __var.v.a')).toBeCloseTo(5, 5)

    compileAndRun(['v.a = math.lerp(0, 10, 1)'])
    expect(lua.run('return __var.v.a')).toBeCloseTo(10, 5)
  })

  it('math.hermite_blend', () => {
    compileAndRun(['v.a = math.hermite_blend(0)'])
    expect(lua.run('return __var.v.a')).toBeCloseTo(0, 5)

    compileAndRun(['v.a = math.hermite_blend(0.5)'])
    expect(lua.run('return __var.v.a')).toBeCloseTo(0.5, 5)

    compileAndRun(['v.a = math.hermite_blend(1)'])
    expect(lua.run('return __var.v.a')).toBeCloseTo(1, 5)
  })

  it('math.pi', () => {
    compileAndRun(['v.a = math.pi'])
    expect(lua.run('return __var.v.a') as number).toBeCloseTo(3.14159, 4)
  })

  it('math.e', () => {
    compileAndRun(['v.a = math.e'])
    expect(lua.run('return __var.v.a') as number).toBeCloseTo(2.71828, 4)
  })

  it('aliases: hermite, roll, rolli, randomi', () => {
    compileAndRun(['v.a = math.hermite(0.5)'])
    expect(lua.run('return __var.v.a') as number).toBeCloseTo(0.5, 5)

    compileAndRun(['v.a = math.randomi(1, 10)'])
    const r = lua.run('return __var.v.a') as number
    expect(r).toBeGreaterThanOrEqual(1)
    expect(r).toBeLessThanOrEqual(10)
    expect(Math.floor(r)).toBe(r) // must be integer

    compileAndRun(['v.a = math.roll(2, 1, 6)'])
    const rollVal = lua.run('return __var.v.a') as number
    expect(rollVal).toBeGreaterThanOrEqual(2)
    expect(rollVal).toBeLessThan(12)

    compileAndRun(['v.a = math.rolli(3, 1, 20)'])
    const rolliVal = lua.run('return __var.v.a') as number
    expect(rolliVal).toBeGreaterThanOrEqual(3)
    expect(rolliVal).toBeLessThanOrEqual(60)
    expect(Math.floor(rolliVal)).toBe(rolliVal)
  })

  it('** exponentiation maps to Lua ^', () => {
    compileAndRun(['v.a = 2 ** 3'])
    expect(lua.run('return __var.v.a')).toBe(8)

    compileAndRun(['v.a = 5 ** 0'])
    expect(lua.run('return __var.v.a')).toBe(1)
  })
})

// =============================================================================
// Round-trip: control flow execution tests
// =============================================================================

describe('round-trip: control flow', () => {
  beforeAll(() => {
    lua.run(ALL_SHIMS)
  })

  it('loop executes correct number of iterations', () => {
    compileAndRun([
      'v.count = 0',
      'loop(5, { v.count = v.count + 1; })',
    ])
    expect(lua.run('return __var.v.count')).toBe(5)
  })

  it('loop with break exits early', () => {
    compileAndRun([
      'v.count = 0',
      'loop(10, { (v.count >= 3) ? break; v.count = v.count + 1; })',
    ])
    expect(lua.run('return __var.v.count')).toBe(3)
  })

  it('loop with continue skips remainder', () => {
    compileAndRun([
      'v.even = 0',
      'v.i = 0',
      'loop(5, { v.i = v.i + 1; (v.i % 2 == 0) ? continue; v.even = v.even + v.i; })',
    ])
    // i=1: even=1; i=2: skip; i=3: even=4; i=4: skip; i=5: even=9
    expect(lua.run('return __var.v.even')).toBe(9)
  })

  it('for_each iterates over array', () => {
    lua.run('__args = {10, 20, 30}')
    compileAndRun([
      't.sum = 0',
      'for_each(v, args, { t.sum = t.sum + v; })',
    ])
    expect(lua.run('return __t.t.sum')).toBe(60)
  })

  it('for_each with this binds loop variable', () => {
    lua.run('arr = {-1, -2, -3}')
    compileAndRun([
      'v.x = 0',
      'for_each(x, arr, { v.x = this; })',
    ])
    // After loop, v.x should be the last element
    expect(lua.run('return __var.v.x')).toBe(-3)
  })

  it('return statement produces correct value', () => {
    compileAndRun(['v.x = 42; t.y = v.x + 1'])
    expect(lua.run('return __var.v.x')).toBe(42)
    expect(lua.run('return __t.t.y')).toBe(43)
  })

  it('ternary evaluates branches correctly', () => {
    compileAndRun(['v.a = 1 ? 10 : 20'])
    expect(lua.run('return __var.v.a')).toBe(10)

    compileAndRun(['v.a = 0 ? 10 : 20'])
    expect(lua.run('return __var.v.a')).toBe(20)

    compileAndRun(['v.a = false ? 10 : 20'])
    expect(lua.run('return __var.v.a')).toBe(20)
  })

  it('coalesce returns left when not nil', () => {
    compileAndRun(['v.x = 1; v.y = v.x ?? 99'])
    expect(lua.run('return __var.v.y')).toBe(1)
  })

  it('coalesce returns right when nil', () => {
    compileAndRun(['v.y = v.nonexistent ?? 99'])
    expect(lua.run('return __var.v.y')).toBe(99)
  })
})

// =============================================================================
// Round-trip: scope mapping verification
// =============================================================================

describe('round-trip: scope mappings', () => {
  beforeAll(() => {
    lua.run(ALL_SHIMS)
  })

  it('query_anim_time returns default 0 when no animation is set', () => {
    compileAndRun(['v.x = q.anim_time'])
    expect(lua.run('return __var.v.x')).toBe(0)
  })

  it('ysm state_continue returns expected constant', () => {
    // Most ysm.* properties in the shim are functions (for per-frame eval),
    // but state_continue/stop/pause/bypass are raw constant values.
    compileAndRun(['v.x = ysm.state_continue'])
    expect(lua.run('return __var.v.x')).toBe(0)
    compileAndRun(['v.x = ysm.state_stop'])
    expect(lua.run('return __var.v.x')).toBe(1)
  })

  it('ctrl.idle returns default true', () => {
    compileAndRun(['v.x = ctrl.idle'])
    expect(lua.run('return __var.v.x')).toBe(true)
  })

  it('variable assignment persists across expressions', () => {
    compileAndRun(['v.x = 42'])
    compileAndRun(['v.y = v.x + 8'])
    expect(lua.run('return __var.v.y')).toBe(50)
  })

  it('temp variables are per-frame (same shim scope)', () => {
    compileAndRun(['t.a = 10'])
    expect(lua.run('return __t.t.a')).toBe(10)
  })

  it('args indexing is 0-based → 1-based Lua', () => {
    lua.run('__args = {100, 200, 300}')
    compileAndRun(['v.x = args[0]'])
    expect(lua.run('return __var.v.x')).toBe(100)

    compileAndRun(['v.x = args[2]'])
    expect(lua.run('return __var.v.x')).toBe(300)
  })

  it('fn.* in statement position produces function call', () => {
    // fn.b generates __fn.b() — this is a call, not a member access
    // The Lua shim would need __fn to be defined, but for load() it's fine
    const lua = compile('fn.b')
    expect(loadOk(lua)).toBe(true)
    expect(lua).toContain('__fn.b()')
  })
})

// =============================================================================
// Known bugs found by this test — documented here until fixed.
// Run with vitest's --reporter=verbose to see these as skipped.
// =============================================================================

describe('fixed bugs — formerly invalid Lua, now correct', () => {
  beforeAll(() => {
    lua.run(ALL_SHIMS)
  })

  it('FIXED: chained assignment a = b = 0', () => {
    // Molang right-associative chained assignment now decomposes to:
    // b = 0; a = b  (innermost-first, target-chaining)
    const out = compile('a = b = 0')
    expect(loadOk(out)).toBe(true)
    expect(out).toBe('b = 0\na = b')
  })

  it('FIXED: ternary with break + fallback value (break : 0)', () => {
    // Molang: (x > 5) ? break : 0
    // Generator output has bare "0" in else branch — not a valid Lua statement.
    const out = compile('loop(3, { (x > 5) ? break : 0; })')
    expect(loadOk(out)).toBe(true)
  })

  it('FIXED: ternary with value + break (0 : break)', () => {
    // Molang: (x > 5) ? 0 : break
    // Generator output has bare "0" in if branch — not a valid Lua statement.
    const out = compile('loop(3, { (x > 5) ? 0 : break; })')
    expect(loadOk(out)).toBe(true)
  })

  it('FIXED: ternary with continue + fallback value', () => {
    // Molang: (x > 5) ? continue : 0
    // Generator output has bare "0" in else branch.
    const out = compile('loop(3, { (x > 5) ? continue : 0; })')
    expect(loadOk(out)).toBe(true)
  })

  it('FIXED: for_each body with bare expression (v)', () => {
    // Molang: for_each(v, arr, { v })
    // Generator output has bare "v" inside for body — not a valid Lua statement.
    // Should generate: local _ = v  (or omit entirely for pure value expressions)
    const out = compile('for_each(v, arr, { v })')
    expect(loadOk(out)).toBe(true)
  })

  it('FIXED: coalesce with assignment fallback', () => {
    // Molang: v.flame_level ?? (v.flame_level = ysm.projectile_owner->...)
    // The compiled output wraps the assignment inside a coalesce expression,
    // but assignment-in-expression-context is invalid Lua.
    const out = compile(
      "v.flame_level ?? (v.flame_level = ysm.projectile_owner->ysm.equipped_enchantment_level('Mainhand', 'minecraft:flame'))",
    )
    expect(loadOk(out)).toBe(true)
  })
})
