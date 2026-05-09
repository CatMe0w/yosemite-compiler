import { describe, it, expect } from 'vitest'
import { Parser } from '../src/parser'
import { resolveScopes } from '../src/scopes'
import { Generator } from '../src/generator'
import type { Program } from '../src/types/molang-ast'

function compile(input: string): string {
  const program = Parser.parse(input)
  resolveScopes(program)
  return new Generator('script').generate(program)
}

// strip common leading indentation from template literal
function lines(s: string): string {
  const raw = s.split('\n')
  let minIndent = Infinity
  for (const l of raw) {
    const trimmed = l.trimEnd()
    if (trimmed.length === 0) continue
    const m = l.match(/^(\s*)/)
    if (m && m[1].length < minIndent) minIndent = m[1].length
  }
  if (minIndent === Infinity) return ''
  return raw
    .slice(1, -1) // drop leading/trailing blank lines from template
    .map(l => l.slice(minIndent).trimEnd())
    .join('\n')
}

// Codegen contract tests assert the Lua shape produced by the generator.
// They are stability checks for generated code, not independent semantic proof.
describe('codegen contract: generator Lua output', () => {
describe('literals', () => {
  it('number', () => {
    expect(compile('42')).toBe('local _ = 42')
    expect(compile('3.14')).toBe('local _ = 3.14')
    expect(compile('1e5')).toBe('local _ = 100000')
  })

  it('string', () => {
    expect(compile('"hello"')).toBe('local _ = "hello"')
  })

  it('string with escape', () => {
    expect(compile('"line\\nbreak"')).toBe('local _ = "line\\nbreak"')
  })

  it('boolean', () => {
    expect(compile('true')).toBe('local _ = true')
    expect(compile('false')).toBe('local _ = false')
  })

  it('null', () => {
    expect(compile('null')).toBe('local _ = nil')
  })
})

describe('identifiers', () => {
  it('local variable', () => {
    expect(compile('for_each(v, arr, { v })')).toBe(
      lines(`
        for __i, v in ipairs(arr) do
          local _ = v
          ::__continue_1::
        end
        ::__break_1::
      `),
    )
  })

  it('unknown identifier', () => {
    expect(compile('foo')).toBe('local _ = foo')
  })
})

describe('member access', () => {
  it('query scope -> function call', () => {
    expect(compile('q.anim_time')).toBe('local _ = __shim.query_anim_time()')
    expect(compile('query.is_on_ground')).toBe('local _ = __shim.query_is_on_ground()')
  })

  it('variable scope -> __var table', () => {
    expect(compile('v.x')).toBe('local _ = __var.v.x')
    expect(compile('variable.jump')).toBe('local _ = __var.variable.jump')
  })

  it('roaming scope -> __var table', () => {
    expect(compile('v.roaming.x')).toBe('local _ = __var.v.roaming.x')
    expect(compile('variable.roaming.x')).toBe('local _ = __var.variable.roaming.x')
  })

  it('temp scope -> __t table', () => {
    expect(compile('t.x')).toBe('local _ = __t.t.x')
    expect(compile('temp.y')).toBe('local _ = __t.temp.y')
  })

  it('math scope', () => {
    expect(compile('math.pi')).toBe('local _ = math.pi')
  })

  it('ysm scope -> __shim', () => {
    expect(compile('ysm.has_helmet')).toBe('local _ = __shim.has_helmet()')
  })

  it('fn scope -> __fn (auto-called in statement position)', () => {
    expect(compile('fn.my_func')).toBe('__fn.my_func()')
  })

  it('ctrl scope', () => {
    expect(compile('ctrl.idle')).toBe('local _ = __shim.ctrl.idle')
  })

  it('tlm scope', () => {
    expect(compile('tlm.is_begging')).toBe('local _ = __shim.tlm.is_begging')
  })

  it('generic member access (unknown scope)', () => {
    expect(compile('a.b.c')).toBe('local _ = a.b.c')
  })
})

describe('this', () => {
  it('this in for_each maps to loop variable', () => {
    expect(compile('for_each(v, arr, { v.x = this; })')).toBe(
      lines(`
        for __i, v in ipairs(arr) do
          __var.v.x = v
          ::__continue_1::
        end
        ::__break_1::
      `),
    )
  })
})

describe('function calls', () => {
  it('bare function call', () => {
    expect(compile('foo(1, 2)')).toBe('foo(1, 2)')
  })

  it('ysm function call', () => {
    expect(compile('ysm.particle("flame", 1, 2)')).toBe('__shim.particle("flame", 1, 2)')
  })

  it('ysm chained call with member access', () => {
    expect(compile("ysm.bone_rot('head').x")).toBe('local _ = __shim.bone_rot("head").x')
  })

  it('fn custom function call', () => {
    expect(compile('fn.my_func(1, 2)')).toBe('__fn.my_func(1, 2)')
  })

  it('fn bare member (no parens) -> auto-called', () => {
    expect(compile('fn.my_func')).toBe('__fn.my_func()')
  })
})

describe('math function mappings', () => {
  it('sin wraps arg in math.rad', () => {
    expect(compile('math.sin(x)')).toBe('math.sin(math.rad(x))')
  })

  it('cos wraps arg in math.rad', () => {
    expect(compile('math.cos(x)')).toBe('math.cos(math.rad(x))')
  })

  it('acos wraps result in math.deg', () => {
    expect(compile('math.acos(x)')).toBe('math.deg(math.acos(x))')
  })

  it('asin wraps result in math.deg', () => {
    expect(compile('math.asin(x)')).toBe('math.deg(math.asin(x))')
  })

  it('atan wraps result in math.deg', () => {
    expect(compile('math.atan(x)')).toBe('math.deg(math.atan(x))')
  })

  it('atan2 wraps result in math.deg (Lua 5.4: math.atan with 2 args)', () => {
    expect(compile('math.atan2(y, x)')).toBe('math.deg(math.atan(y, x))')
  })

  it('lerprotate -> lerpAngle', () => {
    expect(compile('math.lerprotate(s, e, t)')).toBe('math.lerpAngle(s, e, t)')
  })

  it('min_angle -> shortAngle', () => {
    expect(compile('math.min_angle(v)')).toBe('math.shortAngle(v)')
  })

  it('hermite_blend -> __shim', () => {
    expect(compile('math.hermite_blend(v)')).toBe('__shim.hermite_blend(v)')
  })

  it('random_integer special', () => {
    expect(compile('math.random_integer(1, 6)')).toBe('__shim.random_integer(1, 6)')
  })

  it('die_roll -> __shim', () => {
    expect(compile('math.die_roll(2, 1, 6)')).toBe('__shim.die_roll(2, 1, 6)')
  })
})

describe('unary', () => {
  it('unary minus', () => {
    expect(compile('-x')).toBe('local _ = -x')
  })

  it('logical not', () => {
    expect(compile('!true')).toBe('local _ = not __shim.truthy(true)')
  })

  it('double not', () => {
    expect(compile('!!x')).toBe('local _ = not __shim.truthy(not __shim.truthy(x))')
  })
})

describe('binary', () => {
  it('arithmetic', () => {
    expect(compile('1 + 2')).toBe('local _ = 1 + 2')
    expect(compile('3 - 4')).toBe('local _ = 3 - 4')
    expect(compile('5 * 6')).toBe('local _ = 5 * 6')
    expect(compile('8 / 2')).toBe('local _ = 8 / 2')
    expect(compile('10 % 3')).toBe('local _ = 10 % 3')
  })

  it('power -> ^', () => {
    expect(compile('2 ** 3')).toBe('local _ = 2 ^ 3')
  })

  it('comparison', () => {
    expect(compile('a == b')).toBe('local _ = a == b')
    expect(compile('a != b')).toBe('local _ = a ~= b')
    expect(compile('a > b')).toBe('local _ = a > b')
    expect(compile('a < b')).toBe('local _ = a < b')
    expect(compile('a >= b')).toBe('local _ = a >= b')
    expect(compile('a <= b')).toBe('local _ = a <= b')
  })

  it('logical', () => {
    expect(compile('a && b')).toBe('local _ = (__shim.truthy(a) and __shim.truthy(b))')
    expect(compile('a || b')).toBe('local _ = (__shim.truthy(a) or __shim.truthy(b))')
  })
})

describe('ternary', () => {
  it('basic ternary -> __shim.ifelse', () => {
    expect(compile('a ? b : c')).toBe('__shim.ifelse(a, b, c)')
  })

  it('ternary with expressions', () => {
    expect(compile('q.is_on_ground ? v.ground : v.air')).toBe(
      '__shim.ifelse(__shim.query_is_on_ground(), __var.v.ground, __var.v.air)',
    )
  })
})

describe('coalesce', () => {
  it('basic coalesce', () => {
    expect(compile('a ?? b')).toBe('local _ = (function() local __v = a; if __v ~= nil then return __v else return b end end)()')
  })

  it('coalescing assignment', () => {
    expect(compile('v.x = v.x ?? 1')).toBe('__var.v.x = (function() local __v = __var.v.x; if __v ~= nil then return __v else return 1 end end)()')
  })
})

describe('assignment', () => {
  it('simple assignment', () => {
    expect(compile('v.x = 1')).toBe('__var.v.x = 1')
  })

  it('chained assignment (right-assoc)', () => {
    expect(compile('a = b = 0')).toBe('b = 0\na = b')
  })
})

describe('arrays and structs', () => {
  it('empty array', () => {
    expect(compile('[]')).toBe('local _ = {}')
  })

  it('array with elements', () => {
    expect(compile('[1, 2, 3]')).toBe('local _ = {1, 2, 3}')
  })

  it('empty struct', () => {
    expect(compile('{}')).toBe('local _ = {}')
  })

  it('struct with fields', () => {
    expect(compile('{ x = 1, y = 2 }')).toBe('local _ = {x = 1, y = 2}')
  })
})

describe('subscripts', () => {
  it('array subscript', () => {
    expect(compile('arr[0]')).toBe('local _ = __shim.molang_index(arr, 0)')
  })

  it('args subscript -> 0-indexed to 1-indexed', () => {
    expect(compile('args[0]')).toBe('local _ = __shim.molang_index(__args, 0)')
    expect(compile('args[1]')).toBe('local _ = __shim.molang_index(__args, 1)')
    expect(compile('args[t.a]')).toBe('local _ = __shim.molang_index(__args, __t.t.a)')
  })
})

describe('statements', () => {
  it('loop statement', () => {
    expect(compile('loop(10, { v.x = v.x + 1; })')).toBe(
      lines(`
        for __i = 1, 10 do
          __var.v.x = __var.v.x + 1
          ::__continue_1::
        end
        ::__break_1::
      `),
    )
  })

  it('for_each statement', () => {
    expect(compile('for_each(v, arr, { v.x = this; })')).toBe(
      lines(`
        for __i, v in ipairs(arr) do
          __var.v.x = v
          ::__continue_1::
        end
        ::__break_1::
      `),
    )
  })

  it('nested loops have unique counters', () => {
    const out = compile(`
      loop(3, {
        loop(2, {
          v.x = v.x + 1;
        });
      })
    `)
    expect(out).toContain('for __i = 1, 3 do')
    expect(out).toContain('for __i_2 = 1, 2 do')
  })

  it('return with value -> do-return-end', () => {
    expect(compile('return 42')).toBe('do return 42 end')
  })

  it('return without value', () => {
    expect(compile('return')).toBe('do return end')
  })

  it('break -> goto inside loop', () => {
    const out = compile('loop(3, { break; })')
    expect(out).toContain('goto __break_1')
    expect(out).toContain('::__continue_1::')
  })

  it('continue -> goto inside loop', () => {
    const out = compile('loop(3, { continue; })')
    expect(out).toContain('goto __continue_1')
  })

  it('multiple statements', () => {
    const out = compile('a = 1; b = 2; c = 3')
    expect(out).toBe('a = 1\nb = 2\nc = 3')
  })
})

describe('ternary with break/continue', () => {
  it('break in consequent -> if-then-else', () => {
    const out = compile('loop(3, { (x > 5) ? break : 0; })')
    expect(out).toContain('if __shim.truthy(x > 5) then')
    expect(out).toContain('  goto __break_1')
    expect(out).toContain('else')
    expect(out).toContain('  local _ = 0')
    expect(out).toContain('end')
  })

  it('continue in consequent -> if-then-else', () => {
    const out = compile('loop(3, { (x > 5) ? continue : 0; })')
    expect(out).toContain('goto __continue_1')
    expect(out).toContain('local _ = 0')
  })

  it('break in alternate -> if-then-else', () => {
    const out = compile('loop(3, { (x > 5) ? 0 : break; })')
    expect(out).toContain('if __shim.truthy(x > 5) then')
    expect(out).toContain('  local _ = 0')
    expect(out).toContain('else')
    expect(out).toContain('  goto __break_1')
  })

  it('both branches control flow', () => {
    const out = compile('loop(3, { (x > 5) ? break : continue; })')
    expect(out).toContain('if __shim.truthy(x > 5) then')
    expect(out).toContain('  goto __break_1')
    expect(out).toContain('else')
    expect(out).toContain('  goto __continue_1')
  })
})

describe('index.ts examples', () => {
  it('animation expression', () => {
    const out = compile('v.x = math.sin(q.anim_time * 90) * v.scale + 1')
    expect(out).toBe(
      '__var.v.x = math.sin(math.rad(__shim.query_anim_time() * 90)) * __var.v.scale + 1',
    )
  })

  it('ysm.bone_rot with member access', () => {
    expect(compile("ysm.bone_rot('head').x")).toBe('local _ = __shim.bone_rot("head").x')
  })

  it('ysm.particle with multiple args', () => {
    expect(compile('ysm.particle("flame", 1, 2, 3, 0, 0, 0, 1, 5, 20)')).toBe(
      '__shim.particle("flame", 1, 2, 3, 0, 0, 0, 1, 5, 20)',
    )
  })

  it('arrow access with ysm', () => {
    const out = compile("ysm.projectile_owner->ysm.equipped_enchantment_level('Mainhand', 'flame')")
    expect(out).toBe(
      '__shim.with_entity(__shim.projectile_owner(), function() return __shim.equipped_enchantment_level("Mainhand", "flame") end)',
    )
  })
})

describe('complex expressions', () => {
  it('grouped expression', () => {
    expect(compile('(1 + 2) * 3')).toBe('local _ = (1 + 2) * 3')
  })

  it('chained ternary', () => {
    expect(compile('a ? b : c ? d : e')).toBe('__shim.ifelse(a, b, __shim.ifelse(c, d, e))')
  })

  it('nested coalesce', () => {
    expect(compile('a ?? b ?? c')).toBe('local _ = (function() local __v = (function() local __v = a; if __v ~= nil then return __v else return b end end)(); if __v ~= nil then return __v else return c end end)()')
  })

  it('array subscript with expression index', () => {
    expect(compile('arr[t.a]')).toBe('local _ = __shim.molang_index(arr, __t.t.a)')
  })
})

describe('edge cases', () => {
  it('empty program', () => {
    expect(compile('')).toBe('')
  })

  it('ysm.play_sound', () => {
    expect(compile("ysm.play_sound('id', 'name', true, 1, 1)")).toBe(
      '__shim.play_sound("id", "name", true, 1, 1)',
    )
  })

  it('ysm.sync', () => {
    expect(compile('ysm.sync(1, 2, 3)')).toBe('__shim.sync(1, 2, 3)')
  })
})

describe('query function calls', () => {
  it('q.position with arg', () => {
    expect(compile('q.position(1)')).toBe('__shim.query_position(1)')
  })

  it('q.is_item_name_any with multiple args', () => {
    expect(compile("q.is_item_name_any('Mainhand', 'apple', 'bow')")).toBe(
      '__shim.query_is_item_name_any("Mainhand", "apple", "bow")',
    )
  })

  it('q.relative_block_has_all_tags with offset args', () => {
    expect(compile("q.relative_block_has_all_tags(0, -1, 0, 'sand')")).toBe(
      '__shim.query_relative_block_has_all_tags(0, -1, 0, "sand")',
    )
  })

  it('q.debug_output with multiple args', () => {
    expect(compile("q.debug_output('hello', 1, 2)")).toBe(
      '__shim.query_debug_output("hello", 1, 2)',
    )
  })

  it('q.rotation_to_camera with arg', () => {
    expect(compile('q.rotation_to_camera(0)')).toBe('__shim.query_rotation_to_camera(0)')
  })

  it('query.equipped_item_all_tags with args', () => {
    expect(compile("query.equipped_item_all_tags('Mainhand', 'swords')")).toBe(
      '__shim.query_equipped_item_all_tags("Mainhand", "swords")',
    )
  })
})

describe('ctrl function calls', () => {
  it('ctrl.hold with args', () => {
    expect(compile("ctrl.hold('mainhand', '$minecraft:apple')")).toBe(
      '__shim.ctrl.hold("mainhand", "$minecraft:apple")',
    )
  })

  it('ctrl.swing with args', () => {
    expect(compile("ctrl.swing('offhand', '#minecraft:axes')")).toBe(
      '__shim.ctrl.swing("offhand", "#minecraft:axes")',
    )
  })

  it('ctrl.armor with args', () => {
    expect(compile("ctrl.armor('head', '$minecraft:iron_helmet')")).toBe(
      '__shim.ctrl.armor("head", "$minecraft:iron_helmet")',
    )
  })

  it('ctrl.ride with args', () => {
    expect(compile("ctrl.ride('vehicle', '$minecraft:pig')")).toBe(
      '__shim.ctrl.ride("vehicle", "$minecraft:pig")',
    )
  })

  it('ctrl.use with args', () => {
    expect(compile("ctrl.use('offhand', ':eat')")).toBe(
      '__shim.ctrl.use("offhand", ":eat")',
    )
  })

  it('ctrl.set_animation with args', () => {
    expect(compile("ctrl.set_animation('walk', ctrl.loop)")).toBe(
      '__shim.ctrl.set_animation("walk", __shim.ctrl.loop)',
    )
  })
})

describe('math function mappings', () => {
  it('math.ln -> math.log', () => {
    expect(compile('math.ln(x)')).toBe('math.log(x)')
  })

  it('math.mod -> math.fmod', () => {
    expect(compile('math.mod(10, 3)')).toBe('math.fmod(10, 3)')
  })

  it('math.pow -> __shim.math_pow', () => {
    expect(compile('math.pow(2, 3)')).toBe('__shim.math_pow(2, 3)')
  })

  it('math.lerp -> __shim.math_lerp', () => {
    expect(compile('math.lerp(0, 10, 0.5)')).toBe('__shim.math_lerp(0, 10, 0.5)')
  })

  it('math.random -> __shim.math_random (Molang returns float)', () => {
    expect(compile('math.random(0, 1)')).toBe('__shim.math_random(0, 1)')
  })

  it('math.hermite -> __shim.hermite_blend (alias)', () => {
    expect(compile('math.hermite(v)')).toBe('__shim.hermite_blend(v)')
  })

  it('math.roll -> __shim.die_roll (alias)', () => {
    expect(compile('math.roll(2, 1, 6)')).toBe('__shim.die_roll(2, 1, 6)')
  })

  it('math.rolli -> __shim.die_roll_integer (alias)', () => {
    expect(compile('math.rolli(3, 1, 20)')).toBe('__shim.die_roll_integer(3, 1, 20)')
  })

  it('math.randomi -> __shim.random_integer (alias)', () => {
    expect(compile('math.randomi(1, 10)')).toBe('__shim.random_integer(1, 10)')
  })

  it('math.floor / math.abs / math.sqrt / math.max / math.min pass through', () => {
    expect(compile('math.floor(3.14)')).toBe('math.floor(3.14)')
    expect(compile('math.abs(-5)')).toBe('math.abs(-5)')
    expect(compile('math.sqrt(16)')).toBe('math.sqrt(16)')
    expect(compile('math.max(1, 2)')).toBe('math.max(1, 2)')
    expect(compile('math.min(1, 2)')).toBe('math.min(1, 2)')
  })

  it('math.e -> math.exp(1)', () => {
    expect(compile('math.e')).toBe('local _ = math.exp(1)')
  })

  it('math.round -> __shim.math_round', () => {
    expect(compile('math.round(3.14)')).toBe('__shim.math_round(3.14)')
  })

  it('math.ceil -> math.ceil (Lua 5.2+)', () => {
    expect(compile('math.ceil(3.14)')).toBe('math.ceil(3.14)')
  })

  it('math.trunc -> __shim.math_trunc', () => {
    expect(compile('math.trunc(-3.14)')).toBe('__shim.math_trunc(-3.14)')
  })

  it('math.clamp -> __shim.math_clamp', () => {
    expect(compile('math.clamp(x, 0, 1)')).toBe('__shim.math_clamp(x, 0, 1)')
  })
})
})
