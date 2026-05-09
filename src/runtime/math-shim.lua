-- yosemite-compiler: math shim

__shim = __shim or {}

-- Hermite curve interpolation: 3x^2 - 2x^3
-- Input range [0, 1] produces a smooth S-curve.
function __shim.hermite_blend(v)
  return 3 * v * v - 2 * v * v * v
end

-- Sum of num random floats in [low, high]
function __shim.die_roll(num, low, high)
  local sum = 0
  for _ = 1, num do
    sum = sum + math.random() * (high - low) + low
  end
  return sum
end

-- Sum of num random integers in [low, high] (inclusive)
function __shim.die_roll_integer(num, low, high)
  local sum = 0
  for _ = 1, num do
    sum = sum + math.random(low, high)
  end
  return sum
end

-- Random integer in [low, high] (inclusive)
-- Uses math.random() for consistent behavior with non-integer bounds.
function __shim.random_integer(low, high)
  return math.floor(math.random() * (high - low + 1) + low)
end

-- Linear interpolation: start + (end_ - start) * t
function __shim.math_lerp(start, end_, t)
  return start + (end_ - start) * t
end

-- Power function (delegates to Lua ^ operator)
function __shim.math_pow(base, exponent)
  return base ^ exponent
end

-- Random float in [low, high] (Molang random returns a float)
function __shim.math_random(low, high)
  return math.random() * (high - low) + low
end

-- Round to nearest integer
function __shim.math_round(value)
  return math.floor(value + 0.5)
end

-- Truncate toward zero
function __shim.math_trunc(value)
  if value >= 0 then
    return math.floor(value)
  else
    return math.ceil(value)
  end
end

-- Clamp value between min and max
function __shim.math_clamp(value, min, max)
  return math.max(min, math.min(max, value))
end

-- Molang conditions treat nil, false, and numeric 0 as false.
function __shim.truthy(value)
  return value ~= nil and value ~= false and value ~= 0
end

-- Ternary: avoids Lua's "a and b or c" trap where b can be falsy.
function __shim.ifelse(cond, a, b)
  if __shim.truthy(cond) then return a else return b end
end

-- Molang arrays are 0-indexed. Numeric indexes are cast to integers, clamped
-- at 0 for negative values, and wrapped by array size for large values.
function __shim.molang_index_key(tbl, index)
  if type(index) ~= "number" then return index end
  local i = math.modf(index)
  if i < 0 then i = 0 end

  if type(tbl) ~= "table" then return i + 1 end
  local len = #tbl
  if len > 0 then i = i % len end
  return i + 1
end

function __shim.molang_index(tbl, index)
  if type(tbl) ~= "table" then return nil end
  return tbl[__shim.molang_index_key(tbl, index)]
end

-- Evaluate an expression against another entity context for Molang's arrow
-- operator. In Figura tests this falls back to just running the callback.
function __shim.with_entity(entity, callback)
  local oldEntity = __shim._entity
  local oldPlayer = player

  if entity ~= nil then
    __shim._entity = entity
    player = entity
  end

  local ok, result = pcall(callback)
  __shim._entity = oldEntity
  player = oldPlayer

  if not ok then error(result) end
  return result
end
