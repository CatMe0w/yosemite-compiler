import { describe, it, expect } from 'vitest'
import { Parser } from '../src/parser'
import { resolveScopes } from '../src/scopes'
import type { Program, Expression, Identifier } from '../src/types/molang-ast'
import type { Diagnostic } from '../src/scopes'

function resolve(input: string) {
  const program = Parser.parse(input)
  return resolveScopes(program)
}

function firstIdent(program: Program): Identifier | null {
  function findIdent(expr: Expression): Identifier | null {
    if (expr.type === 'Identifier') return expr
    if (expr.type === 'MemberAccess' || expr.type === 'SubscriptExpression') {
      return findIdent(expr.object)
    }
    if (expr.type === 'FunctionCall') {
      return findIdent(expr.callee)
    }
    return null
  }
  const stmt = program.body[0]
  if (!stmt || stmt.type !== 'ExpressionStatement') return null
  return findIdent(stmt.expression)
}

function errors(diags: Diagnostic[]): Diagnostic[] {
  return diags.filter(d => d.level === 'error')
}

function warnings(diags: Diagnostic[]): Diagnostic[] {
  return diags.filter(d => d.level === 'warning')
}

describe('scope resolution', () => {
  it('query scope via q. prefix', () => {
    const { diagnostics } = resolve('q.anim_time')
    expect(errors(diagnostics)).toHaveLength(0)
    const ident = firstIdent(Parser.parse('q.anim_time'))
    expect(ident?.scope).toBeUndefined() // not annotated until resolveScopes
  })

  it('annotates query scope on root identifier', () => {
    const program = Parser.parse('q.anim_time')
    resolveScopes(program)
    const ident = firstIdent(program)
    expect(ident?.scope).toBe('query')
  })

  it('annotates variable scope', () => {
    const program = Parser.parse('v.x')
    resolveScopes(program)
    expect(firstIdent(program)?.scope).toBe('variable')
  })

  it('annotates variable scope via full prefix', () => {
    const program = Parser.parse('variable.jump')
    resolveScopes(program)
    expect(firstIdent(program)?.scope).toBe('variable')
  })

  it('annotates temp scope', () => {
    const program = Parser.parse('t.x')
    resolveScopes(program)
    expect(firstIdent(program)?.scope).toBe('temp')
  })

  it('annotates temp scope via full prefix', () => {
    const program = Parser.parse('temp.y')
    resolveScopes(program)
    expect(firstIdent(program)?.scope).toBe('temp')
  })

  it('upgrades variable to roaming when v.roaming.x', () => {
    const program = Parser.parse('v.roaming.x')
    resolveScopes(program)
    expect(firstIdent(program)?.scope).toBe('roaming')
  })

  it('upgrades variable to roaming when variable.roaming.x', () => {
    const program = Parser.parse('variable.roaming.x')
    resolveScopes(program)
    expect(firstIdent(program)?.scope).toBe('roaming')
  })

  it('v.roaming without further property still upgrades to roaming', () => {
    const program = Parser.parse('v.roaming')
    resolveScopes(program)
    expect(firstIdent(program)?.scope).toBe('roaming')
  })

  it('v.x does NOT upgrade to roaming', () => {
    const program = Parser.parse('v.x')
    resolveScopes(program)
    expect(firstIdent(program)?.scope).toBe('variable')
  })

  it('annotates math scope', () => {
    const program = Parser.parse('math.sin(x)')
    resolveScopes(program)
    const ident = firstIdent(program)
    expect(ident?.scope).toBe('math')
  })

  it('annotates ysm scope', () => {
    const program = Parser.parse('ysm.particle("a", 0, 0, 0)')
    resolveScopes(program)
    expect(firstIdent(program)?.scope).toBe('ysm')
  })

  it('annotates fn scope', () => {
    const program = Parser.parse('fn.my_func(1)')
    resolveScopes(program)
    expect(firstIdent(program)?.scope).toBe('fn')
  })

  it('annotates ctrl scope', () => {
    const program = Parser.parse('ctrl.idle')
    resolveScopes(program)
    expect(firstIdent(program)?.scope).toBe('ctrl')
  })

  it('annotates tlm scope', () => {
    const program = Parser.parse('tlm.is_begging')
    resolveScopes(program)
    expect(firstIdent(program)?.scope).toBe('tlm')
  })

  it('annotates args scope', () => {
    const program = Parser.parse('args[0]')
    resolveScopes(program)
    expect(firstIdent(program)?.scope).toBe('args')
  })
})

describe('local variables', () => {
  it('annotates for_each variable as local', () => {
    const program = Parser.parse('for_each(item, arr, { v.x = item; })')
    resolveScopes(program)
    // find 'item' identifier inside the for_each body
    const forEach = program.body[0]
    if (forEach?.type !== 'ForEachStatement') throw new Error('Expected ForEachStatement')
    const assignStmt = forEach.body[0]
    if (assignStmt?.type !== 'ExpressionStatement') throw new Error('Expected ExpressionStatement')
    const assign = assignStmt.expression
    if (assign.type !== 'AssignmentExpression') throw new Error('Expected AssignmentExpression')
    // the value is 'item' — should be local
    if (assign.value.type !== 'Identifier') throw new Error('Expected Identifier')
    expect(assign.value.scope).toBe('local')
  })

  it('loop variable does not create a local binding', () => {
    // loop(N, { ... }) doesn't declare variables — only for_each does
    const { diagnostics } = resolve('loop(3, { v.x = v.x + 1; })')
    expect(errors(diagnostics)).toHaveLength(0)
  })

  it('annotates this as local inside for_each', () => {
    const program = Parser.parse('for_each(v, arr, { v.x = this; })')
    resolveScopes(program)
    const forEach = program.body[0]
    if (forEach?.type !== 'ForEachStatement') throw new Error('Expected ForEachStatement')
    const stmt = forEach.body[0]
    if (stmt?.type !== 'ExpressionStatement') throw new Error('Expected ExpressionStatement')
    const assign = stmt.expression
    if (assign.type !== 'AssignmentExpression') throw new Error('Expected AssignmentExpression')
    if (assign.value.type !== 'ThisExpression') throw new Error('Expected ThisExpression')
    expect(assign.value.scope).toBe('local')
  })
})

describe('semantic validation', () => {
  it('this outside for_each is an error', () => {
    const { diagnostics } = resolve('v.x = this')
    expect(errors(diagnostics)).toHaveLength(1)
    expect(errors(diagnostics)[0]!.message).toContain('this')
  })

  it('this inside for_each is ok', () => {
    const { diagnostics } = resolve('for_each(v, arr, { v.x = this; })')
    expect(errors(diagnostics)).toHaveLength(0)
  })

  it('break outside loop is an error', () => {
    const { diagnostics } = resolve('break')
    expect(errors(diagnostics)).toHaveLength(1)
    expect(errors(diagnostics)[0]!.message).toContain('break')
  })

  it('continue outside loop is an error', () => {
    const { diagnostics } = resolve('continue')
    expect(errors(diagnostics)).toHaveLength(1)
    expect(errors(diagnostics)[0]!.message).toContain('continue')
  })

  it('break inside loop is ok', () => {
    const { diagnostics } = resolve('loop(3, { break; })')
    expect(errors(diagnostics)).toHaveLength(0)
  })

  it('continue inside loop is ok', () => {
    const { diagnostics } = resolve('loop(3, { continue; })')
    expect(errors(diagnostics)).toHaveLength(0)
  })

  it('break expression outside loop is an error', () => {
    const { diagnostics } = resolve('(x > 5) ? break : 0')
    expect(errors(diagnostics)).toHaveLength(1)
  })

  it('break expression inside loop is ok', () => {
    const { diagnostics } = resolve('loop(3, { (x > 5) ? break : 0; })')
    expect(errors(diagnostics)).toHaveLength(0)
  })

  it('continue expression inside loop is ok', () => {
    const { diagnostics } = resolve('loop(3, { (x > 5) ? continue : 0; })')
    expect(errors(diagnostics)).toHaveLength(0)
  })

  it('assignment to query scope is an error', () => {
    const { diagnostics } = resolve('q.anim_time = 0')
    expect(errors(diagnostics)).toHaveLength(1)
    expect(errors(diagnostics)[0]!.message).toContain('read-only')
  })

  it('assignment to variable scope is ok', () => {
    const { diagnostics } = resolve('v.x = 1')
    expect(errors(diagnostics)).toHaveLength(0)
  })

  it('assignment to temp scope is ok', () => {
    const { diagnostics } = resolve('t.x = 1')
    expect(errors(diagnostics)).toHaveLength(0)
  })
})

describe('nested contexts', () => {
  it('break in nested loop is ok', () => {
    const { diagnostics } = resolve('loop(3, { loop(2, { break; }); })')
    expect(errors(diagnostics)).toHaveLength(0)
  })

  it('this in nested for_each is ok', () => {
    const { diagnostics } = resolve('for_each(a, arr, { for_each(b, a, { v.x = this; }); })')
    expect(errors(diagnostics)).toHaveLength(0)
  })

  it('this is only valid in the innermost for_each', () => {
    // 'this' refers to the innermost for_each's loop variable
    const { diagnostics } = resolve('for_each(a, arr, { for_each(b, a, { v.x = this; }); })')
    expect(errors(diagnostics)).toHaveLength(0)
  })
})

describe('unqualified identifiers', () => {
  it('warns on unknown unqualified identifier', () => {
    const { diagnostics } = resolve('foo')
    expect(warnings(diagnostics)).toHaveLength(1)
    expect(warnings(diagnostics)[0]!.message).toContain('foo')
  })

  it('does not warn on known scope prefixes', () => {
    const { diagnostics } = resolve('v.x + t.y + q.z')
    expect(warnings(diagnostics)).toHaveLength(0)
  })
})

describe('roaming edge cases', () => {
  it('v.roaming.x.y deep chain keeps roaming scope', () => {
    const program = Parser.parse('v.roaming.x.y')
    resolveScopes(program)
    expect(firstIdent(program)?.scope).toBe('roaming')
  })

  it('variable.roaming upgrades to roaming', () => {
    const program = Parser.parse('variable.roaming.x')
    resolveScopes(program)
    expect(firstIdent(program)?.scope).toBe('roaming')
  })

  it('deeper roaming does NOT trigger upgrade', () => {
    // a.b.roaming.x — roaming is NOT directly on the root 'a'
    const program = Parser.parse('a.b.roaming.x')
    resolveScopes(program)
    // 'a' is unknown scope, not roaming
    expect(firstIdent(program)?.scope).toBe('unknown')
  })
})
