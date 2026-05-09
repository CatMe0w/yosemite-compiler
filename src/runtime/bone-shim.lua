-- yosemite-compiler: bone transform query shim
--
-- Provides ysm.bone_rot/pos/scale/pivot_abs(name) — reads the transform
-- of a named bone from the PREVIOUS animation frame.
--
-- Auto-discovery: bones are lazily discovered from the model root.
-- Set the root once:
--     __shim_set_model_root(models.model.root)
--
-- Snapshot is automatic: first bone query each tick snapshots all known bones.
-- No manual tick hooks required.

__shim = __shim or {}

-- ---- internal state ----

-- ModelPart root for auto-discovery (set via __shim_set_model_root)
local modelRoot = nil

-- Map of bone name -> ModelPart (populated by auto-discovery or manual registration)
__shim_bone_registry = __shim_bone_registry or {}

-- Snapshot of transforms from the PREVIOUS frame.
-- { [name] = { rot = {x,y,z}, pos = {x,y,z}, scale = {x,y,z}, pivotAbs = {x,y,z} } }
__shim_bone_prev = __shim_bone_prev or {}

-- Frame counter for lazy snapshot — re-snapshot once per tick.
-- Stored on __shim so tests can reset it.
__shim._bone_last_tick = -1

-- ---- model root setup ----

--- Set the root ModelPart for bone auto-discovery.
-- Call once during script initialisation.
-- @param root  (ModelPart) The root of your model, e.g. models.model.root
function __shim_set_model_root(root)
  modelRoot = root
end

--- Manually register a bone. Only needed for deeply nested bones that
-- auto-discovery cannot resolve from the root.
-- @param name  (string) Bone name, e.g. "Head", "LeftArm"
-- @param part  (ModelPart) The Figura ModelPart object
function __shim_register_bone(name, part)
  __shim_bone_registry[name] = part
  if not __shim_bone_prev[name] then
    __shim_bone_prev[name] = {
      rot = { x = 0, y = 0, z = 0 },
      pos = { x = 0, y = 0, z = 0 },
      scale = { x = 1, y = 1, z = 1 },
      pivotAbs = { x = 0, y = 0, z = 0 },
    }
  end
end

-- ---- auto-discovery ----

-- Build a list of candidate names to try when auto-discovering bones.
-- BlockBench uses PascalCase (e.g. "LeftArm"), Molang often uses lowercase
-- or snake_case (e.g. "left_arm", "leftarm").
local function candidateNames(name)
  local variants = { name }  -- exact as written
  -- first-letter-capitalised
  variants[#variants + 1] = name:gsub("^%l", string.upper)
  -- snake_case -> PascalCase: "left_arm" -> "LeftArm"
  local pascal = name:gsub("_(%l)", function(c) return c:upper() end)
  pascal = pascal:gsub("^%l", string.upper)
  if pascal ~= variants[2] then
    variants[#variants + 1] = pascal
  end
  -- all-lowercase
  local lower = name:lower()
  if lower ~= name then
    variants[#variants + 1] = lower
  end
  return variants
end

-- Try to find a ModelPart by name from the model root.
local function discoverBone(name)
  if not modelRoot then return nil end
  for _, variant in ipairs(candidateNames(name)) do
    local ok, part = pcall(function() return modelRoot[variant] end)
    if ok and part then
      local rok, _ = pcall(function() part:getRot() end)
      if rok then return part end
    end
  end
  return nil
end

-- Ensure a bone is registered, auto-discovering if needed.
local function ensureBoneRegistered(name)
  if __shim_bone_registry[name] then return end
  local part = discoverBone(name)
  if part then
    __shim_register_bone(name, part)
  end
end

-- ---- auto-snapshot ----

-- Snapshot all registered bones if this is the first query of the frame.
local function ensureSnapshot()
  local ok, tick = pcall(world.getTime)
  if not ok then
    -- world API not available (e.g. wasmoon); snapshot each call
    tick = __shim._bone_last_tick + 1
  end
  if tick == __shim._bone_last_tick then return end
  __shim._bone_last_tick = tick

  for name, part in pairs(__shim_bone_registry) do
    local okR, r = pcall(function() return part:getRot() end)
    local okP, p = pcall(function() return part:getPos() end)
    local okS, s = pcall(function() return part:getScale() end)
    local okT, tp = pcall(function() return part:getTruePivot() end)

    __shim_bone_prev[name] = {
      rot = (okR and r) and { x = r.x, y = r.y, z = r.z } or { x = 0, y = 0, z = 0 },
      pos = (okP and p) and { x = p.x, y = p.y, z = p.z } or { x = 0, y = 0, z = 0 },
      scale = (okS and s) and { x = s.x, y = s.y, z = s.z } or { x = 1, y = 1, z = 1 },
      pivotAbs = (okT and tp) and { x = tp.x, y = tp.y, z = tp.z } or { x = 0, y = 0, z = 0 },
    }
  end
end

-- ---- query functions (called from compiled Molang code) ----

--- Get the previous-frame rotation of a bone.
-- @param  name  (string) Bone name
-- @return       table { x, y, z }
function __shim.bone_rot(name)
  ensureBoneRegistered(name)
  ensureSnapshot()
  local b = __shim_bone_prev[name]
  if not b then return { x = 0, y = 0, z = 0 } end
  return b.rot
end

--- Get the previous-frame position of a bone in model-local space.
function __shim.bone_pos(name)
  ensureBoneRegistered(name)
  ensureSnapshot()
  local b = __shim_bone_prev[name]
  if not b then return { x = 0, y = 0, z = 0 } end
  return b.pos
end

--- Get the previous-frame scale of a bone.
function __shim.bone_scale(name)
  ensureBoneRegistered(name)
  ensureSnapshot()
  local b = __shim_bone_prev[name]
  if not b then return { x = 1, y = 1, z = 1 } end
  return b.scale
end

--- Get the absolute pivot position of a bone in model-space.
function __shim.bone_pivot_abs(name)
  ensureBoneRegistered(name)
  ensureSnapshot()
  local b = __shim_bone_prev[name]
  if not b then return { x = 0, y = 0, z = 0 } end
  return b.pivotAbs
end
