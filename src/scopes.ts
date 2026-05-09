import type {
  Program,
  Statement,
  Expression,
  Identifier,
  ThisExpression,
  MemberAccess,
  FunctionCall,
  AssignmentExpression,
  BlockExpression,
} from './types/molang-ast'

export interface Diagnostic {
  level: 'error' | 'warning'
  message: string
  line: number
  col: number
}

export interface ScopeResult {
  diagnostics: Diagnostic[]
}

interface ResolverContext {
  diagnostics: Diagnostic[]
  loopDepth: number
  forEachDepth: number
  localNames: Set<string>
}

const QUERY_SCOPES = new Set(['q', 'query'])
const VARIABLE_SCOPES = new Set(['v', 'variable'])
const TEMP_SCOPES = new Set(['t', 'temp'])

const SCOPE_MAP: Record<string, import('./types/molang-ast').ScopeKind> = {
  math: 'math',
  ysm: 'ysm',
  fn: 'fn',
  ctrl: 'ctrl',
  tlm: 'tlm',
  args: 'args',
}

export function resolveScopes(program: Program): ScopeResult {
  const ctx: ResolverContext = {
    diagnostics: [],
    loopDepth: 0,
    forEachDepth: 0,
    localNames: new Set(),
  }

  for (const stmt of program.body) {
    resolveStatement(stmt, ctx)
  }

  return { diagnostics: ctx.diagnostics }
}

// statements
function resolveStatement(stmt: Statement, ctx: ResolverContext): void {
  switch (stmt.type) {
    case 'ExpressionStatement':
      resolveExpression(stmt.expression, ctx)
      break
    case 'LoopStatement':
      resolveLoop(stmt, ctx)
      break
    case 'ForEachStatement':
      resolveForEach(stmt, ctx)
      break
    case 'ReturnStatement':
      if (stmt.value) resolveExpression(stmt.value, ctx)
      break
    case 'BreakStatement':
    case 'ContinueStatement':
      if (ctx.loopDepth === 0) {
        ctx.diagnostics.push({
          level: 'error',
          message: `'${stmt.type === 'BreakStatement' ? 'break' : 'continue'}' is only valid inside a loop or for_each`,
          line: 0,
          col: 0,
        })
      }
      break
  }
}

function resolveLoop(stmt: import('./types/molang-ast').LoopStatement, ctx: ResolverContext): void {
  // resolve the count expression in the outer context
  resolveExpression(stmt.count, ctx)

  ctx.loopDepth++
  for (const s of stmt.body) {
    resolveStatement(s, ctx)
  }
  ctx.loopDepth--
}

function resolveForEach(stmt: import('./types/molang-ast').ForEachStatement, ctx: ResolverContext): void {
  resolveExpression(stmt.array, ctx)

  ctx.loopDepth++
  ctx.forEachDepth++
  ctx.localNames.add(stmt.variable)

  for (const s of stmt.body) {
    resolveStatement(s, ctx)
  }

  ctx.localNames.delete(stmt.variable)
  ctx.forEachDepth--
  ctx.loopDepth--
}

// expressions
function resolveExpression(expr: Expression, ctx: ResolverContext): void {
  switch (expr.type) {
    case 'Identifier':
      resolveIdentifier(expr, ctx, false)
      break
    case 'ThisExpression':
      resolveThis(expr, ctx)
      break
    case 'MemberAccess':
      resolveMemberAccess(expr, ctx)
      break
    case 'FunctionCall':
      resolveFunctionCall(expr, ctx)
      break
    case 'AssignmentExpression':
      resolveAssignment(expr, ctx)
      break
    case 'BreakExpression':
    case 'ContinueExpression':
      if (ctx.loopDepth === 0) {
        ctx.diagnostics.push({
          level: 'error',
          message: `'${expr.type === 'BreakExpression' ? 'break' : 'continue'}' is only valid inside a loop or for_each`,
          line: 0,
          col: 0,
        })
      }
      break
    case 'UnaryExpression':
      resolveExpression(expr.argument, ctx)
      break
    case 'BinaryExpression':
      resolveExpression(expr.left, ctx)
      resolveExpression(expr.right, ctx)
      break
    case 'TernaryExpression':
      resolveExpression(expr.condition, ctx)
      resolveExpression(expr.consequent, ctx)
      if (expr.alternate) resolveExpression(expr.alternate, ctx)
      break
    case 'CoalesceExpression':
      resolveExpression(expr.left, ctx)
      resolveExpression(expr.right, ctx)
      break
    case 'SubscriptExpression':
      resolveExpression(expr.object, ctx)
      resolveExpression(expr.index, ctx)
      break
    case 'ArrayLiteral':
      for (const el of expr.elements) resolveExpression(el, ctx)
      break
    case 'StructLiteral':
      for (const f of expr.fields) resolveExpression(f.value, ctx)
      break
    case 'BlockExpression':
      for (const s of (expr as BlockExpression).body) resolveStatement(s, ctx)
      break
    case 'NumberLiteral':
    case 'StringLiteral':
    case 'BooleanLiteral':
    case 'NullLiteral':
      break
  }
}

function resolveIdentifier(node: Identifier, ctx: ResolverContext, root: boolean): void {
  if (node.scope) return

  // for root identifiers in a member chain (e.g., v in v.x),
  // scope prefixes take precedence over local variables
  if (root && isScopePrefix(node.name)) {
    assignScope(node)
    return
  }

  if (ctx.localNames.has(node.name)) {
    node.scope = 'local'
    return
  }

  assignScope(node)

  if (node.scope === 'unknown') {
    ctx.diagnostics.push({
      level: 'warning',
      message: `Unqualified identifier '${node.name}' — assuming local scope`,
      line: 0,
      col: 0,
    })
  }
}

function isScopePrefix(name: string): boolean {
  return (
    QUERY_SCOPES.has(name) ||
    VARIABLE_SCOPES.has(name) ||
    TEMP_SCOPES.has(name) ||
    SCOPE_MAP[name] !== undefined
  )
}

function assignScope(node: Identifier): void {
  if (SCOPE_MAP[node.name]) {
    node.scope = SCOPE_MAP[node.name]
    return
  }
  if (QUERY_SCOPES.has(node.name)) {
    node.scope = 'query'
    return
  }
  if (VARIABLE_SCOPES.has(node.name)) {
    node.scope = 'variable'
    return
  }
  if (TEMP_SCOPES.has(node.name)) {
    node.scope = 'temp'
    return
  }
  node.scope = 'unknown'
}

function resolveThis(node: ThisExpression, ctx: ResolverContext): void {
  if (ctx.forEachDepth > 0) {
    node.scope = 'local'
  } else {
    ctx.diagnostics.push({
      level: 'error',
      message: "'this' is only valid inside a for_each body",
      line: 0,
      col: 0,
    })
  }
}

function resolveMemberAccess(node: MemberAccess, ctx: ResolverContext): void {
  // find and annotate the root identifier with its scope
  const root = findRoot(node)
  if (root && root.type === 'Identifier') {
    resolveIdentifier(root, ctx, true)

    // upgrade variable -> roaming when first property after root is 'roaming'
    if (root.scope === 'variable' && hasRoamingProperty(node, root)) {
      root.scope = 'roaming'
    }
  } else if (root && root.type === 'ThisExpression') {
    resolveThis(root, ctx)
  }

  // walk the object subtree (will skip already-annotated identifiers)
  resolveExpression(node.object, ctx)
}

function resolveFunctionCall(node: FunctionCall, ctx: ResolverContext): void {
  resolveExpression(node.callee, ctx)
  for (const arg of node.args) {
    resolveExpression(arg, ctx)
  }
}

function resolveAssignment(node: AssignmentExpression, ctx: ResolverContext): void {
  // resolve target first to annotate the root identifier
  resolveExpression(node.target, ctx)

  // then check: cannot assign to read-only query scope
  const root = findRoot(node.target)
  if (root && root.type === 'Identifier' && root.scope === 'query') {
    ctx.diagnostics.push({
      level: 'error',
      message: `Cannot assign to '${root.name}' — query scope is read-only`,
      line: 0,
      col: 0,
    })
  }

  resolveExpression(node.value, ctx)
}

// helpers
function findRoot(node: Expression): Expression | null {
  if (node.type === 'MemberAccess' || node.type === 'SubscriptExpression') {
    return findRoot(node.object)
  }
  if (node.type === 'FunctionCall') {
    return findRoot(node.callee)
  }
  if (node.type === 'Identifier' || node.type === 'ThisExpression') {
    return node
  }
  return null
}

function hasRoamingProperty(member: MemberAccess, root: Identifier): boolean {
  let current: Expression = member
  while (current.type === 'MemberAccess') {
    if (current.property === 'roaming') {
      if (current.object.type === 'Identifier' && current.object === root) return true
      // check one level deeper: v.roaming -> the member whose object is v has property 'roaming'
    }
    current = current.object
  }
  return false
}
