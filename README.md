# Yosemite Compiler Compatibility Matrix

This matrix tracks the compiler/runtime contract before the full YSM -> Figura conversion pipeline exists. "Compiles" only means the code can be generated and loaded by Lua; it does not imply in-game parity.

## Status Legend

| Status | Meaning |
|---|---|
| `exact` | Intended to match YSM/Molang semantics in compiler and wasmoon tests. |
| `approx` | Usable substitute with known behavioral differences. |
| `partial` | Some syntax/API paths work, but the feature is incomplete. |
| `stub` | Deterministic default because Figura has no accessible equivalent. |
| `unknown` | Needs validation in a real Figura avatar/game context. |

## Verification Sources

| Source | Scope |
|---|---|
| `test/README.md` | Test taxonomy and confidence levels. |
| `test/generator.test.ts`, `test/compile.test.ts`, synthetic `test/controller.test.ts` | Codegen contract snapshots for Lua output shape. |
| `test/semantic/oracle.test.ts` | Expression and small-program semantics against a TypeScript oracle. |
| `test/lexer.test.ts`, `test/parser.test.ts`, `test/scopes.test.ts` | Frontend unit tests for token/AST/scope contracts. |
| `test/shim/*` | Lua shim behavior in wasmoon. |
| `test/smoke/*` | Generated Lua syntax/load smoke tests. |
| `test/corpus/builtin/` | Optional user-provided real YSM corpus; not committed. |

## Language Core

| Feature | Status | Notes |
|---|---|---|
| Literals: number/string/boolean/null | `exact` | `null` lowers to Lua `nil`. |
| Arithmetic and precedence | `exact` | Covered by parser/generator and semantic oracle tests. |
| Degree-based trig | `exact` | `sin/cos` convert args to radians; inverse trig returns degrees. |
| Comparisons | `exact` | Direct Lua comparison lowering. |
| Molang truthiness | `exact` | `nil`, `false`, and numeric `0` are false; implemented by `__shim.truthy`. |
| Ternary | `exact` | Uses `__shim.ifelse` so falsey branch values are preserved. |
| Logical `!`, `&&`, `\|\|` | `exact` | Lowered through `__shim.truthy`; result is boolean. |
| Null coalescing `??` | `exact` | Preserves `0` and `false`; only `nil/null` falls through. |
| Assignment and chained assignment | `partial` | Statement lowering and common mutation semantics are covered by the oracle; expression embedding uses IIFEs where needed. |
| Arrays/struct literals | `partial` | Struct reads and array iteration are covered by the oracle; generic array subscript indexing still needs a spec decision. |
| `loop`, `break`, `continue` | `partial` | Local control-flow semantics are covered by the oracle; game timing semantics still unvalidated. |
| `for_each` | `partial` | Array iteration, local binding, `this`, and `args[n]` are covered by the oracle. |
| Custom `fn.*` calls | `partial` | Calls lower to `__fn.*`; function registry/pack integration belongs to the converter. |
| Diagnostics/error recovery | `partial` | Parser errors exist, but user-facing diagnostics are not polished. |

## Math Shim

| Feature | Status | Notes |
|---|---|---|
| `math.sin`, `math.cos` | `exact` | Molang degrees -> Lua radians. |
| `math.asin`, `math.acos`, `math.atan`, `math.atan2` | `exact` | Lua radians -> Molang degrees. |
| `math.abs`, `ceil`, `floor`, `sqrt`, `exp`, `ln`, `min`, `max`, `mod` | `exact` | Direct Lua/JS-equivalent operations. |
| `math.pow`, `lerp`, `clamp`, `round`, `trunc`, `hermite_blend` | `exact` | Implemented in `math-shim.lua` and oracle tests. |
| `math.random`, `random_integer`, `die_roll`, `die_roll_integer` | `approx` | Uses Lua RNG; distribution/range behavior is tested, seed parity is not. |
| `lerprotate`, `min_angle` | `unknown` | Lowered to Figura helpers; needs in-game API validation. |

## Variable Scopes

| Feature | Status | Notes |
|---|---|---|
| `v.*` / `variable.*` | `exact` | Stored under `__var`; wasmoon tests cover persistence. |
| `t.*` / `temp.*` | `exact` | Stored under `__t`; frame reset is a converter/runtime integration concern. |
| `args` | `exact` | Lua array with Molang-to-Lua index shift for `args[n]`. |
| `v.roaming.*` / `variable.roaming.*` | `partial` | Config save/load helpers exist; Figura config behavior needs in-game validation. |

## Query Shim

| Feature | Status | Notes |
|---|---|---|
| Time queries | `partial` | `anim_time`/`life_time` depend on runtime-provided shim state. |
| Position, rotation, velocity, ground state | `unknown` | Mapped to Figura `player` APIs; must be checked in game. |
| Equipment/tag queries | `unknown` | Mapped where Figura exposes item data; tag parity needs game samples. |
| Camera/render queries | `unknown` | Mapped to available renderer/camera APIs where possible. |
| Debug output | `exact` | Deterministic runtime helper. |
| `all_animations_finished`, `any_animation_finished` | `stub` | Figura does not expose controller internals. |

## YSM Shim

| Feature | Status | Notes |
|---|---|---|
| Common player/body variables | `unknown` | Implemented, but actual YSM parity requires avatar validation. |
| Armor/equipment booleans | `unknown` | Requires real inventory states in game. |
| Keyboard/mouse helpers | `partial` | Lazy registration exists; key naming/context needs game validation. |
| Sync helpers | `partial` | Ping registration and rate limiting exist; multiplayer validation pending. |
| `second_order` and stateful helpers | `partial` | Runtime state exists; behavior needs corpus and visual checks. |
| `has_any_curios` | `stub` | Third-party mod API; no Figura equivalent. |
| `mod_version` | `stub` | Figura does not expose mod list/version data. |
| `rendering_in_inventory`, `rendering_in_paperdoll` | `stub` | YSM render contexts are not available in Figura. |
| `texture_name` | `stub` | YSM material name is not directly exposed. |
| Projectile owner/context variables | `partial` | Some paths lower syntactically; entity context is not validated. |

## Bone Shim

| Feature | Status | Notes |
|---|---|---|
| Model root registration | `partial` | `__shim_set_model_root()` exists; converter must call it. |
| Bone lookup/snapshot | `unknown` | wasmoon can validate syntax only; actual model tree needs Figura. |
| Transform setters/getters | `unknown` | API shape is implemented, but visual parity needs an avatar fixture. |

## Controller Compiler

| Feature | Status | Notes |
|---|---|---|
| Controller JSON parsing | `partial` | Handles Bedrock-style controller maps. |
| State transitions | `partial` | Conditions use Molang truthiness; no full animation runtime integration yet. |
| `on_entry` / `on_exit` snippets | `partial` | Compiles snippets; ordering needs game validation. |
| Blend transition values | `partial` | Parsed/emitted as state metadata; visual blend parity not validated. |
| Third-party `tlm` paths | `stub` | No first-party Figura equivalent. |

## License

MIT License
