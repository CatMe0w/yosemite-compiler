import type {
  Program,
  Statement,
  Expression,
  ExpressionStatement,
  LoopStatement,
  ForEachStatement,
  ReturnStatement,
  Identifier,
  ThisExpression,
  MemberAccess,
  FunctionCall,
  SubscriptExpression,
  UnaryExpression,
  BinaryExpression,
  TernaryExpression,
  CoalesceExpression,
  AssignmentExpression,
  ArrayLiteral,
  StructLiteral,
  BlockExpression,
  ScopeKind,
} from './types/molang-ast'

// ---- math function mappings ----

type MathMapping =
  | { type: 'wrap_args'; fn: string }     // sin(x) -> fn(math.rad(x))
  | { type: 'wrap_result'; fn: string }   // acos(x) -> math.deg(fn(x))
  | { type: 'rename'; fn: string }        // lerprotate(...) -> fn(...)
  | { type: 'custom'; handler: (args: string[]) => string }

const MATH_MAP: Record<string, MathMapping> = {
  sin: { type: 'wrap_args', fn: 'math.sin' },
  cos: { type: 'wrap_args', fn: 'math.cos' },
  asin: { type: 'wrap_result', fn: 'math.asin' },
  acos: { type: 'wrap_result', fn: 'math.acos' },
  atan: { type: 'wrap_result', fn: 'math.atan' },
  // Lua 5.4 uses math.atan(y, x) (2-arg form) instead of math.atan2
  atan2: { type: 'wrap_result', fn: 'math.atan' },
  lerprotate: { type: 'rename', fn: 'math.lerpAngle' },
  min_angle: { type: 'rename', fn: 'math.shortAngle' },
  hermite_blend: { type: 'rename', fn: '__shim.hermite_blend' },
  hermite: { type: 'rename', fn: '__shim.hermite_blend' },
  die_roll: { type: 'rename', fn: '__shim.die_roll' },
  die_roll_integer: { type: 'rename', fn: '__shim.die_roll_integer' },
  roll: { type: 'rename', fn: '__shim.die_roll' },
  rolli: { type: 'rename', fn: '__shim.die_roll_integer' },
  randomi: { type: 'rename', fn: '__shim.random_integer' },
  random_integer: { type: 'rename', fn: '__shim.random_integer' },
  // Molang uses degrees, Lua uses radians — inverse trig returns radians, convert to degrees
  ln: { type: 'rename', fn: 'math.log' },
  mod: { type: 'rename', fn: 'math.fmod' },
  pow: { type: 'rename', fn: '__shim.math_pow' },
  lerp: { type: 'rename', fn: '__shim.math_lerp' },
  random: { type: 'rename', fn: '__shim.math_random' },
  e: {
    type: 'custom',
    handler: () => 'math.exp(1)',
  },
  round: { type: 'rename', fn: '__shim.math_round' },
  ceil: { type: 'rename', fn: 'math.ceil' },
  trunc: { type: 'rename', fn: '__shim.math_trunc' },
  clamp: { type: 'rename', fn: '__shim.math_clamp' },
}

const YSM_VALUE_CONSTANTS = new Set([
  'state_continue',
  'state_stop',
  'state_pause',
  'state_bypass',
])

// ---- Generator ----

/** Where the generated code will be used: as a statement in a script, or as a value expression. */
export type GeneratorMode = 'script' | 'value'

interface LoopLabel {
  continueLabel: string
  breakLabel: string
}

export class Generator {
  private indent = ''
  private loopCounter = 0
  private labelCounter = 0
  private loopStack: LoopLabel[] = []
  private foreachVar: string | null = null

  constructor(private mode: GeneratorMode = 'value') {}

  generate(program: Program): string {
    const parts: string[] = []
    for (const stmt of program.body) {
      parts.push(this.genStatement(stmt))
    }
    return parts.join('\n')
  }

  // ---- statements ----

  private genStatement(stmt: Statement): string {
    switch (stmt.type) {
      case 'ExpressionStatement':
        return this.genExprStatement(stmt)
      case 'LoopStatement':
        return this.genLoop(stmt)
      case 'ForEachStatement':
        return this.genForEach(stmt)
      case 'ReturnStatement':
        return this.genReturn(stmt)
      case 'BreakStatement':
        return this.genBreak()
      case 'ContinueStatement':
        return this.genContinue()
    }
  }

  private genExprStatement(stmt: ExpressionStatement): string {
    // fn.foo in bare statement position -> call it (zero-arg custom function call)
    if (stmt.expression.type === 'MemberAccess' && this.isFnRoot(stmt.expression)) {
      return `${this.indent}${this.genExpr(stmt.expression)}()`
    }

    // ternary with break/continue -> convert to if-then-else with goto
    if (stmt.expression.type === 'TernaryExpression') {
      const handled = this.tryGenTernaryStatement(stmt.expression)
      if (handled) return handled
    }

    return `${this.indent}${this.genStmtExpr(stmt.expression)}`
  }

  private tryGenTernaryStatement(tern: TernaryExpression): string | null {
    const consIsCtrl = tern.consequent.type === 'BreakExpression' || tern.consequent.type === 'ContinueExpression'
    const altIsCtrl = tern.alternate
      ? (tern.alternate.type === 'BreakExpression' || tern.alternate.type === 'ContinueExpression')
      : false

    if (!consIsCtrl && !altIsCtrl) return null

    const cond = this.genCondition(tern.condition)

    // both branches are control flow; the condition still decides the target.
    if (consIsCtrl && altIsCtrl) {
      const consLabel = this.getBranchLabel(tern.consequent)
      const altLabel = this.getBranchLabel(tern.alternate!)
      return [
        `${this.indent}if ${cond} then`,
        `${this.indent}  ${consLabel}`,
        `${this.indent}else`,
        `${this.indent}  ${altLabel}`,
        `${this.indent}end`,
      ].join('\n')
    }

    if (consIsCtrl) {
      // cond ? break/continue : alt -> if cond then goto else <alt> end
      const label = this.getBranchLabel(tern.consequent)
      // bedrock: ? break omits : -> if cond then goto end (no else)
      if (!tern.alternate) {
        return [
          `${this.indent}if ${cond} then`,
          `${this.indent}  ${label}`,
          `${this.indent}end`,
        ].join('\n')
      }
      const alt = this.genStmtExpr(tern.alternate)
      return [
        `${this.indent}if ${cond} then`,
        `${this.indent}  ${label}`,
        `${this.indent}else`,
        `${this.indent}  ${alt}`,
        `${this.indent}end`,
      ].join('\n')
    }

    // cond ? cons : break/continue -> if cond then <cons> else goto end
    const label = this.getBranchLabel(tern.alternate!)
    const cons = this.genStmtExpr(tern.consequent)
    return [
      `${this.indent}if ${cond} then`,
      `${this.indent}  ${cons}`,
      `${this.indent}else`,
      `${this.indent}  ${label}`,
      `${this.indent}end`,
    ].join('\n')
  }

  private getBranchLabel(expr: Expression): string {
    if (this.loopStack.length === 0) return 'break -- (not in loop)'
    const labels = this.loopStack[this.loopStack.length - 1]!
    return expr.type === 'ContinueExpression'
      ? `goto ${labels.continueLabel}`
      : `goto ${labels.breakLabel}`
  }

  private genCondition(expr: Expression): string {
    return `__shim.truthy(${this.genExpr(expr)})`
  }

  private genLoop(stmt: LoopStatement): string {
    const count = this.genExpr(stmt.count)
    this.loopCounter++
    const ivar = this.loopCounter === 1 ? '__i' : `__i_${this.loopCounter}`
    const labels = this.pushLoop()

    const prevIndent = this.indent
    const header = `${this.indent}for ${ivar} = 1, ${count} do`
    this.indent += '  '

    const bodyLines: string[] = []
    for (const s of stmt.body) {
      bodyLines.push(this.genStatement(s))
    }

    // emit continue label just before end
    bodyLines.push(`${this.indent}::${labels.continueLabel}::`)

    this.indent = prevIndent
    const footer = `${this.indent}end`
    // emit break label just after end (goto target for break)
    const breakFooter = `${this.indent}::${labels.breakLabel}::`

    this.popLoop()

    return [header, ...bodyLines, footer, breakFooter].join('\n')
  }

  private genForEach(stmt: ForEachStatement): string {
    const arr = this.genExpr(stmt.array)
    this.loopCounter++
    const ivar = this.loopCounter === 1 ? '__i' : `__i_${this.loopCounter}`
    const labels = this.pushLoop()
    const prevForEachVar = this.foreachVar
    this.foreachVar = stmt.variable

    const prevIndent = this.indent
    const header = `${this.indent}for ${ivar}, ${stmt.variable} in ipairs(${arr}) do`
    this.indent += '  '

    const bodyLines: string[] = []
    for (const s of stmt.body) {
      bodyLines.push(this.genStatement(s))
    }

    bodyLines.push(`${this.indent}::${labels.continueLabel}::`)

    this.indent = prevIndent
    const footer = `${this.indent}end`
    const breakFooter = `${this.indent}::${labels.breakLabel}::`

    this.foreachVar = prevForEachVar
    this.popLoop()

    return [header, ...bodyLines, footer, breakFooter].join('\n')
  }

  private genReturn(stmt: ReturnStatement): string {
    if (stmt.value) {
      return `${this.indent}do return ${this.genExpr(stmt.value)} end`
    }
    return `${this.indent}do return end`
  }

  private genBreak(): string {
    if (this.loopStack.length > 0) {
      const label = this.loopStack[this.loopStack.length - 1]!
      return `${this.indent}goto ${label.breakLabel}`
    }
    return `${this.indent}break`
  }

  private genContinue(): string {
    if (this.loopStack.length > 0) {
      const label = this.loopStack[this.loopStack.length - 1]!
      return `${this.indent}goto ${label.continueLabel}`
    }
    return `${this.indent}-- continue (outside loop?)`
  }

  // ---- expressions ----

  private genExpr(expr: Expression): string {
    switch (expr.type) {
      case 'NumberLiteral':
        return expr.value.toString()
      case 'StringLiteral':
        return stringLit(expr.value)
      case 'BooleanLiteral':
        return expr.value ? 'true' : 'false'
      case 'NullLiteral':
        return 'nil'
      case 'Identifier':
        return this.genIdent(expr)
      case 'ThisExpression':
        return this.genThis(expr)
      case 'MemberAccess':
        return this.genMemberAccess(expr)
      case 'FunctionCall':
        return this.genFunctionCall(expr)
      case 'SubscriptExpression':
        return this.genSubscript(expr)
      case 'UnaryExpression':
        return this.genUnary(expr)
      case 'BinaryExpression':
        return this.genBinary(expr)
      case 'TernaryExpression':
        return this.genTernary(expr)
      case 'CoalesceExpression':
        return this.genCoalesce(expr)
      case 'AssignmentExpression':
        return this.genAssignment(expr)
      case 'BreakExpression':
        return this.genBreakExpr()
      case 'ContinueExpression':
        return this.genContinueExpr()
      case 'ArrayLiteral':
        return this.genArray(expr)
      case 'StructLiteral':
        return this.genStruct(expr)
      case 'BlockExpression':
        return this.genBlockExpr(expr)
    }
  }

  private genIdent(node: Identifier): string {
    switch (node.scope) {
      case 'args':
        return '__args'
      case 'local':
      case 'unknown':
      default:
        return node.name
    }
  }

  private genThis(node: ThisExpression): string {
    if (node.scope === 'local' && this.foreachVar) {
      return this.foreachVar
    }
    return 'nil'
  }

  private genMemberAccess(node: MemberAccess): string {
    const arrow = splitArrowMember(node)
    if (arrow) return this.genArrowExpression(arrow.lhs, arrow.rhs)

    const chain = collectChain(node)

    if (chain) {
      const { root, properties } = chain
      if (root.type === 'Identifier') {
        return this.emitScopedChain(root, properties)
      }
      if (root.type === 'ThisExpression') {
        // this.prop -> not typical but handle it
        return `${this.genThis(root)}.${properties.join('.')}`
      }
      // complex root: emit as genExpr(root).props
      return `${this.genExpr(root)}.${properties.join('.')}`
    }

    // non-pure chain (e.g., fn_call().prop, arr[idx].prop)
    return `${this.genExpr(node.object)}.${node.property}`
  }

  private emitScopedChain(root: Identifier, properties: string[]): string {
    const scope = root.scope
    const props = properties.join('.')

    switch (scope) {
      case 'query':
        // q.anim_time -> __shim.query_anim_time()
        return `__shim.query_${properties.join('_')}()`

      case 'variable':
        return `__var.${root.name}.${props}`

      case 'roaming':
        return `__var.${root.name}.${props}`

      case 'temp':
        return `__t.${root.name}.${props}`

      case 'math':
        // math.e is a Molang constant but doesn't exist in Lua math
        if (properties.length === 1 && properties[0] === 'e') return 'math.exp(1)'
        return `math.${props}`

      case 'ysm':
        if (properties.length === 1 && !YSM_VALUE_CONSTANTS.has(properties[0]!)) {
          return `__shim.${props}()`
        }
        return `__shim.${props}`

      case 'fn':
        return `__fn.${props}`

      case 'ctrl':
        return `__shim.ctrl.${props}`

      case 'tlm':
        return `__shim.tlm.${props}`

      case 'args':
        return '__args'

      case 'local':
      case 'unknown':
      default:
        return props ? `${root.name}.${props}` : root.name
    }
  }

  private genFunctionCall(node: FunctionCall): string {
    if (node.callee.type === 'MemberAccess') {
      const arrow = splitArrowMember(node.callee)
      if (arrow) {
        return this.genArrowExpression(arrow.lhs, {
          type: 'FunctionCall',
          callee: arrow.rhs,
          args: node.args,
        })
      }
    }

    // check for math function mappings
    if (node.callee.type === 'MemberAccess') {
      const chain = collectChain(node.callee)
      if (chain && chain.root.type === 'Identifier' && chain.root.scope === 'math') {
        const mathFunc = chain.properties[chain.properties.length - 1]
        if (mathFunc) {
          const mapping = MATH_MAP[mathFunc]
          if (mapping) {
            return this.emitMathCall(mapping, node)
          }
        }
      }
    }

    // check for fn.foo() custom function call
    if (node.callee.type === 'MemberAccess') {
      const chain = collectChain(node.callee)
      if (chain && chain.root.type === 'Identifier' && chain.root.scope === 'fn') {
        return this.emitFnCall(chain.root, chain.properties, node)
      }
    }

    // check for ysm.foo() shim call. Bare ysm.foo value access auto-calls in
    // emitScopedChain(), but explicit calls must not become __shim.foo()(...).
    if (node.callee.type === 'MemberAccess') {
      const chain = collectChain(node.callee)
      if (chain && chain.root.type === 'Identifier' && chain.root.scope === 'ysm') {
        const shimPath = chain.properties.join('.')
        const args = node.args.map(a => this.genExpr(a)).join(', ')
        return `__shim.${shimPath}(${args})`
      }
    }

    // check for query.foo() function call — must handle before generic fallthrough
    // to avoid double-parentheses: emitScopedChain adds () for query, but we have real args here
    if (node.callee.type === 'MemberAccess') {
      const chain = collectChain(node.callee)
      if (chain && chain.root.type === 'Identifier' && chain.root.scope === 'query') {
        const fnName = `__shim.query_${chain.properties.join('_')}`
        const args = node.args.map(a => this.genExpr(a)).join(', ')
        return `${fnName}(${args})`
      }
    }

    // check for ctrl.foo() function call — emitScopedChain doesn't add () for ctrl,
    // but we intercept here so ctrl func calls go through emitCtrlCall for future extensibility
    if (node.callee.type === 'MemberAccess') {
      const chain = collectChain(node.callee)
      if (chain && chain.root.type === 'Identifier' && chain.root.scope === 'ctrl') {
        return this.emitCtrlCall(chain.properties, node)
      }
    }

    // generic function call
    const callee = this.genExpr(node.callee)
    const args = node.args.map(a => this.genExpr(a)).join(', ')
    return `${callee}(${args})`
  }

  private emitMathCall(mapping: MathMapping, node: FunctionCall): string {
    const args = node.args.map(a => this.genExpr(a))

    switch (mapping.type) {
      case 'wrap_args':
        // sin(x) -> math.sin(math.rad(x))  [if 1 arg]
        // atan2(y, x) -> math.atan2(math.rad(y), math.rad(x))  [wait, atan2 takes coords, not angles]
        // Actually only sin/cos need arg wrapping. asin/acos/atan/atan2 wrap result.
        return `${mapping.fn}(${args.map(a => `math.rad(${a})`).join(', ')})`

      case 'wrap_result':
        // acos(x) -> math.deg(math.acos(x))
        return `math.deg(${mapping.fn}(${args.join(', ')}))`

      case 'rename':
        // lerprotate(s,e,t) -> math.lerpAngle(s,e,t)
        return `${mapping.fn}(${args.join(', ')})`

      case 'custom':
        return mapping.handler(args)
    }
  }

  private emitFnCall(root: Identifier, properties: string[], node: FunctionCall): string {
    const fnPath = properties.join('.')
    const args = node.args.map(a => this.genExpr(a)).join(', ')
    return `__fn.${fnPath}(${args})`
  }

  private emitCtrlCall(properties: string[], node: FunctionCall): string {
    const ctrlPath = properties.join('.')
    const args = node.args.map(a => this.genExpr(a)).join(', ')
    return `__shim.ctrl.${ctrlPath}(${args})`
  }

  private genSubscript(node: SubscriptExpression): string {
    return `__shim.molang_index(${this.genExpr(node.object)}, ${this.genExpr(node.index)})`
  }

  private genUnary(node: UnaryExpression): string {
    const arg = this.genExpr(node.argument)
    if (node.operator === '!') {
      return `not __shim.truthy(${arg})`
    }
    return `-${arg}`
  }

  private genBinary(node: BinaryExpression): string {
    const opPrec = binPrec(node.operator)
    let left = this.genExpr(node.left)
    let right = this.genExpr(node.right)

    if (node.left.type === 'BinaryExpression' && binPrec(node.left.operator) < opPrec) {
      left = `(${left})`
    }
    if (node.right.type === 'BinaryExpression' && binPrec(node.right.operator) < opPrec) {
      right = `(${right})`
    }
    // also handle coalesce: ?? has very low precedence, so wrap if it appears inside another op
    if (node.left.type === 'CoalesceExpression') left = `(${left})`
    if (node.right.type === 'CoalesceExpression') right = `(${right})`

    if (node.operator === '&&') {
      return `(__shim.truthy(${left}) and __shim.truthy(${right}))`
    }
    if (node.operator === '||') {
      return `(__shim.truthy(${left}) or __shim.truthy(${right}))`
    }

    const op = BIN_OP[node.operator] ?? node.operator
    return `${left} ${op} ${right}`
  }

  private genTernary(node: TernaryExpression): string {
    const cond = this.genExpr(node.condition)
    const cons = this.genExpr(node.consequent)
    // ? break / ? continue without : → handled by tryGenTernaryStatement.
    // ? expr without : → condition ? value : 0
    if (!node.alternate) {
      // Break/continue in expression position → nil (catch-all fallback)
      if (cons === 'nil' && (node.consequent.type === 'BreakExpression' || node.consequent.type === 'ContinueExpression')) {
        return 'nil'
      }
      return `__shim.ifelse(${cond}, ${cons}, 0)`
    }
    const alt = this.genExpr(node.alternate)
    return `__shim.ifelse(${cond}, ${cons}, ${alt})`
  }

  private genCoalesce(node: CoalesceExpression): string {
    const left = this.genExpr(node.left)
    // Assignment in expression context (a ?? (b = c)):
    // Lua cannot embed assignment as an expression. Use an IIFE to evaluate,
    // assign, and return the value.  (function() local _v=c; b=_v; return _v end)()
    if (node.right.type === 'AssignmentExpression') {
      return this.genCoalesceWithAssignment(left, node.right)
    }
    const right = this.genExpr(node.right)
    return this.genNilCoalesce(left, right)
  }

  private genNilCoalesce(left: string, right: string): string {
    return `(function() local __v = ${left}; if __v ~= nil then return __v else return ${right} end end)()`
  }

  private genCoalesceWithAssignment(left: string, assign: AssignmentExpression): string {
    // Collect the assignment chain: a ?? (b = c) → pairs=[{b,c}]
    // a ?? (b = c = d) → pairs=[{b,c}, {c,d}], emit: c = d; b = c; return c
    const pairs: { target: string; value: string }[] = []
    let cur: Expression = assign
    while (cur.type === 'AssignmentExpression') {
      pairs.push({
        target: this.genAssignmentTarget(cur.target),
        value: cur.value.type === 'AssignmentExpression'
          ? this.genExpr(cur.value.target)
          : this.genExpr(cur.value),
      })
      cur = cur.value
    }
    pairs.reverse()
    const stmts = pairs.map(p => `${p.target} = ${p.value}`).join('; ')
    const result = pairs[pairs.length - 1]!.target
    return this.genNilCoalesce(left, `(function() ${stmts}; return ${result} end)()`)
  }

  private genAssignment(node: AssignmentExpression): string {
    if (node.target.type === 'MemberAccess') {
      const arrow = splitArrowMember(node.target)
      if (arrow) return this.genArrowAssignment(arrow.lhs, arrow.rhs, node.value)
    }

    // Molang chained assignment a = b = 0 → Lua: b = 0; a = b
    // Lua assignment is a statement, not an expression, so decompose the chain.
    if (node.value.type === 'AssignmentExpression') {
      return this.genAssignmentChain(node)
    }
    const target = this.genAssignmentTarget(node.target)
    const value = this.genExpr(node.value)
    return `${target} = ${value}`
  }

  private genAssignmentChain(node: AssignmentExpression): string {
    // Collect [target, value] pairs top-down, then emit innermost-first.
    const pairs: { target: string; value: string }[] = []
    let cur: Expression = node
    while (cur.type === 'AssignmentExpression') {
      pairs.push({
        target: this.genAssignmentTarget(cur.target),
        value: cur.value.type === 'AssignmentExpression'
          ? this.genExpr(cur.value.target)
          : this.genExpr(cur.value),
      })
      cur = cur.value
    }
    pairs.reverse()
    return pairs.map(p => `${p.target} = ${p.value}`).join('\n')
  }

  private genBreakExpr(): string {
    // break in expression position is handled by tryGenTernaryStatement at the statement level.
    // If it reaches here (nested inside another expression), emit nil as a fallback.
    return 'nil'
  }

  private genContinueExpr(): string {
    return 'nil'
  }

  private genArray(node: ArrayLiteral): string {
    const elems = node.elements.map(e => this.genExpr(e)).join(', ')
    return `{${elems}}`
  }

  private genStruct(node: StructLiteral): string {
    const fields = node.fields.map(f => `${f.key} = ${this.genExpr(f.value)}`).join(', ')
    return `{${fields}}`
  }

  private genAssignmentTarget(target: Expression): string {
    if (target.type === 'SubscriptExpression') {
      const object = this.genExpr(target.object)
      const index = this.genExpr(target.index)
      return `${object}[__shim.molang_index_key(${object}, ${index})]`
    }
    return this.genExpr(target)
  }

  private genArrowExpression(lhs: Expression, rhs: Expression): string {
    return `__shim.with_entity(${this.genExpr(lhs)}, function() return ${this.genExpr(rhs)} end)`
  }

  private genArrowAssignment(lhs: Expression, rhsTarget: Expression, value: Expression): string {
    const rhsAssign: AssignmentExpression = {
      type: 'AssignmentExpression',
      target: rhsTarget,
      value,
    }
    const body = this.genAssignment(rhsAssign).replace(/\n/g, '; ')
    return `__shim.with_entity(${this.genExpr(lhs)}, function() ${body}; return ${this.genExpr(rhsTarget)} end)`
  }

  /** Generate a statement block as an IIFE: (function() stmts; return val; end)() */
  private genBlockExpr(expr: BlockExpression): string {
    const body = expr.body.map(s => this.genStatement(s)).join('; ')
    return `(function() ${body} end)()`
  }

  /** Generate an expression and ensure it is valid as a Lua statement. */
  private genStmtExpr(expr: Expression): string {
    const code = this.genExpr(expr)
    if (expr.type === 'FunctionCall') return code
    if (expr.type === 'AssignmentExpression') return code
    // Ternary without break/continue generates __shim.ifelse() which IS a function call
    if (expr.type === 'TernaryExpression') return code
    // In value mode (compileValue, controller conditions) bare expressions are
    // used as values embedded in larger expressions — don't wrap.
    if (this.mode === 'value') return code
    return `local _ = ${code}`
  }

  // ---- helpers ----

  private pushLoop(): LoopLabel {
    this.labelCounter++
    const labels: LoopLabel = {
      continueLabel: `__continue_${this.labelCounter}`,
      breakLabel: `__break_${this.labelCounter}`,
    }
    this.loopStack.push(labels)
    return labels
  }

  private popLoop(): void {
    this.loopStack.pop()
  }

  private isFnRoot(node: MemberAccess): boolean {
    const chain = collectChain(node)
    return !!(chain && chain.root.type === 'Identifier' && chain.root.scope === 'fn')
  }
}

// ---- helpers ----

function stringLit(value: string): string {
  // Lua supports both ' and " for strings. Use "..." and escape specials.
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\t/g, '\\t')
  return `"${escaped}"`
}

const BIN_OP: Record<string, string> = {
  '&&': 'and',
  '||': 'or',
  '!=': '~=',
  '**': '^',
}

// precedence values for binPrec (lower = looser, matching parser Prec enum order)
const BIN_PREC: Record<string, number> = {
  '||': 4, '&&': 5,
  '==': 6, '!=': 6,
  '<': 7, '>': 7, '<=': 7, '>=': 7,
  '+': 8, '-': 8,
  '*': 9, '/': 9, '%': 9,
  '^': 11,
}

function binPrec(op: string): number {
  return BIN_PREC[op] ?? 0
}

function collectChain(expr: Expression): { root: Identifier | ThisExpression; properties: string[] } | null {
  const properties: string[] = []
  let current: Expression = expr
  while (current.type === 'MemberAccess') {
    properties.unshift(current.property)
    current = current.object
  }
  if (current.type === 'Identifier' || current.type === 'ThisExpression') {
    return { root: current, properties }
  }
  return null
}

interface AccessLink {
  property: string
  viaArrow: boolean
}

function splitArrowMember(expr: MemberAccess): { lhs: Expression; rhs: Expression } | null {
  const { root, links } = collectAccessLinks(expr)
  const arrowIndex = links.findIndex(link => link.viaArrow)
  if (arrowIndex < 0) return null

  const arrowLink = links[arrowIndex]!
  const lhs = buildAccessChain(root, links.slice(0, arrowIndex))
  const rhsRoot = scopedIdentifier(arrowLink.property)
  const rhs = buildAccessChain(rhsRoot, links.slice(arrowIndex + 1))
  return { lhs, rhs }
}

function collectAccessLinks(expr: MemberAccess): { root: Expression; links: AccessLink[] } {
  const links: AccessLink[] = []
  let current: Expression = expr
  while (current.type === 'MemberAccess') {
    links.unshift({
      property: current.property,
      viaArrow: current.viaArrow === true,
    })
    current = current.object
  }
  return { root: current, links }
}

function buildAccessChain(root: Expression, links: AccessLink[]): Expression {
  return links.reduce<Expression>((object, link) => ({
    type: 'MemberAccess',
    object,
    property: link.property,
    ...(link.viaArrow ? { viaArrow: true } : {}),
  }), root)
}

function scopedIdentifier(name: string): Identifier {
  const node: Identifier = { type: 'Identifier', name }
  const scope = scopeForRootName(name)
  if (scope) node.scope = scope
  return node
}

function scopeForRootName(name: string): ScopeKind | undefined {
  switch (name) {
    case 'q':
    case 'query':
      return 'query'
    case 'v':
    case 'variable':
      return 'variable'
    case 't':
    case 'temp':
      return 'temp'
    case 'math':
    case 'ysm':
    case 'fn':
    case 'ctrl':
    case 'tlm':
    case 'args':
      return name
    default:
      return undefined
  }
}
