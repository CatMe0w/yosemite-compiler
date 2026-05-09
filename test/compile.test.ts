import { describe, it, expect } from 'vitest'
import { compile, compileValue } from '../src/index'
import { LexError } from '../src/lexer'
import { ParseError } from '../src/parser'

// Codegen contract tests assert the public compiler's Lua output shape for
// documented patterns. They do not replace semantic oracle or runtime tests.
describe('codegen contract: public compiler output and diagnostics', () => {
describe('index.ts canonical', () => {
  it('animation expression', () => {
    expect(compile('v.x = math.sin(q.anim_time * 90) * v.scale + 1')).toBe(
      '__var.v.x = math.sin(math.rad(__shim.query_anim_time() * 90)) * __var.v.scale + 1',
    )
  })

  it('normalizes identifiers case-insensitively while preserving strings', () => {
    expect(compile("YSM.Head_Pitch > 0 ? 'UP' : 'down'")).toBe(
      '__shim.ifelse(__shim.head_pitch() > 0, "UP", "down")',
    )
  })
})

describe('doc: intro patterns', () => { // “简介”
  it('conditional negation for hair', () => {
    expect(compile('(ysm.head_pitch > 0) ? -ysm.head_pitch : 0')).toBe(
      '__shim.ifelse(__shim.head_pitch() > 0, -__shim.head_pitch(), 0)',
    )
  })

  it('has_helmet toggle for visibility', () => {
    expect(compile('ysm.has_helmet')).toBe('local _ = __shim.has_helmet()')
  })
})

describe('doc: common molang patterns', () => { // “常用molang集合”
  it('auto blink — eye scale', () => {
    expect(compile('ysm.is_close_eyes ? 0 : 1')).toBe(
      '__shim.ifelse(__shim.is_close_eyes(), 0, 1)',
    )
  })

  it('auto blink — eyebrow position', () => {
    expect(compile('ysm.is_close_eyes ? -1 : 0')).toBe(
      '__shim.ifelse(__shim.is_close_eyes(), -1, 0)',
    )
  })

  it('eye tracking X', () => {
    expect(compile('ysm.head_yaw / 180')).toBe('local _ = __shim.head_yaw() / 180')
  })

  it('eye tracking Y', () => {
    expect(compile('ysm.head_pitch / 360')).toBe('local _ = __shim.head_pitch() / 360')
  })

  it('head lock with clamp', () => {
    expect(compile('math.clamp(ysm.head_yaw, -60, 60)')).toBe(
      '__shim.math_clamp(__shim.head_yaw(), -60, 60)',
    )
  })

  it('chest plate toggle', () => {
    expect(compile('ysm.has_chest_plate')).toBe('local _ = __shim.has_chest_plate()')
  })

  it('leggings toggle', () => {
    expect(compile('ysm.has_leggings')).toBe('local _ = __shim.has_leggings()')
  })

  it('boots toggle', () => {
    expect(compile('ysm.has_boots')).toBe('local _ = __shim.has_boots()')
  })
})

describe('doc: variable patterns', () => { // “变量介绍”
  it('assign query to variable', () => {
    expect(compile('variable.jump = query.is_jumping')).toBe(
      '__var.variable.jump = __shim.query_is_jumping()',
    )
  })

  it('short form assign query to variable', () => {
    expect(compile('v.jump = q.is_jumping')).toBe(
      '__var.v.jump = __shim.query_is_jumping()',
    )
  })

  it('coalesce initialization', () => {
    expect(compile('variable.jump = variable.jump ?? 1')).toBe(
      '__var.variable.jump = (function() local __v = __var.variable.jump; if __v ~= nil then return __v else return 1 end end)()',
    )
  })

  it('short form coalesce initialization', () => {
    expect(compile('v.x = v.x ?? 1')).toBe(
      '__var.v.x = (function() local __v = __var.v.x; if __v ~= nil then return __v else return 1 end end)()',
    )
  })
})

describe('doc: misc molang', () => { // “molang杂项内容”
  it('string comparison', () => {
    expect(compile("ysm.biome_category == 'forest'")).toBe(
      'local _ = __shim.biome_category() == "forest"',
    )
  })

  it('texture name comparison', () => {
    expect(compile("ysm.texture_name == 'blue.png'")).toBe(
      'local _ = __shim.texture_name() == "blue.png"',
    )
  })

  it('debug_output with multiple args', () => {
    expect(compile("q.debug_output('喵', 1, 2, 3)")).toBe(
      '__shim.query_debug_output("喵", 1, 2, 3)',
    )
  })

  it('position with index arg', () => {
    expect(compile('q.position(1)')).toBe('__shim.query_position(1)')
  })

  it('rotation_to_camera with arg', () => {
    expect(compile('q.rotation_to_camera(0)')).toBe('__shim.query_rotation_to_camera(0)')
  })

  it('projectile owner with arrow expression', () => {
    const out = compile(
      "v.flame_level ?? (v.flame_level = ysm.projectile_owner->ysm.equipped_enchantment_level('Mainhand', 'minecraft:flame'))",
    )
    // Assignment in coalesce fallback → IIFE because Lua cannot embed assignment as expression
    expect(out).toBe(
      'local _ = (function() local __v = __var.v.flame_level; if __v ~= nil then return __v else return (function() __var.v.flame_level = __shim.with_entity(__shim.projectile_owner(), function() return __shim.equipped_enchantment_level("Mainhand", "minecraft:flame") end); return __var.v.flame_level end)() end end)()',
    )
  })

  it('equipped_item_all_tags with multiple args', () => {
    expect(
      compile("query.equipped_item_all_tags('Mainhand', 'minecraft:tools', 'minecraft:swords')"),
    ).toBe(
      '__shim.query_equipped_item_all_tags("Mainhand", "minecraft:tools", "minecraft:swords")',
    )
  })

  it('is_item_name_any with multiple args', () => {
    expect(compile("q.is_item_name_any('Mainhand', 'cooked_beef')")).toBe(
      '__shim.query_is_item_name_any("Mainhand", "cooked_beef")',
    )
  })

  it('relative_block_has_all_tags with offset and tags', () => {
    expect(
      compile("q.relative_block_has_all_tags(0, -0.5, 0, 'minecraft:sand', 'minecraft:enderman_holdable')"),
    ).toBe(
      '__shim.query_relative_block_has_all_tags(0, -0.5, 0, "minecraft:sand", "minecraft:enderman_holdable")',
    )
  })

  it('max_durability with slot arg', () => {
    expect(compile("q.max_durability('mainhand')")).toBe(
      '__shim.query_max_durability("mainhand")',
    )
  })

  it('remaining_durability with slot arg', () => {
    expect(compile("q.remaining_durability('mainhand')")).toBe(
      '__shim.query_remaining_durability("mainhand")',
    )
  })

  it('effect_level with potion id', () => {
    expect(compile("ysm.effect_level('minecraft:regeneration')")).toBe(
      '__shim.effect_level("minecraft:regeneration")',
    )
  })

  it('mod_version with mod id', () => {
    expect(compile("ysm.mod_version('tac')")).toBe(
      '__shim.mod_version("tac")',
    )
  })

  it('dimension_name', () => {
    expect(compile('ysm.dimension_name')).toBe('local _ = __shim.dimension_name()')
  })

  it('weather variable', () => {
    expect(compile('ysm.weather')).toBe('local _ = __shim.weather()')
  })

  it('is_open_air boolean', () => {
    expect(compile('ysm.is_open_air')).toBe('local _ = __shim.is_open_air()')
  })

  it('bone_rot with chained member access', () => {
    expect(compile("ysm.bone_rot('LeftLeg').x")).toBe(
      'local _ = __shim.bone_rot("LeftLeg").x',
    )
  })

  it('bone_pos with chained member access', () => {
    expect(compile("ysm.bone_pos('Head').y")).toBe(
      'local _ = __shim.bone_pos("Head").y',
    )
  })

  it('bone_scale with chained member access', () => {
    expect(compile("ysm.bone_scale('Body').z")).toBe(
      'local _ = __shim.bone_scale("Body").z',
    )
  })

  it('bone_pivot_abs with chained member access', () => {
    expect(compile("ysm.bone_pivot_abs('LeftHand').x")).toBe(
      'local _ = __shim.bone_pivot_abs("LeftHand").x',
    )
  })

  it('has_any_curios with multiple item names', () => {
    expect(
      compile("ysm.has_any_curios('head', 'minecraft:diamond', 'minecraft:gold_ingot')"),
    ).toBe(
      '__shim.has_any_curios("head", "minecraft:diamond", "minecraft:gold_ingot")',
    )
  })
})

describe('doc: custom function patterns', () => { // “自定义函数”
  it('multi-statement script', () => {
    expect(compile('t.a = 1; return t.a + args[0]')).toBe(
      '__t.t.a = 1\ndo return __t.t.a + __shim.molang_index(__args, 0) end',
    )
  })

  it('for_each over args (sum)', () => {
    expect(compile('for_each(arg, args, { t.sum = t.sum + arg; })')).toBe([
      'for __i, arg in ipairs(__args) do',
      '  __t.t.sum = __t.t.sum + arg',
      '  ::__continue_1::',
      'end',
      '::__break_1::',
    ].join('\n'))
  })

  it('loop with break (Fibonacci)', () => {
    const out = compile(`
      v.x = 1;
      v.y = 1;
      loop(10, {
        t.x = v.x + v.y;
        v.x = v.y;
        v.y = t.x;
        (v.y > 20) ? break;
      })
    `)
    expect(out).toContain('for __i = 1, 10 do')
    expect(out).toContain('if __shim.truthy(__var.v.y > 20) then')
    expect(out).toContain('goto __break_1')
    expect(out).toContain('::__continue_1::')
    expect(out).toContain('__var.v.x = 1')
    expect(out).toContain('__var.v.y = 1')
  })

  it('loop with continue', () => {
    const out = compile(`
      v.x = 0;
      loop(10, {
        (v.x > 5) ? continue;
        v.x = v.x + 1;
      })
    `)
    expect(out).toContain('goto __continue_1')
    expect(out).toContain('if __shim.truthy(__var.v.x > 5) then')
  })

  it('bare fn.* call (no parens) in statement position', () => {
    expect(compile('fn.b')).toBe('__fn.b()')
  })

  it('equipped_enchantment_level via arrow chain', () => {
    expect(
      compile("ysm.projectile_owner->ysm.equipped_enchantment_level('Mainhand', 'minecraft:flame')"),
    ).toBe(
      '__shim.with_entity(__shim.projectile_owner(), function() return __shim.equipped_enchantment_level("Mainhand", "minecraft:flame") end)',
    )
  })
})

describe('doc: ctrl patterns', () => {
  it('ctrl.hold with slot and item', () => {
    expect(compile("ctrl.hold('mainhand', '$minecraft:apple')")).toBe(
      '__shim.ctrl.hold("mainhand", "$minecraft:apple")',
    )
  })

  it('ctrl.swing with slot and tag', () => {
    expect(compile("ctrl.swing('offhand', '#minecraft:axes')")).toBe(
      '__shim.ctrl.swing("offhand", "#minecraft:axes")',
    )
  })

  it('ctrl.armor with slot and item', () => {
    expect(compile("ctrl.armor('head', '$minecraft:iron_helmet')")).toBe(
      '__shim.ctrl.armor("head", "$minecraft:iron_helmet")',
    )
  })

  it('ctrl.ride with vehicle and entity', () => {
    expect(compile("ctrl.ride('vehicle', '$minecraft:pig')")).toBe(
      '__shim.ctrl.ride("vehicle", "$minecraft:pig")',
    )
  })

  it('ctrl.use with eat category', () => {
    expect(compile("ctrl.use('offhand', ':eat')")).toBe(
      '__shim.ctrl.use("offhand", ":eat")',
    )
  })

  it('ctrl.idle boolean', () => {
    expect(compile('ctrl.idle')).toBe('local _ = __shim.ctrl.idle')
  })

  it('ctrl.set_animation with loop type', () => {
    expect(compile("ctrl.set_animation('walk', ctrl.loop)")).toBe(
      '__shim.ctrl.set_animation("walk", __shim.ctrl.loop)',
    )
  })

  it('ctrl.set_animation without loop type', () => {
    expect(compile("ctrl.set_animation('run')")).toBe(
      '__shim.ctrl.set_animation("run")',
    )
  })
})

describe('doc: tlm patterns', () => {
  it('tlm favorability point', () => {
    expect(compile('tlm.favorability_point')).toBe('local _ = __shim.tlm.favorability_point')
  })

  it('tlm schedule', () => {
    expect(compile('tlm.schedule')).toBe('local _ = __shim.tlm.schedule')
  })

  it('tlm is_begging', () => {
    expect(compile('tlm.is_begging')).toBe('local _ = __shim.tlm.is_begging')
  })
})

describe('doc: ysm audio and particles', () => {
  it('play_sound with all args', () => {
    expect(compile("ysm.play_sound('id', 'name', true, 1, 1)")).toBe(
      '__shim.play_sound("id", "name", true, 1, 1)',
    )
  })

  it('stop_sound', () => {
    expect(compile("ysm.stop_sound('id')")).toBe(
      '__shim.stop_sound("id")',
    )
  })

  it('particle with full 10 args', () => {
    expect(compile("ysm.particle('flame', 1, 2, 3, 0, 0, 0, 1, 5, 20)")).toBe(
      '__shim.particle("flame", 1, 2, 3, 0, 0, 0, 1, 5, 20)',
    )
  })

  it('abs_particle with full 10 args', () => {
    expect(compile("ysm.abs_particle('flame', 1, 2, 3, 0, 0, 0, 1, 5, 20)")).toBe(
      '__shim.abs_particle("flame", 1, 2, 3, 0, 0, 0, 1, 5, 20)',
    )
  })

  it('sync with int args', () => {
    expect(compile('ysm.sync(1, 2, 3)')).toBe('__shim.sync(1, 2, 3)')
  })
})

describe('doc: ysm player state', () => {
  it('swinging with swing_time and swinging_arm', () => {
    expect(compile('ysm.swinging')).toBe('local _ = __shim.swinging()')
    expect(compile('ysm.swing_time')).toBe('local _ = __shim.swing_time()')
    expect(compile('ysm.swinging_arm')).toBe('local _ = __shim.swinging_arm()')
  })

  it('attack_time', () => {
    expect(compile('ysm.attack_time')).toBe('local _ = __shim.attack_time()')
  })

  it('on_ladder and ladder_facing', () => {
    expect(compile('ysm.on_ladder')).toBe('local _ = __shim.on_ladder()')
    expect(compile('ysm.ladder_facing')).toBe('local _ = __shim.ladder_facing()')
  })

  it('input_vertical and input_horizontal', () => {
    expect(compile('ysm.input_vertical')).toBe('local _ = __shim.input_vertical()')
    expect(compile('ysm.input_horizontal')).toBe('local _ = __shim.input_horizontal()')
  })

  it('frozen_ticks and air_supply', () => {
    expect(compile('ysm.frozen_ticks')).toBe('local _ = __shim.frozen_ticks()')
    expect(compile('ysm.air_supply')).toBe('local _ = __shim.air_supply()')
  })

  it('arrow_count and stinger_count', () => {
    expect(compile('ysm.arrow_count')).toBe('local _ = __shim.arrow_count()')
    expect(compile('ysm.stinger_count')).toBe('local _ = __shim.stinger_count()')
  })
})

describe('doc: additional query patterns', () => {
  it('vertical_speed', () => {
    expect(compile('q.vertical_speed')).toBe('local _ = __shim.query_vertical_speed()')
  })

  it('ground_speed', () => {
    expect(compile('q.ground_speed')).toBe('local _ = __shim.query_ground_speed()')
  })

  it('health and max_health', () => {
    expect(compile('q.health')).toBe('local _ = __shim.query_health()')
    expect(compile('q.max_health')).toBe('local _ = __shim.query_max_health()')
  })

  it('player_level', () => {
    expect(compile('q.player_level')).toBe('local _ = __shim.query_player_level()')
  })

  it('time_of_day', () => {
    expect(compile('q.time_of_day')).toBe('local _ = __shim.query_time_of_day()')
  })

  it('moon_phase', () => {
    expect(compile('q.moon_phase')).toBe('local _ = __shim.query_moon_phase()')
  })

  it('is_on_ground and is_jumping', () => {
    expect(compile('q.is_on_ground')).toBe('local _ = __shim.query_is_on_ground()')
    expect(compile('q.is_jumping')).toBe('local _ = __shim.query_is_jumping()')
  })

  it('is_sneaking and is_sprinting', () => {
    expect(compile('q.is_sneaking')).toBe('local _ = __shim.query_is_sneaking()')
    expect(compile('q.is_sprinting')).toBe('local _ = __shim.query_is_sprinting()')
  })

  it('is_swimming and is_in_water', () => {
    expect(compile('q.is_swimming')).toBe('local _ = __shim.query_is_swimming()')
    expect(compile('q.is_in_water')).toBe('local _ = __shim.query_is_in_water()')
  })

  it('is_on_fire and is_first_person', () => {
    expect(compile('q.is_on_fire')).toBe('local _ = __shim.query_is_on_fire()')
    expect(compile('q.is_first_person')).toBe('local _ = __shim.query_is_first_person()')
  })

  it('is_in_water_or_rain', () => {
    expect(compile('q.is_in_water_or_rain')).toBe('local _ = __shim.query_is_in_water_or_rain()')
  })

  it('distance_from_camera', () => {
    expect(compile('q.distance_from_camera')).toBe('local _ = __shim.query_distance_from_camera()')
  })

  it('cape_flap_amount', () => {
    expect(compile('q.cape_flap_amount')).toBe('local _ = __shim.query_cape_flap_amount()')
  })

  it('has_rider and is_riding', () => {
    expect(compile('q.has_rider')).toBe('local _ = __shim.query_has_rider()')
    expect(compile('q.is_riding')).toBe('local _ = __shim.query_is_riding()')
  })

  it('cardinal_facing_2d', () => {
    expect(compile('q.cardinal_facing_2d')).toBe('local _ = __shim.query_cardinal_facing_2d()')
  })

  it('equipment_count', () => {
    expect(compile('q.equipment_count')).toBe('local _ = __shim.query_equipment_count()')
  })
})

describe('compile error handling', () => {
  it('empty input returns empty string', () => {
    expect(compile('')).toBe('')
  })

  it('whitespace only returns empty string', () => {
    expect(compile('  \t\n  ')).toBe('')
  })

  it('unknown character throws LexError', () => {
    expect(() => compile('@')).toThrow(LexError)
  })

  it('ternary without : returns ifelse with 0 fallback (Bedrock-style)', () => {
    expect(compile('a ? b')).toBe('__shim.ifelse(a, b, 0)')
  })

  it('syntax error throws ParseError', () => {
    expect(() => compile('a ?')).toThrow(ParseError)
  })

  it('unterminated string throws LexError', () => {
    expect(() => compile('"unclosed')).toThrow(LexError)
  })
})

describe('doc: ysm uncovered patterns', () => {
  it('equipment booleans', () => {
    expect(compile('ysm.has_mainhand')).toBe('local _ = __shim.has_mainhand()')
    expect(compile('ysm.has_offhand')).toBe('local _ = __shim.has_offhand()')
    expect(compile('ysm.has_elytra')).toBe('local _ = __shim.has_elytra()')
    expect(compile('ysm.is_riptide')).toBe('local _ = __shim.is_riptide()')
  })

  it('armor_value and food_level', () => {
    expect(compile('ysm.armor_value')).toBe('local _ = __shim.armor_value()')
    expect(compile('ysm.food_level')).toBe('local _ = __shim.food_level()')
  })

  it('elytra rotations', () => {
    expect(compile('ysm.elytra_rot_x')).toBe('local _ = __shim.elytra_rot_x()')
    expect(compile('ysm.elytra_rot_y')).toBe('local _ = __shim.elytra_rot_y()')
    expect(compile('ysm.elytra_rot_z')).toBe('local _ = __shim.elytra_rot_z()')
  })

  it('person_view', () => {
    expect(compile('ysm.person_view')).toBe('local _ = __shim.person_view()')
  })

  it('fps and eye state', () => {
    expect(compile('ysm.fps')).toBe('local _ = __shim.fps()')
    expect(compile('ysm.eye_in_water')).toBe('local _ = __shim.eye_in_water()')
  })

  it('block_light and sky_light', () => {
    expect(compile('ysm.block_light')).toBe('local _ = __shim.block_light()')
    expect(compile('ysm.sky_light')).toBe('local _ = __shim.sky_light()')
  })

  it('shoulder parrots', () => {
    expect(compile('ysm.has_left_shoulder_parrot')).toBe('local _ = __shim.has_left_shoulder_parrot()')
    expect(compile('ysm.has_right_shoulder_parrot')).toBe('local _ = __shim.has_right_shoulder_parrot()')
    expect(compile('ysm.left_shoulder_parrot_variant')).toBe('local _ = __shim.left_shoulder_parrot_variant()')
    expect(compile('ysm.right_shoulder_parrot_variant')).toBe('local _ = __shim.right_shoulder_parrot_variant()')
  })

  it('entity attributes', () => {
    expect(compile('ysm.attack_damage')).toBe('local _ = __shim.attack_damage()')
    expect(compile('ysm.attack_speed')).toBe('local _ = __shim.attack_speed()')
    expect(compile('ysm.movement_speed')).toBe('local _ = __shim.movement_speed()')
    expect(compile('ysm.knockback_resistance')).toBe('local _ = __shim.knockback_resistance()')
    expect(compile('ysm.luck')).toBe('local _ = __shim.luck()')
  })

  it('relative_block_name', () => {
    expect(compile("ysm.relative_block_name(0, -1, 0)")).toBe(
      '__shim.relative_block_name(0, -1, 0)',
    )
  })

  it('relative_block_name_any', () => {
    expect(compile("ysm.relative_block_name_any(0, -1, 0, 'sand', 'gravel')")).toBe(
      '__shim.relative_block_name_any(0, -1, 0, "sand", "gravel")',
    )
  })

  it('stop_all_sounds', () => {
    expect(compile("ysm.stop_all_sounds(true)")).toBe('__shim.stop_all_sounds(true)')
  })

  it('time_delta', () => {
    expect(compile('ysm.time_delta')).toBe('local _ = __shim.time_delta()')
  })

  it('perlin_noise', () => {
    expect(compile('ysm.perlin_noise(42, 1, 2, 3)')).toBe('__shim.perlin_noise(42, 1, 2, 3)')
  })

  it('ground_speed2', () => {
    expect(compile('ysm.ground_speed2')).toBe('local _ = __shim.ground_speed2()')
  })

  it('hit_target', () => {
    expect(compile('ysm.hit_target_id')).toBe('local _ = __shim.hit_target_id()')
    expect(compile('ysm.hit_target_type')).toBe('local _ = __shim.hit_target_type()')
  })

  it('charged crossbow', () => {
    expect(compile('ysm.mainhand_charged_crossbow')).toBe('local _ = __shim.mainhand_charged_crossbow()')
    expect(compile('ysm.offhand_charged_crossbow')).toBe('local _ = __shim.offhand_charged_crossbow()')
  })

  it('is_fishing', () => {
    expect(compile('ysm.is_fishing')).toBe('local _ = __shim.is_fishing()')
  })

  it('entity_type helpers', () => {
    expect(compile('ysm.entity_type')).toBe('local _ = __shim.entity_type()')
    expect(compile('ysm.is_player')).toBe('local _ = __shim.is_player()')
    expect(compile('ysm.is_maid')).toBe('local _ = __shim.is_maid()')
  })

  it('aliases (ysm -> query equivalents)', () => {
    expect(compile('ysm.is_passenger')).toBe('local _ = __shim.is_passenger()')
    expect(compile('ysm.is_sleep')).toBe('local _ = __shim.is_sleep()')
    expect(compile('ysm.is_sneak')).toBe('local _ = __shim.is_sneak()')
  })

  it('in_shield_block_cooldown', () => {
    expect(compile('ysm.in_shield_block_cooldown')).toBe('local _ = __shim.in_shield_block_cooldown()')
  })

  it('first_order and second_order', () => {
    expect(compile('ysm.first_order("test", 1, 0.5)')).toBe(
      '__shim.first_order("test", 1, 0.5)',
    )
    expect(compile('ysm.second_order("test2", 1, 2, 0.7, 1)')).toBe(
      '__shim.second_order("test2", 1, 2, 0.7, 1)',
    )
  })

  it('mouse and keyboard', () => {
    expect(compile('ysm.mouse(0)')).toBe('__shim.mouse(0)')
    expect(compile('ysm.mouse(1)')).toBe('__shim.mouse(1)')
    expect(compile('ysm.keyboard(32)')).toBe('__shim.keyboard(32)')
    expect(compile('ysm.keyboard(87, 83, 65, 68)')).toBe('__shim.keyboard(87, 83, 65, 68)')
  })

  it('xxa yya zza', () => {
    expect(compile('ysm.xxa')).toBe('local _ = __shim.xxa()')
    expect(compile('ysm.yya')).toBe('local _ = __shim.yya()')
    expect(compile('ysm.zza')).toBe('local _ = __shim.zza()')
  })

  it('projectile stubs', () => {
    expect(compile('ysm.in_ground')).toBe('local _ = __shim.in_ground()')
    expect(compile('ysm.on_ground_time')).toBe('local _ = __shim.on_ground_time()')
    expect(compile('ysm.delta_movement_length')).toBe('local _ = __shim.delta_movement_length()')
    expect(compile('ysm.is_spectral_arrow')).toBe('local _ = __shim.is_spectral_arrow()')
    expect(compile('ysm.shoot_item_id')).toBe('local _ = __shim.shoot_item_id()')
  })
})

describe('doc: query uncovered patterns', () => {
  it('position with args', () => {
    expect(compile('q.position(0)')).toBe('__shim.query_position(0)')
    expect(compile('q.position(1)')).toBe('__shim.query_position(1)')
    expect(compile('q.position(2)')).toBe('__shim.query_position(2)')
  })

  it('position_delta', () => {
    expect(compile('q.position_delta(0)')).toBe('__shim.query_position_delta(0)')
  })

  it('time_stamp', () => {
    expect(compile('q.time_stamp')).toBe('local _ = __shim.query_time_stamp()')
  })

  it('head and body rotations', () => {
    expect(compile('q.head_x_rotation')).toBe('local _ = __shim.query_head_x_rotation()')
    expect(compile('q.body_y_rotation')).toBe('local _ = __shim.query_body_y_rotation()')
  })

  it('eye_target_rotation', () => {
    expect(compile('q.eye_target_x_rotation')).toBe('local _ = __shim.query_eye_target_x_rotation()')
    expect(compile('q.eye_target_y_rotation')).toBe('local _ = __shim.query_eye_target_y_rotation()')
  })

  it('yaw_speed', () => {
    expect(compile('q.yaw_speed')).toBe('local _ = __shim.query_yaw_speed()')
  })

  it('actor_count', () => {
    expect(compile('q.actor_count')).toBe('local _ = __shim.query_actor_count()')
  })

  it('animation finished queries', () => {
    expect(compile('q.all_animations_finished')).toBe('local _ = __shim.query_all_animations_finished()')
    expect(compile('q.any_animation_finished')).toBe('local _ = __shim.query_any_animation_finished()')
  })

  it('player state queries', () => {
    expect(compile('q.is_playing_dead')).toBe('local _ = __shim.query_is_playing_dead()')
    expect(compile('q.is_using_item')).toBe('local _ = __shim.query_is_using_item()')
    expect(compile('q.hurt_time')).toBe('local _ = __shim.query_hurt_time()')
    expect(compile('q.is_spectator')).toBe('local _ = __shim.query_is_spectator()')
  })

  it('movement stats', () => {
    expect(compile('q.modified_distance_moved')).toBe('local _ = __shim.query_modified_distance_moved()')
    expect(compile('q.walk_distance')).toBe('local _ = __shim.query_walk_distance()')
  })

  it('has_cape', () => {
    expect(compile('q.has_cape')).toBe('local _ = __shim.query_has_cape()')
  })

  it('item usage timers', () => {
    expect(compile('q.item_in_use_duration')).toBe('local _ = __shim.query_item_in_use_duration()')
    expect(compile('q.item_max_use_duration')).toBe('local _ = __shim.query_item_max_use_duration()')
    expect(compile('q.item_remaining_use_duration')).toBe('local _ = __shim.query_item_remaining_use_duration()')
  })

  it('biome tag queries', () => {
    expect(compile("q.biome_has_all_tags('forest', 'plains')")).toBe(
      '__shim.query_biome_has_all_tags("forest", "plains")',
    )
    expect(compile("q.biome_has_any_tag('ocean', 'river')")).toBe(
      '__shim.query_biome_has_any_tag("ocean", "river")',
    )
  })

  it('equipped_item_any_tag', () => {
    expect(compile("q.equipped_item_any_tag('mainhand', 'arrows', 'projectiles')")).toBe(
      '__shim.query_equipped_item_any_tag("mainhand", "arrows", "projectiles")',
    )
  })

  it('relative_block_has_any_tag', () => {
    expect(compile("q.relative_block_has_any_tag(0, -1, 0, 'sand')")).toBe(
      '__shim.query_relative_block_has_any_tag(0, -1, 0, "sand")',
    )
  })
})

describe('compileValue', () => {
  it('strips assignment and returns value expression', () => {
    expect(compileValue('v.bv = math.cos(q.anim_time * 360) * 3')).toBe(
      'math.cos(math.rad(__shim.query_anim_time() * 360)) * 3',
    )
  })

  it('passes through pure expression unchanged', () => {
    expect(compileValue('q.anim_time * 90')).toBe('__shim.query_anim_time() * 90')
  })

  it('passes through ternary', () => {
    expect(compileValue('a ? b : c')).toBe('__shim.ifelse(a, b, c)')
  })

  it('passes through coalesce', () => {
    expect(compileValue('v.x ?? 1')).toBe('(function() local __v = __var.v.x; if __v ~= nil then return __v else return 1 end end)()')
  })

  it('strips assignment with coalesce', () => {
    expect(compileValue('v.x = v.x ?? 1')).toBe('(function() local __v = __var.v.x; if __v ~= nil then return __v else return 1 end end)()')
  })

  it('strips assignment with ysm function call', () => {
    expect(compileValue("v.bv = ysm.second_order('test', -ysm.head_yaw, 1, 0.8, 0)")).toBe(
      '__shim.second_order("test", -__shim.head_yaw(), 1, 0.8, 0)',
    )
  })

  it('strips nested assignment from last statement only', () => {
    expect(compileValue('v.x = 1; v.y = v.x + 1')).toBe('__var.v.x + 1')
  })

  it('strips assignment with math.sin (degrees → radians)', () => {
    expect(compileValue('v.x = math.sin(90)')).toBe('math.sin(math.rad(90))')
  })

  it('empty input returns empty', () => {
    expect(compileValue('')).toBe('')
  })
})

describe('doc: for_each with this', () => {
  it('for_each item in args modifying v.x', () => {
    expect(compile('for_each(item, args, { v.x = v.x + item; })')).toBe([
      'for __i, item in ipairs(__args) do',
      '  __var.v.x = __var.v.x + item',
      '  ::__continue_1::',
      'end',
      '::__break_1::',
    ].join('\n'))
  })

  it('for_each with this assignment', () => {
    expect(compile('for_each(v, arr, { v.x = this; })')).toBe([
      'for __i, v in ipairs(arr) do',
      '  __var.v.x = v',
      '  ::__continue_1::',
      'end',
      '::__break_1::',
    ].join('\n'))
  })
})
})
