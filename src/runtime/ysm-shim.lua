-- yosemite-compiler: ysm shim
-- Maps YSM-Molang ysm.* to Figura Lua APIs.

__shim = __shim or {}

-- ---- helpers ----

local slotIndex = {
  mainhand = 1,
  offhand = 2,
  feet = 3,
  legs = 4,
  chest = 5,
  head = 6,
}

local function getSlotItem(slotType)
  local idx = slotIndex[slotType]
  if not idx then return nil end
  return player:getItem(idx)
end

local function getHeldItemStr(slotType)
  if slotType == "offhand" then return player:getHeldItem(true) end
  return player:getHeldItem(false)
end

-- attribute cache — Figura doesn't expose attributes directly, parse from NBT
local function getAttribute(id)
  local nbt = player:getNbt()
  if not nbt or not nbt.Attributes then return 0 end
  for _, attr in ipairs(nbt.Attributes) do
    if attr.Name == id then return attr.Base or 0 end
  end
  return 0
end

-- per-tick state
local ysmSoundRefs = {}
local ysmLastDelta = 0

-- ---- equipment / armor detection ----

function __shim.has_helmet()
  local item = player:getItem(6)
  return item and item:getID() ~= "minecraft:air"
end

function __shim.has_chest_plate()
  local item = player:getItem(5)
  return item and item:getID() ~= "minecraft:air"
end

function __shim.has_leggings()
  local item = player:getItem(4)
  return item and item:getID() ~= "minecraft:air"
end

function __shim.has_boots()
  local item = player:getItem(3)
  return item and item:getID() ~= "minecraft:air"
end

function __shim.has_mainhand()
  local item = player:getHeldItem(false)
  return item and item:getID() ~= "minecraft:air"
end

function __shim.has_offhand()
  local item = player:getHeldItem(true)
  return item and item:getID() ~= "minecraft:air"
end

function __shim.has_elytra()
  local item = player:getItem(5)
  return item and item:getID() == "minecraft:elytra"
end

function __shim.is_riptide()
  return player:riptideSpinning()
end

function __shim.armor_value()
  return player:getArmor()
end

-- ---- head / view tracking ----

function __shim.head_yaw()
  return player:getRot().y
end

function __shim.head_pitch()
  return player:getRot().x
end

function __shim.elytra_rot_x()
  -- elytra rotation is internal to Minecraft; approximate from player rotation
  return player:getRot().x
end

function __shim.elytra_rot_y()
  return player:getRot().y
end

function __shim.elytra_rot_z()
  return 0
end

function __shim.person_view()
  if renderer:isFirstPerson() then return 0 end
  -- check if third-person front (2) or back (1) — default to 1 (back)
  return 1
end

-- ---- ysm player state ----

function __shim.food_level()
  return player:getFood()
end

function __shim.is_close_eyes()
  -- blink every ~4 seconds (80 ticks). Use time-based approximation.
  return (world.getTime() % 80) < 2
end

function __shim.on_ladder()
  return player:isClimbing()
end

function __shim.ladder_facing()
  -- ladder facing is N/E/S/W based on the block's orientation property
  local pos = player:getPos()
  local below = world.getBlockState(pos.x, pos.y - 0.5, pos.z)
  if below and below.properties and below.properties.facing then
    -- return cardinal direction code
    local f = below.properties.facing
    if f == "south" then return 0
    elseif f == "west" then return 1
    elseif f == "north" then return 2
    elseif f == "east" then return 3
    end
  end
  return 0
end

function __shim.is_open_air()
  return world.isOpenSky(player:getPos())
end

function __shim.eye_in_water()
  return player:isUnderwater()
end

function __shim.fps()
  return client.getFPS()
end

function __shim.rendering_in_inventory()
  -- YSM models rendered in inventory/GUI contexts
  -- Figura doesn't expose this directly; return false
  return false
end

function __shim.rendering_in_paperdoll()
  return false
end

function __shim.first_person_mod_hide()
  return false
end

-- ---- dimensional / world ----

function __shim.dimension_name()
  return player:getDimensionName()
end

function __shim.weather()
  -- 0: clear, 1: rain/snow, 2: thunder/blizzard
  if world.isThundering() then return 2 end
  if world.getRainGradient() > 0 then return 1 end
  return 0
end

function __shim.block_light()
  local p = player:getPos()
  return world.getBlockLightLevel(p.x, p.y - 0.5, p.z)
end

function __shim.sky_light()
  local p = player:getPos()
  return world.getSkyLightLevel(p.x, p.y - 0.5, p.z)
end

function __shim.biome_category()
  local biome = world.getBiome(player:getPos())
  if not biome then return "" end
  -- YSM biome_category values depend on the biome tags
  -- approximate from biome precipitation/temperature
  local tags = biome:getTags()
  if not tags then return "" end
  -- return the first "meaningful" tag or the biome's precipitation type
  return biome:getPrecipitation() or ""
end

-- ---- player body state ----

function __shim.frozen_ticks()
  return player:getFrozenTicks()
end

function __shim.air_supply()
  local nbt = player:getNbt()
  return nbt and nbt.Air or 300
end

function __shim.arrow_count()
  return player:getArrowCount()
end

function __shim.stinger_count()
  return player:getStingerCount()
end

function __shim.texture_name()
  -- YSM texture name — not directly available in Figura
  -- Figura uses the skin texture from the player's profile
  return ""
end

-- ---- shoulder parrots ----

function __shim.has_left_shoulder_parrot()
  local entity = player:getShoulderEntity(false)
  return entity ~= nil
end

function __shim.has_right_shoulder_parrot()
  local entity = player:getShoulderEntity(true)
  return entity ~= nil
end

function __shim.left_shoulder_parrot_variant()
  local entity = player:getShoulderEntity(false)
  return entity and entity.id or ""
end

function __shim.right_shoulder_parrot_variant()
  local entity = player:getShoulderEntity(true)
  return entity and entity.id or ""
end

-- ---- entity attributes ----

function __shim.attack_damage()
  return getAttribute("minecraft:generic.attack_damage")
end

function __shim.attack_speed()
  return getAttribute("minecraft:generic.attack_speed")
end

function __shim.attack_knockback()
  return getAttribute("minecraft:generic.attack_knockback")
end

function __shim.movement_speed()
  return getAttribute("minecraft:generic.movement_speed")
end

function __shim.knockback_resistance()
  return getAttribute("minecraft:generic.knockback_resistance")
end

function __shim.luck()
  return getAttribute("minecraft:generic.luck")
end

function __shim.block_reach()
  return getAttribute("minecraft:generic.block_interaction_range")
end

function __shim.entity_reach()
  return getAttribute("minecraft:generic.entity_interaction_range")
end

function __shim.swim_speed()
  return getAttribute("minecraft:generic.water_movement_efficiency")
end

function __shim.entity_gravity()
  return getAttribute("minecraft:generic.gravity")
end

function __shim.step_height_addition()
  return getAttribute("minecraft:generic.step_height")
end

function __shim.nametag_distance()
  return getAttribute("minecraft:generic.follow_range")
end

-- ---- equipped enchantment / effect level ----

function __shim.equipped_enchantment_level(slotType, ...)
  local item = getSlotItem(slotType)
  if not item then return 0 end
  local ids = {...}
  if #ids == 0 then return 0 end
  -- enchantments are in the item's NBT tag
  local tag = item.tag
  if not tag or not tag.Enchantments then return 0 end
  local total = 0
  for _, ench in ipairs(tag.Enchantments) do
    for _, id in ipairs(ids) do
      if ench.id == id then
        total = total + (ench.lvl or 0)
      end
    end
  end
  return total
end

function __shim.effect_level(...)
  local ids = {...}
  if #ids == 0 then return 0 end
  local nbt = player:getNbt()
  if not nbt or not nbt.ActiveEffects then return 0 end
  local total = 0
  for _, effect in ipairs(nbt.ActiveEffects) do
    for _, id in ipairs(ids) do
      if effect.Id == id then
        total = total + (effect.Amplifier or 0) + 1 -- amplifier is level-1
      end
    end
  end
  return total
end

function __shim.mod_version(modid)
  -- Figura doesn't expose mod list; return 0 (not installed)
  return 0
end

-- ---- relative block name ----

function __shim.relative_block_name(xOffset, yOffset, zOffset)
  local p = player:getPos()
  local block = world.getBlockState(p.x + xOffset, p.y + yOffset, p.z + zOffset)
  if not block then return "" end
  return block.id or ""
end

function __shim.relative_block_name_any(xOffset, yOffset, zOffset, ...)
  local p = player:getPos()
  local block = world.getBlockState(p.x + xOffset, p.y + yOffset, p.z + zOffset)
  if not block then return false end
  local blockId = block.id or ""
  local names = {...}
  for _, name in ipairs(names) do
    if blockId == name then return true end
  end
  return false
end

-- ---- has_any_curios ----

function __shim.has_any_curios(type, ...)
  -- Curios/Trinkets are mod-specific; not available in standard Figura
  return false
end

function __shim.has_any_curios_with_all_tags(type, ...)
  return false
end

function __shim.has_any_curios_with_any_tag(type, ...)
  return false
end

-- ---- input (keyboard / mouse) ----

-- GLFW keycode -> Figura key name mapping for common keys.
-- Keybind objects are lazily created and cached on first use.
local ysmKeyCache = {}
local ysmMouseCache = {}

local glfwKeyNames = {
  [32]  = "key.keyboard.space",
  [39]  = "key.keyboard.apostrophe",
  [44]  = "key.keyboard.comma",
  [45]  = "key.keyboard.minus",
  [46]  = "key.keyboard.period",
  [47]  = "key.keyboard.slash",
  [48]  = "key.keyboard.0",  [49] = "key.keyboard.1",
  [50]  = "key.keyboard.2",  [51] = "key.keyboard.3",
  [52]  = "key.keyboard.4",  [53] = "key.keyboard.5",
  [54]  = "key.keyboard.6",  [55] = "key.keyboard.7",
  [56]  = "key.keyboard.8",  [57] = "key.keyboard.9",
  [59]  = "key.keyboard.semicolon",
  [61]  = "key.keyboard.equal",
  [65]  = "key.keyboard.a",  [66] = "key.keyboard.b",
  [67]  = "key.keyboard.c",  [68] = "key.keyboard.d",
  [69]  = "key.keyboard.e",  [70] = "key.keyboard.f",
  [71]  = "key.keyboard.g",  [72] = "key.keyboard.h",
  [73]  = "key.keyboard.i",  [74] = "key.keyboard.j",
  [75]  = "key.keyboard.k",  [76] = "key.keyboard.l",
  [77]  = "key.keyboard.m",  [78] = "key.keyboard.n",
  [79]  = "key.keyboard.o",  [80] = "key.keyboard.p",
  [81]  = "key.keyboard.q",  [82] = "key.keyboard.r",
  [83]  = "key.keyboard.s",  [84] = "key.keyboard.t",
  [85]  = "key.keyboard.u",  [86] = "key.keyboard.v",
  [87]  = "key.keyboard.w",  [88] = "key.keyboard.x",
  [89]  = "key.keyboard.y",  [90] = "key.keyboard.z",
  [91]  = "key.keyboard.left.bracket",
  [92]  = "key.keyboard.backslash",
  [93]  = "key.keyboard.right.bracket",
  [96]  = "key.keyboard.grave.accent",
  [256] = "key.keyboard.escape",
  [257] = "key.keyboard.enter",
  [258] = "key.keyboard.tab",
  [259] = "key.keyboard.backspace",
  [260] = "key.keyboard.insert",
  [261] = "key.keyboard.delete",
  [262] = "key.keyboard.right",
  [263] = "key.keyboard.left",
  [264] = "key.keyboard.down",
  [265] = "key.keyboard.up",
  [266] = "key.keyboard.page.up",
  [267] = "key.keyboard.page.down",
  [268] = "key.keyboard.home",
  [269] = "key.keyboard.end",
  [280] = "key.keyboard.caps.lock",
  [282] = "key.keyboard.num.lock",
  [283] = "key.keyboard.print.screen",
  [284] = "key.keyboard.pause",
  [290] = "key.keyboard.f1",  [291] = "key.keyboard.f2",
  [292] = "key.keyboard.f3",  [293] = "key.keyboard.f4",
  [294] = "key.keyboard.f5",  [295] = "key.keyboard.f6",
  [296] = "key.keyboard.f7",  [297] = "key.keyboard.f8",
  [298] = "key.keyboard.f9",  [299] = "key.keyboard.f10",
  [300] = "key.keyboard.f11", [301] = "key.keyboard.f12",
  [340] = "key.keyboard.left.shift",
  [341] = "key.keyboard.left.control",
  [342] = "key.keyboard.left.alt",
  [343] = "key.keyboard.left.super",
  [344] = "key.keyboard.right.shift",
  [345] = "key.keyboard.right.control",
  [346] = "key.keyboard.right.alt",
  [347] = "key.keyboard.right.super",
}

local glfwMouseNames = {
  [0] = "key.mouse.left",
  [1] = "key.mouse.right",
  [2] = "key.mouse.middle",
  [3] = "key.mouse.4",
  [4] = "key.mouse.5",
}

function __shim.input_vertical()
  local v = player:getVelocity()
  local look = player:getLookDir()
  local fwd = v.x * look.x + v.z * look.z
  if math.abs(fwd) < 0.01 then return 0 end
  return fwd > 0 and math.min(1, fwd) or math.max(-1, fwd)
end

function __shim.input_horizontal()
  local v = player:getVelocity()
  local look = player:getLookDir()
  local rx = -look.z
  local rz = look.x
  local side = v.x * rx + v.z * rz
  if math.abs(side) < 0.01 then return 0 end
  return side > 0 and math.min(1, side) or math.max(-1, side)
end

-- riding movement input (xxa=strafe, zza=forward)
-- approximate from vehicle movement direction when player is riding
local function ridingInput(dir)
  local ok, vehicle = pcall(function() return player:getVehicle() end)
  if not ok or not vehicle then return 0 end
  local ok2, vel = pcall(function() return vehicle:getVelocity() end)
  if not ok2 or not vel then return 0 end
  local ok3, look = pcall(function() return vehicle:getLookDir() end)
  if not ok3 or not look then return 0 end
  if dir == "forward" then
    local fwd = vel.x * look.x + vel.z * look.z
    if math.abs(fwd) < 0.01 then return 0 end
    return math.max(-1, math.min(1, fwd))
  elseif dir == "strafe" then
    local rx = -look.z
    local rz = look.x
    local side = vel.x * rx + vel.z * rz
    if math.abs(side) < 0.01 then return 0 end
    return math.max(-1, math.min(1, side))
  end
  return 0
end

function __shim.xxa()
  return ridingInput("strafe")
end

function __shim.yya()
  return 0
end

function __shim.zza()
  return ridingInput("forward")
end

function __shim.mouse(keycode)
  local keyName = glfwMouseNames[keycode]
  if not keyName then return false end

  local kb = ysmMouseCache[keycode]
  if not kb then
    local ok, result = pcall(function()
      return keybinds:newKeybind("ysm.mouse." .. keycode, keyName, false)
    end)
    if not ok then return false end
    kb = result
    ysmMouseCache[keycode] = kb
  end

  local ok, pressed = pcall(function() return kb:isPressed() end)
  return ok and pressed or false
end

function __shim.keyboard(...)
  local codes = {...}
  for _, keycode in ipairs(codes) do
    local keyName = glfwKeyNames[keycode]
    if keyName then
      local kb = ysmKeyCache[keycode]
      if not kb then
        local ok, result = pcall(function()
          return keybinds:newKeybind("ysm.key." .. keycode, keyName, false)
        end)
        if not ok then
          -- keybind creation failed (e.g. keybinds API not available)
        else
          kb = result
          ysmKeyCache[keycode] = kb
        end
      end
      if kb then
        local ok, pressed = pcall(function() return kb:isPressed() end)
        if ok and pressed then return true end
      end
    end
  end
  return false
end

-- ---- particle / sound ----

function __shim.particle(id, x, y, z, dx, dy, dz, speed, count, life_time)
  local p = player:getPos()
  local pos = vec(p.x + x, p.y + y, p.z + z)
  local vel = vec(dx, dy, dz)
  for _ = 1, (count or 1) do
    particles:newParticle(id, pos, vel)
  end
end

function __shim.abs_particle(id, x, y, z, dx, dy, dz, speed, count, life_time)
  local pos = vec(x, y, z)
  local vel = vec(dx, dy, dz)
  for _ = 1, (count or 1) do
    particles:newParticle(id, pos, vel)
  end
end

function __shim.play_sound(id, name, flags, volume, pitch)
  local p = player:getPos()
  local vol = volume or 1
  local pt = pitch or 1
  local snd = sounds:playSound(name, p, vol, pt, false)
  -- track by id for stop_sound
  ysmSoundRefs[id] = snd
end

function __shim.stop_sound(id, global)
  local snd = ysmSoundRefs[id]
  if snd then
    snd:stop()
    ysmSoundRefs[id] = nil
  end
end

function __shim.stop_all_sounds(global)
  for _, snd in pairs(ysmSoundRefs) do
    snd:stop()
  end
  ysmSoundRefs = {}
end

-- ---- networking ----

-- Stores the most recent sync data received from host, indexed by call order.
-- Accessible to compiled Molang code via __shim_sync_data.
__shim_sync_data = __shim_sync_data or {}

-- Ping function: host broadcasts sync integers to all other clients.
-- The pings table is a Figura global; we register once on first access.
local syncPingRegistered = false

local function ensureSyncPing()
  if syncPingRegistered then return end
  syncPingRegistered = true
  -- Wrap in pcall: pings may not be available (e.g. wasmoon tests)
  pcall(function()
    pings.__shim_sync = function(data)
      __shim_sync_data = data
    end
  end)
end

function __shim.sync(...)
  ensureSyncPing()
  local data = {...}
  -- Store locally so the host can also read the data
  __shim_sync_data = data
  -- Broadcast to other clients via Figura pings
  -- Same rate limits as YSM: 1024B/s, 32 pings/s
  pcall(function() pings.__shim_sync(data) end)
end

function __shim.time_delta()
  -- frame delta time
  local now = world.getTime()
  if ysmLastDelta == 0 then ysmLastDelta = now; return 0.05 end
  local dt = (now - ysmLastDelta) / 20 -- ticks to seconds
  ysmLastDelta = now
  return dt > 0 and dt or 0.05
end

-- ---- perlin noise ----

function __shim.perlin_noise(seed, x, y, z)
  -- 3D value noise (simplified Perlin-like, returns 0-1)
  local function fract(v) return v - math.floor(v) end

  local function hash(x, y, z)
    local h = seed * 37 + x * 1619 + y * 31337 + z * 6971
    -- Ken Perlin's hash: simple polynomial with trig
    h = (h * 1836311903) % 2147483647
    local s = math.sin(h) * 43758.5453
    return fract(s)
  end

  local function fade(t) return t * t * t * (t * (t * 6 - 15) + 10) end
  local function lerp(t, a, b) return a + t * (b - a) end

  local xi, yi, zi = math.floor(x), math.floor(y), math.floor(z)
  local xf, yf, zf = x - xi, y - yi, z - zi
  local u, v, w = fade(xf), fade(yf), fade(zf)

  local aaa = hash(xi, yi, zi)
  local aba = hash(xi, yi + 1, zi)
  local aab = hash(xi, yi, zi + 1)
  local abb = hash(xi, yi + 1, zi + 1)
  local baa = hash(xi + 1, yi, zi)
  local bba = hash(xi + 1, yi + 1, zi)
  local bab = hash(xi + 1, yi, zi + 1)
  local bbb = hash(xi + 1, yi + 1, zi + 1)

  return lerp(w,
    lerp(v,
      lerp(u, aaa, baa),
      lerp(u, aba, bba)),
    lerp(v,
      lerp(u, aab, bab),
      lerp(u, abb, bbb)))
end

-- ---- first_order / second_order systems ----
-- These are physics-based filters used in animation blending

local firstOrderState = {}

function __shim.first_order(name, input, response)
  -- first-order low-pass filter: output += (input - output) * (1 - e^(-delta/response))
  if response <= 0 then return input end
  local prev = firstOrderState[name]
  if not prev then prev = input end
  local dt = __shim.time_delta()
  local alpha = 1 - math.exp(-dt / response)
  local output = prev + (input - prev) * alpha
  firstOrderState[name] = output
  return output
end

local secondOrderState = {}

function __shim.second_order(name, input, frequency, coefficient, response)
  -- second-order system: critically damped spring
  if frequency <= 0 then return input end
  local state = secondOrderState[name]
  if not state then
    state = { pos = input, vel = 0 }
    secondOrderState[name] = state
  end
  local dt = __shim.time_delta()
  local k1 = coefficient / (math.pi * frequency)
  local k2 = 1 / ((2 * math.pi * frequency) ^ 2)
  local k3 = response * coefficient / (2 * math.pi * frequency)
  -- semi-implicit euler
  local k2_stable = math.max(k2, 1.1 * (dt * dt / 4 + dt * k1 / 2))
  state.pos = state.pos + state.vel * dt
  state.vel = state.vel + dt * (input + k3 * 0 - state.pos - k1 * state.vel) / k2_stable
  return state.pos
end

-- ---- movement / ground speed ----

function __shim.ground_speed2()
  -- synced ground speed — same calculation as query.ground_speed but returns
  -- a value that can be synced between players (numerically slightly larger)
  local v = player:getVelocity()
  return math.sqrt(v.x * v.x + v.z * v.z)
end

-- ---- hit target ----

function __shim.hit_target_id()
  local entity, _ = player:getTargetedEntity()
  if entity then return entity:getUUID() end
  local block, _ = player:getTargetedBlock()
  if block and block.id ~= "minecraft:air" then return block.id end
  return ""
end

function __shim.hit_target_type()
  local entity, _ = player:getTargetedEntity(0.1)
  if entity then return "entity" end
  local block, _ = player:getTargetedBlock()
  if block and block.id ~= "minecraft:air" then return "block" end
  return ""
end

-- ---- combat / swinging ----

function __shim.swinging()
  return player:isSwingingArm()
end

function __shim.swing_time()
  if not player:isSwingingArm() then return 0 end
  return player:getSwingTime()
end

function __shim.swinging_arm()
  if not player:isSwingingArm() then return 0 end
  local arm = player:getSwingArm()
  if arm == "OFF_HAND" then return 1 end
  return 0 -- MAIN_HAND
end

function __shim.attack_time()
  -- attack cooldown progress (0-1), 1 = attack ready
  local held = player:getHeldItem(false)
  if not held then return 1 end
  return 1 - player:getCooldownPercent(held, 0)
end

function __shim.in_shield_block_cooldown()
  return player:isBlocking()
end

-- ---- crossbow ----

function __shim.mainhand_charged_crossbow()
  local item = player:getHeldItem(false)
  if not item or item:getID() ~= "minecraft:crossbow" then return false end
  -- check if crossbow has the ChargedProjectiles tag
  local tag = item.tag
  return tag and tag.ChargedProjectiles ~= nil
end

function __shim.offhand_charged_crossbow()
  local item = player:getHeldItem(true)
  if not item or item:getID() ~= "minecraft:crossbow" then return false end
  local tag = item.tag
  return tag and tag.ChargedProjectiles ~= nil
end

-- ---- fishing ----

function __shim.is_fishing()
  return player:isFishing()
end

-- ---- entity type ----

function __shim.entity_type()
  -- YSM can render either "player" or "maid"
  -- In Figura, this is always a player
  return "player"
end

function __shim.is_player()
  return true
end

function __shim.is_maid()
  return false
end

-- ---- aliases (same as query.* equivalents) ----

function __shim.is_passenger()
  return player:getVehicle() ~= nil
end

function __shim.is_sleep()
  return player:getPose() == "SLEEPING"
end

function __shim.is_sneak()
  return player:isCrouching()
end

-- ---- debug / dump functions ----
-- These are only active in YSM animation debug mode; stub as print()

function __shim.dump_equipped_item(slotType)
  local item = getSlotItem(slotType)
  if item then
    print("[ysm] equipped item (" .. slotType .. "): " .. item:getID())
  end
end

function __shim.dump_relative_block(xOffset, yOffset, zOffset)
  local p = player:getPos()
  local block = world.getBlockState(p.x + xOffset, p.y + yOffset, p.z + zOffset)
  if block then
    print("[ysm] relative block: " .. (block.id or "air"))
  end
end

function __shim.dump_mods()
  print("[ysm] dump_mods: not available in Figura")
end

function __shim.dump_effects()
  local nbt = player:getNbt()
  if nbt and nbt.ActiveEffects then
    for _, e in ipairs(nbt.ActiveEffects) do
      print("[ysm] effect: " .. (e.Id or "?") .. " level " .. ((e.Amplifier or 0) + 1))
    end
  end
end

function __shim.dump_biome()
  local biome = world.getBiome(player:getPos())
  if biome then
    print("[ysm] biome: " .. (biome:getPrecipitation() or "?"))
  end
end

function __shim.dump_curios()
  print("[ysm] dump_curios: not available in Figura")
end

-- ---- script controller constants ----

__shim.state_continue = 0
__shim.state_stop = 1
__shim.state_pause = 2
__shim.state_bypass = 3

function __shim.reset()
  -- reset animation controller state
  -- This is a no-op in the shim; the host framework handles reset logic
end

function __shim.indicate_reload()
  -- signal animation reload
end

-- ---- entity context (for projectile rendering) ----

-- In Figura, projectile animations run inside events.arrow_render / trident_render.
-- Set this to the arrow/trident entity so projectile shim functions query the
-- correct target. Call __shim_set_entity(nil) to restore player context.
__shim._entity = nil

function __shim_set_entity(entity)
  __shim._entity = entity
end

-- Returns the entity that projectile functions should query.
-- Falls back to player when no projectile context is active.
local function getProjectileEntity()
  return __shim._entity or player
end

-- ---- projectiles ----
-- These functions operate on the projectile entity (arrow/trident), not the
-- player. They read from __shim._entity when set, falling back to player.

function __shim.in_ground()
  return getProjectileEntity():isOnGround()
end

-- Track on-ground time per entity UUID for persistence across frames.
__shim._ground_times = __shim._ground_times or {}

function __shim.on_ground_time()
  local e = getProjectileEntity()
  if not e:isOnGround() then
    __shim._ground_times[e:getUUID()] = 0
    return 0
  end
  local t = (__shim._ground_times[e:getUUID()] or 0) + 1
  __shim._ground_times[e:getUUID()] = t
  return t
end

function __shim.delta_movement_length()
  local v = getProjectileEntity():getVelocity()
  return math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z)
end

function __shim.is_spectral_arrow()
  return getProjectileEntity():getType() == "minecraft:spectral_arrow"
end

function __shim.shoot_item_id()
  -- Check the projectile's NBT for the item that shot it.
  -- Arrows from crossbows have ShotFromCrossbow=1 and item tag.
  local nbt = getProjectileEntity():getNbt()
  if nbt and nbt.item then
    return nbt.item.id or ""
  end
  -- Fallback: distinguish crossbow from bow via NBT flags
  if nbt and nbt.ShotFromCrossbow == 1 then
    return "minecraft:crossbow"
  end
  return ""
end

function __shim.throwable_item()
  local nbt = getProjectileEntity():getNbt()
  if nbt and nbt.Item and nbt.Item.id then
    return nbt.Item.id
  end
  return ""
end

-- Returns the projectile owner entity for arrow expressions like
--   ysm.projectile_owner->ysm.equipped_enchantment_level(...)
-- In this shim the owner falls back to the current player.
function __shim.projectile_owner()
  return player
end

-- ---- fishing (no Figura API; stubs) ----

function __shim.hooked_in()
  return ""
end

function __shim.is_biting()
  return false
end
