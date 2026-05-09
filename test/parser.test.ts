import { describe, it, expect } from 'vitest'
import { TokenType } from '../src/types/token'
import { Parser, ParseError } from '../src/parser'
import type { Program, Expression, Statement } from '../src/types/molang-ast'

function parse(input: string): Program {
  return Parser.parse(input)
}

function firstExpr(program: Program): Expression {
  const stmt = program.body[0]
  if (!stmt || stmt.type !== 'ExpressionStatement') {
    throw new Error(`Expected ExpressionStatement, got ${stmt?.type}`)
  }
  return stmt.expression
}

function bodyOf(program: Program): Statement[] {
  return program.body
}

describe('literals', () => {
  it('number', () => {
    const e = firstExpr(parse('42'))
    expect(e).toEqual({ type: 'NumberLiteral', value: 42 })
  })

  it('float', () => {
    const e = firstExpr(parse('3.14'))
    expect(e).toEqual({ type: 'NumberLiteral', value: 3.14 })
  })

  it('scientific notation', () => {
    const e = firstExpr(parse('1e5'))
    expect(e).toEqual({ type: 'NumberLiteral', value: 100000 })
  })

  it('string', () => {
    const e = firstExpr(parse('"hello"'))
    expect(e).toEqual({ type: 'StringLiteral', value: 'hello' })
  })

  it('true / false / null', () => {
    expect(firstExpr(parse('true'))).toEqual({ type: 'BooleanLiteral', value: true })
    expect(firstExpr(parse('false'))).toEqual({ type: 'BooleanLiteral', value: false })
    expect(firstExpr(parse('null'))).toEqual({ type: 'NullLiteral' })
  })

  it('this', () => {
    expect(firstExpr(parse('this'))).toEqual({ type: 'ThisExpression' })
  })
})

describe('identifiers and member access', () => {
  it('simple identifier', () => {
    expect(firstExpr(parse('foo'))).toEqual({ type: 'Identifier', name: 'foo' })
  })

  it('scoped access q.anim_time', () => {
    expect(firstExpr(parse('q.anim_time'))).toEqual({
      type: 'MemberAccess',
      object: { type: 'Identifier', name: 'q' },
      property: 'anim_time',
    })
  })

  it('chained access v.roaming.x', () => {
    expect(firstExpr(parse('v.roaming.x'))).toEqual({
      type: 'MemberAccess',
      object: {
        type: 'MemberAccess',
        object: { type: 'Identifier', name: 'v' },
        property: 'roaming',
      },
      property: 'x',
    })
  })

  it('function via member math.sin', () => {
    // 'math.sin' without call is just member access
    expect(firstExpr(parse('math.sin'))).toEqual({
      type: 'MemberAccess',
      object: { type: 'Identifier', name: 'math' },
      property: 'sin',
    })
  })
})

describe('unary', () => {
  it('unary minus', () => {
    expect(firstExpr(parse('-5'))).toEqual({
      type: 'UnaryExpression',
      operator: '-',
      argument: { type: 'NumberLiteral', value: 5 },
    })
  })

  it('logical not', () => {
    expect(firstExpr(parse('!true'))).toEqual({
      type: 'UnaryExpression',
      operator: '!',
      argument: { type: 'BooleanLiteral', value: true },
    })
  })

  it('double unary', () => {
    expect(firstExpr(parse('!!x'))).toEqual({
      type: 'UnaryExpression',
      operator: '!',
      argument: {
        type: 'UnaryExpression',
        operator: '!',
        argument: { type: 'Identifier', name: 'x' },
      },
    })
  })
})

describe('binary', () => {
  it('addition', () => {
    expect(firstExpr(parse('1 + 2'))).toEqual({
      type: 'BinaryExpression', operator: '+',
      left: { type: 'NumberLiteral', value: 1 },
      right: { type: 'NumberLiteral', value: 2 },
    })
  })

  it('multiplicative precedence over additive', () => {
    const e = firstExpr(parse('1 + 2 * 3'))
    expect(e).toEqual({
      type: 'BinaryExpression', operator: '+',
      left: { type: 'NumberLiteral', value: 1 },
      right: {
        type: 'BinaryExpression', operator: '*',
        left: { type: 'NumberLiteral', value: 2 },
        right: { type: 'NumberLiteral', value: 3 },
      },
    })
  })

  it('comparison operators', () => {
    for (const op of ['==', '!=', '<', '>', '<=', '>=']) {
      const e = firstExpr(parse(`a ${op} b`))
      expect((e as any).type).toBe('BinaryExpression')
      expect((e as any).operator).toBe(op)
    }
  })

  it('logical and / or', () => {
    const e = firstExpr(parse('a && b || c'))
    // || has lower precedence, so it's the top
    expect(e).toMatchObject({
      type: 'BinaryExpression', operator: '||',
      left: {
        type: 'BinaryExpression', operator: '&&',
        left: { type: 'Identifier', name: 'a' },
        right: { type: 'Identifier', name: 'b' },
      },
      right: { type: 'Identifier', name: 'c' },
    })
  })

  it('power operator **', () => {
    const e = firstExpr(parse('2 ** 3'))
    expect(e).toEqual({
      type: 'BinaryExpression', operator: '**',
      left: { type: 'NumberLiteral', value: 2 },
      right: { type: 'NumberLiteral', value: 3 },
    })
  })

  it('power is right-associative', () => {
    const e = firstExpr(parse('2 ** 3 ** 2'))
    expect(e).toEqual({
      type: 'BinaryExpression', operator: '**',
      left: { type: 'NumberLiteral', value: 2 },
      right: {
        type: 'BinaryExpression', operator: '**',
        left: { type: 'NumberLiteral', value: 3 },
        right: { type: 'NumberLiteral', value: 2 },
      },
    })
  })

  it('multiplication is left-associative', () => {
    const e = firstExpr(parse('a * b * c'))
    expect(e).toMatchObject({
      type: 'BinaryExpression', operator: '*',
      left: {
        type: 'BinaryExpression', operator: '*',
        left: { type: 'Identifier', name: 'a' },
        right: { type: 'Identifier', name: 'b' },
      },
      right: { type: 'Identifier', name: 'c' },
    })
  })
})

describe('ternary and coalesce', () => {
  it('simple ternary', () => {
    const e = firstExpr(parse('a ? b : c'))
    expect(e).toEqual({
      type: 'TernaryExpression',
      condition: { type: 'Identifier', name: 'a' },
      consequent: { type: 'Identifier', name: 'b' },
      alternate: { type: 'Identifier', name: 'c' },
    })
  })

  it('nested ternary right-assoc', () => {
    const e = firstExpr(parse('a ? b : c ? d : e'))
    expect(e).toEqual({
      type: 'TernaryExpression',
      condition: { type: 'Identifier', name: 'a' },
      consequent: { type: 'Identifier', name: 'b' },
      alternate: {
        type: 'TernaryExpression',
        condition: { type: 'Identifier', name: 'c' },
        consequent: { type: 'Identifier', name: 'd' },
        alternate: { type: 'Identifier', name: 'e' },
      },
    })
  })

  it('ternary missing colon → alternate is null (Bedrock-style)', () => {
    const e = firstExpr(parse('a ? b'))
    expect(e).toEqual({
      type: 'TernaryExpression',
      condition: { type: 'Identifier', name: 'a' },
      consequent: { type: 'Identifier', name: 'b' },
      alternate: null,
    })
  })

  it('null coalescing', () => {
    const e = firstExpr(parse('a ?? b'))
    expect(e).toEqual({
      type: 'CoalesceExpression',
      left: { type: 'Identifier', name: 'a' },
      right: { type: 'Identifier', name: 'b' },
    })
  })

  it('coalesce is left-associative', () => {
    const e = firstExpr(parse('a ?? b ?? c'))
    expect(e).toMatchObject({
      type: 'CoalesceExpression',
      left: {
        type: 'CoalesceExpression',
        left: { type: 'Identifier', name: 'a' },
        right: { type: 'Identifier', name: 'b' },
      },
      right: { type: 'Identifier', name: 'c' },
    })
  })

  it('ternary lower precedence than coalesce', () => {
    // a ?? b ? c : d  ->  (a ?? b) ? c : d
    const e = firstExpr(parse('a ?? b ? c : d'))
    expect(e).toMatchObject({
      type: 'TernaryExpression',
      condition: {
        type: 'CoalesceExpression',
        left: { type: 'Identifier', name: 'a' },
        right: { type: 'Identifier', name: 'b' },
      },
    })
  })
})

describe('assignment', () => {
  it('simple assignment', () => {
    const e = firstExpr(parse('v.x = 1'))
    expect(e).toEqual({
      type: 'AssignmentExpression',
      target: {
        type: 'MemberAccess',
        object: { type: 'Identifier', name: 'v' },
        property: 'x',
      },
      value: { type: 'NumberLiteral', value: 1 },
    })
  })

  it('assignment is right-associative', () => {
    const e = firstExpr(parse('a = b = 0'))
    expect(e).toEqual({
      type: 'AssignmentExpression',
      target: { type: 'Identifier', name: 'a' },
      value: {
        type: 'AssignmentExpression',
        target: { type: 'Identifier', name: 'b' },
        value: { type: 'NumberLiteral', value: 0 },
      },
    })
  })
})

describe('function calls', () => {
  it('bare function call', () => {
    const e = firstExpr(parse('foo(1, 2)'))
    expect(e).toEqual({
      type: 'FunctionCall',
      callee: { type: 'Identifier', name: 'foo' },
      args: [
        { type: 'NumberLiteral', value: 1 },
        { type: 'NumberLiteral', value: 2 },
      ],
    })
  })

  it('method call math.sin(x)', () => {
    const e = firstExpr(parse('math.sin(x)'))
    expect(e).toEqual({
      type: 'FunctionCall',
      callee: {
        type: 'MemberAccess',
        object: { type: 'Identifier', name: 'math' },
        property: 'sin',
      },
      args: [{ type: 'Identifier', name: 'x' }],
    })
  })

  it('no-arg function call', () => {
    const e = firstExpr(parse('foo()'))
    expect(e).toEqual({
      type: 'FunctionCall',
      callee: { type: 'Identifier', name: 'foo' },
      args: [],
    })
  })

  it('trailing comma in function call', () => {
    const e = firstExpr(parse('foo(1,)'))
    expect((e as any).args).toHaveLength(1)
  })

  it('ysm.particle with multiple args', () => {
    const e = firstExpr(parse('ysm.particle("flame", 1, 2)'))
    expect(e).toMatchObject({
      type: 'FunctionCall',
      callee: {
        type: 'MemberAccess',
        object: { type: 'Identifier', name: 'ysm' },
        property: 'particle',
      },
      args: [
        { type: 'StringLiteral', value: 'flame' },
        { type: 'NumberLiteral', value: 1 },
        { type: 'NumberLiteral', value: 2 },
      ],
    })
  })

  it('ysm.bone_rot with string arg chained', () => {
    const e = firstExpr(parse("ysm.bone_rot('head').x"))
    expect(e).toEqual({
      type: 'MemberAccess',
      object: {
        type: 'FunctionCall',
        callee: {
          type: 'MemberAccess',
          object: { type: 'Identifier', name: 'ysm' },
          property: 'bone_rot',
        },
        args: [{ type: 'StringLiteral', value: 'head' }],
      },
      property: 'x',
    })
  })
})

describe('subscript', () => {
  it('array subscript', () => {
    const e = firstExpr(parse('arr[0]'))
    expect(e).toEqual({
      type: 'SubscriptExpression',
      object: { type: 'Identifier', name: 'arr' },
      index: { type: 'NumberLiteral', value: 0 },
    })
  })

  it('nested subscript', () => {
    const e = firstExpr(parse('a[0][1]'))
    expect(e).toMatchObject({
      type: 'SubscriptExpression',
      object: {
        type: 'SubscriptExpression',
        object: { type: 'Identifier', name: 'a' },
        index: { type: 'NumberLiteral', value: 0 },
      },
      index: { type: 'NumberLiteral', value: 1 },
    })
  })
})

describe('array and struct literals', () => {
  it('empty array', () => {
    expect(firstExpr(parse('[]'))).toEqual({ type: 'ArrayLiteral', elements: [] })
  })

  it('array with elements', () => {
    expect(firstExpr(parse('[1, 2, 3]'))).toEqual({
      type: 'ArrayLiteral',
      elements: [
        { type: 'NumberLiteral', value: 1 },
        { type: 'NumberLiteral', value: 2 },
        { type: 'NumberLiteral', value: 3 },
      ],
    })
  })

  it('array trailing comma', () => {
    const e = firstExpr(parse('[1,]'))
    expect((e as any).elements).toHaveLength(1)
  })

  it('empty struct', () => {
    expect(firstExpr(parse('{}'))).toEqual({ type: 'StructLiteral', fields: [] })
  })

  it('struct with fields', () => {
    const e = firstExpr(parse('{ x = 1, y = 2 }'))
    expect(e).toEqual({
      type: 'StructLiteral',
      fields: [
        { key: 'x', value: { type: 'NumberLiteral', value: 1 } },
        { key: 'y', value: { type: 'NumberLiteral', value: 2 } },
      ],
    })
  })

  it('struct trailing comma', () => {
    const e = firstExpr(parse('{ x = 1, }'))
    expect((e as any).fields).toHaveLength(1)
  })
})

describe('grouping', () => {
  it('parenthesized expression', () => {
    expect(firstExpr(parse('(1 + 2) * 3'))).toMatchObject({
      type: 'BinaryExpression', operator: '*',
      left: {
        type: 'BinaryExpression', operator: '+',
      },
      right: { type: 'NumberLiteral', value: 3 },
    })
  })

  it('missing closing paren throws', () => {
    expect(() => parse('(1 + 2')).toThrow(ParseError)
  })
})

describe('statements', () => {
  it('loop statement', () => {
    const [loop] = bodyOf(parse('loop(10, { v.x = v.x + 1; })'))
    expect(loop).toMatchObject({
      type: 'LoopStatement',
      count: { type: 'NumberLiteral', value: 10 },
      body: [
        {
          type: 'ExpressionStatement',
          expression: {
            type: 'AssignmentExpression',
            target: {
              type: 'MemberAccess',
              object: { type: 'Identifier', name: 'v' },
              property: 'x',
            },
          },
        },
      ],
    })
  })

  it('for_each statement', () => {
    const [fe] = bodyOf(parse('for_each(v, arr, { v.x = this; })'))
    expect(fe).toMatchObject({
      type: 'ForEachStatement',
      variable: 'v',
      array: { type: 'Identifier', name: 'arr' },
      body: [{ type: 'ExpressionStatement' }],
    })
  })

  it('return with expression', () => {
    const [ret] = bodyOf(parse('return 42'))
    expect(ret).toEqual({
      type: 'ReturnStatement',
      value: { type: 'NumberLiteral', value: 42 },
    })
  })

  it('return without expression', () => {
    const [ret] = bodyOf(parse('return'))
    expect(ret).toEqual({ type: 'ReturnStatement', value: null })
  })

  it('break and continue', () => {
    expect(bodyOf(parse('break'))[0]).toEqual({ type: 'BreakStatement' })
    expect(bodyOf(parse('continue'))[0]).toEqual({ type: 'ContinueStatement' })
  })

  it('multiple statements separated by semicolons', () => {
    const prog = parse('a = 1; b = 2; c = 3')
    expect(prog.body).toHaveLength(3)
    expect(prog.body.map(s => s.type)).toEqual([
      'ExpressionStatement', 'ExpressionStatement', 'ExpressionStatement',
    ])
  })

  it('empty input', () => {
    expect(parse('')).toEqual({ type: 'Program', body: [] })
  })

  it('only whitespace', () => {
    expect(parse('  \t\n  ')).toEqual({ type: 'Program', body: [] })
  })

  it('nested loops', () => {
    const prog = parse(`
      loop(3, {
        loop(2, {
          v.x = v.x + 1;
        });
      })
    `)
    const outer = prog.body[0]
    expect(outer).toMatchObject({ type: 'LoopStatement' })
    const inner = (outer as any).body[0]
    expect(inner).toMatchObject({ type: 'LoopStatement' })
  })
})

describe('complex expressions', () => {
  it('animation expression', () => {
    const e = firstExpr(parse('v.x = math.sin(q.anim_time * 90) * v.scale + 1'))
    // v.x = (((math.sin(q.anim_time * 90)) * v.scale) + 1)
    expect(e.type).toBe('AssignmentExpression')
    const assign = e as any
    expect(assign.value.type).toBe('BinaryExpression')
    expect(assign.value.operator).toBe('+')
  })

  it('ternary with member access', () => {
    const e = firstExpr(parse('q.is_on_ground ? v.ground : v.air'))
    expect(e).toMatchObject({
      type: 'TernaryExpression',
      condition: {
        type: 'MemberAccess',
        object: { type: 'Identifier', name: 'q' },
        property: 'is_on_ground',
      },
      consequent: {
        type: 'MemberAccess',
        object: { type: 'Identifier', name: 'v' },
        property: 'ground',
      },
      alternate: {
        type: 'MemberAccess',
        object: { type: 'Identifier', name: 'v' },
        property: 'air',
      },
    })
  })

  it('coalescing assignment', () => {
    const e = firstExpr(parse('v.x = v.x ?? 1'))
    expect(e).toMatchObject({
      type: 'AssignmentExpression',
      target: {
        type: 'MemberAccess',
        object: { type: 'Identifier', name: 'v' },
        property: 'x',
      },
      value: {
        type: 'CoalesceExpression',
        left: {
          type: 'MemberAccess',
          object: { type: 'Identifier', name: 'v' },
          property: 'x',
        },
        right: { type: 'NumberLiteral', value: 1 },
      },
    })
  })
})

describe('operator precedence', () => {
  // From low to high: =, ?:, ??, ||, &&, ==/!=, </>/<=/>=, +-, */%, **, unary, postfix
  it('assignment < ternary', () => {
    // a = b ? c : d  ->  a = (b ? c : d)
    const e = firstExpr(parse('a = b ? c : d'))
    expect(e.type).toBe('AssignmentExpression')
    expect((e as any).value.type).toBe('TernaryExpression')
  })

  it('ternary < coalesce', () => {
    // a ?? b ? c : d  ->  (a ?? b) ? c : d
    const e = firstExpr(parse('a ?? b ? c : d'))
    expect(e.type).toBe('TernaryExpression')
    expect((e as any).condition.type).toBe('CoalesceExpression')
  })

  it('or binds tighter than coalesce', () => {
    // a || b ?? c  ->  (a || b) ?? c
    const e = firstExpr(parse('a || b ?? c'))
    expect(e.type).toBe('CoalesceExpression')
    expect((e as any).left.type).toBe('BinaryExpression')
    expect((e as any).left.operator).toBe('||')
  })

  it('or < and', () => {
    // a && b || c  ->  (a && b) || c
    const e = firstExpr(parse('a && b || c'))
    expect((e as any).operator).toBe('||')
    expect((e as any).left.type).toBe('BinaryExpression')
    expect((e as any).left.operator).toBe('&&')
  })

  it('and < equality', () => {
    const e = firstExpr(parse('a == b && c'))
    expect((e as any).operator).toBe('&&')
    expect((e as any).left.type).toBe('BinaryExpression')
  })

  it('equality < relational', () => {
    const e = firstExpr(parse('a < b == c'))
    expect((e as any).operator).toBe('==')
  })

  it('relational < additive', () => {
    const e = firstExpr(parse('a + b < c'))
    expect((e as any).operator).toBe('<')
  })

  it('additive < multiplicative', () => {
    const e = firstExpr(parse('a + b * c'))
    expect((e as any).operator).toBe('+')
    expect((e as any).right.type).toBe('BinaryExpression')
  })

  it('multiplicative < power', () => {
    const e = firstExpr(parse('a * b ** c'))
    expect((e as any).operator).toBe('*')
    expect((e as any).right.type).toBe('BinaryExpression')
  })

  it('unary < power (-a ** 2 = -(a ** 2))', () => {
    const e = firstExpr(parse('-a ** 2'))
    expect(e.type).toBe('UnaryExpression')
    expect((e as any).argument.type).toBe('BinaryExpression')
    expect((e as any).argument.operator).toBe('**')
  })

  it('unary < postfix', () => {
    const e = firstExpr(parse('-a.b'))
    expect((e as any).type).toBe('UnaryExpression')
    expect((e as any).argument.type).toBe('MemberAccess')
  })
})

describe('error handling', () => {
  it('unexpected token at expression start', () => {
    expect(() => parse(')')).toThrow(ParseError)
  })

  it('unterminated struct (missing closing brace)', () => {
    // Unterminated IDENT=expr pattern goes through parseBrace→finishStruct,
    // which correctly throws when expect(RBRACE) fails.
    expect(() => parse('{ x = 1, y = 2')).toThrow(ParseError)
  })

  it('missing ; between statements', () => {
    expect(() => parse('a = 1 b = 2')).toThrow(ParseError)
  })

  it('struct key missing =', () => {
    expect(() => parse('{ x 1 }')).toThrow(ParseError)
  })
})

describe('arrow operator', () => {
  it('basic arrow access', () => {
    const e = firstExpr(parse('obj->prop'))
    expect(e).toEqual({
      type: 'MemberAccess',
      object: { type: 'Identifier', name: 'obj' },
      property: 'prop',
      viaArrow: true,
    })
  })

  it('arrow access chained with dot', () => {
    const e = firstExpr(parse('a->b.c'))
    expect(e).toEqual({
      type: 'MemberAccess',
      object: {
        type: 'MemberAccess',
        object: { type: 'Identifier', name: 'a' },
        property: 'b',
        viaArrow: true,
      },
      property: 'c',
    })
  })

  it('arrow in function call chain', () => {
    const e = firstExpr(parse("ysm.projectile_owner->ysm.equipped_enchantment_level('Mainhand', 'flame')"))
    // ysm.projectile_owner -> ysm . equipped_enchantment_level (...)
    expect(e).toMatchObject({
      type: 'FunctionCall',
      callee: {
        type: 'MemberAccess',
        property: 'equipped_enchantment_level',
        object: {
          type: 'MemberAccess',
          property: 'ysm',
          viaArrow: true,
          object: {
            type: 'MemberAccess',
            object: { type: 'Identifier', name: 'ysm' },
            property: 'projectile_owner',
          },
        },
      },
      args: [
        { type: 'StringLiteral', value: 'Mainhand' },
        { type: 'StringLiteral', value: 'flame' },
      ],
    })
  })

  it('arrow without property name throws', () => {
    expect(() => parse('a->')).toThrow(ParseError)
  })

  it('keyword as property name after dot', () => {
    const e = firstExpr(parse('ctrl.loop'))
    expect(e).toEqual({
      type: 'MemberAccess',
      object: { type: 'Identifier', name: 'ctrl' },
      property: 'loop',
    })
  })

  it('keyword as property name after arrow', () => {
    const e = firstExpr(parse('a->loop'))
    expect(e).toEqual({
      type: 'MemberAccess',
      object: { type: 'Identifier', name: 'a' },
      property: 'loop',
      viaArrow: true,
    })
  })

  it('keyword as property after ysm scope', () => {
    const e = firstExpr(parse('ysm.return'))
    expect(e).toEqual({
      type: 'MemberAccess',
      object: { type: 'Identifier', name: 'ysm' },
      property: 'return',
    })
  })
})

describe('break and continue in expressions', () => {
  it('break as ternary consequent', () => {
    const e = firstExpr(parse('(x > 5) ? break : 0'))
    expect(e).toMatchObject({
      type: 'TernaryExpression',
      condition: {
        type: 'BinaryExpression', operator: '>',
        left: { type: 'Identifier', name: 'x' },
        right: { type: 'NumberLiteral', value: 5 },
      },
      consequent: { type: 'BreakExpression' },
      alternate: { type: 'NumberLiteral', value: 0 },
    })
  })

  it('continue as ternary consequent', () => {
    const e = firstExpr(parse('(x > 5) ? continue : 0'))
    expect(e).toMatchObject({
      type: 'TernaryExpression',
      consequent: { type: 'ContinueExpression' },
    })
  })

  it('break and continue still work as statements', () => {
    const prog = parse('break; continue;')
    expect(prog.body).toEqual([
      { type: 'BreakStatement' },
      { type: 'ContinueStatement' },
    ])
  })

  it('break in nested ternary', () => {
    const e = firstExpr(parse('a ? break : b ? break : c'))
    expect(e).toMatchObject({
      type: 'TernaryExpression',
      consequent: { type: 'BreakExpression' },
      alternate: {
        type: 'TernaryExpression',
        consequent: { type: 'BreakExpression' },
      },
    })
  })

  it('break without : (bedrock syntax)', () => {
    const e = firstExpr(parse('(x > 5) ? break'))
    expect(e).toMatchObject({
      type: 'TernaryExpression',
      consequent: { type: 'BreakExpression' },
      alternate: null,
    })
  })

  it('continue without : (bedrock syntax)', () => {
    const e = firstExpr(parse('(x > 5) ? continue'))
    expect(e).toMatchObject({
      type: 'TernaryExpression',
      consequent: { type: 'ContinueExpression' },
      alternate: null,
    })
  })

  it('break with : still works normally', () => {
    const e = firstExpr(parse('(x > 5) ? break : 0'))
    expect(e).toMatchObject({
      type: 'TernaryExpression',
      consequent: { type: 'BreakExpression' },
      alternate: { type: 'NumberLiteral', value: 0 },
    })
  })

  it('ternary without : is now allowed for any expression', () => {
    // Bedrock: ? expr without : returns 0 when false
    const e = firstExpr(parse('a ? b'))
    expect(e.type).toBe('TernaryExpression')
    expect(e.alternate).toBeNull()
  })
})
