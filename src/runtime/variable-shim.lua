-- yosemite-compiler: variable scope management


-- entity-level persistent storage (survives between frames, resets on model switch / death / dimension change)
__var = __var or {}
-- pre-initialize known variable scopes so that __var.v.x = 1 works without nil errors.
__var.v = __var.v or {}
__var.variable = __var.variable or {}
__var.v.roaming = __var.v.roaming or {}
__var.variable.roaming = __var.variable.roaming or {}

-- frame-level temporary storage (wiped each TICK by the entry template)
__t = __t or {}
__t.t = __t.t or {}
__t.temp = __t.temp or {}

-- custom function arguments array
__args = __args or {}

-- roaming persistence helpers
-- called once after all roaming variables are assigned, writes to config.
-- limit: 64 keys per avatar, key name ≤ 16 chars, values are float only.
function __shim_save_roaming(tbl, prefix)
  prefix = prefix or ""
  for k, v in pairs(tbl) do
    if type(v) == "number" then
      local key = prefix .. k
      if #key <= 16 then
        config:save(key, v)
      end
    end
  end
end

-- called once before compiled code runs, restores roaming variables from config.
function __shim_load_roaming(tbl, prefix, defaults)
  prefix = prefix or ""
  defaults = defaults or {}
  for _, name in ipairs(defaults) do
    local key = prefix .. name
    local v = config:load(key)
    tbl[name] = (v ~= nil) and v or 0
  end
end
