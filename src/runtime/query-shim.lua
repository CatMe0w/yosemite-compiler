-- yosemite-compiler: query shim
-- These functions are called by compiled code as __shim.query_<name>(...)
-- Maps YSM-Molang query.* to Figura Lua APIs.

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

local cardinalMap = { [0] = 2, [90] = 5, [180] = 3, [-90] = 4 }
local function yawToCardinal(yaw)
  local y = yaw % 360
  if y > 180 then y = y - 360 end
  if y < -180 then y = y + 360 end
  -- snap to nearest cardinal
  local best, bestd = 2, 360
  for deg, val in pairs(cardinalMap) do
    local d = math.abs(y - deg)
    if d > 180 then d = 360 - d end
    if d < bestd then best, bestd = val, d end
  end
  return best
end

-- per-tick state tracking
local lastPos = nil
local lastYaw = nil
local accumWalk = 0
local accumMove = 0
local lastGrounded = false

-- ---- time / animation ----

function __shim.query_anim_time()
  return __shim_anim_time or 0
end

function __shim.query_life_time()
  return __shim_life_time or 0
end

function __shim.query_all_animations_finished()
  -- internal YSM controller state; not directly accessible from Figura
  return false
end

function __shim.query_any_animation_finished()
  return false
end

-- ---- position / movement ----

function __shim.query_position(axis)
  local p = player:getPos()
  if axis == 0 then return p.x
  elseif axis == 1 then return p.y
  elseif axis == 2 then return p.z
  else return 0 end
end

function __shim.query_position_delta(axis)
  local p = player:getPos()
  if not lastPos then lastPos = p; return 0 end
  local d
  if axis == 0 then d = p.x - lastPos.x
  elseif axis == 1 then d = p.y - lastPos.y
  elseif axis == 2 then d = p.z - lastPos.z
  else d = 0 end
  lastPos = p
  return d
end

function __shim.query_ground_speed()
  local v = player:getVelocity()
  return math.sqrt(v.x * v.x + v.z * v.z)
end

function __shim.query_vertical_speed()
  return player:getVelocity().y
end

function __shim.query_modified_distance_moved()
  local p = player:getPos()
  if not lastPos then lastPos = p; return accumMove end
  local dx = p.x - lastPos.x
  local dz = p.z - lastPos.z
  accumMove = accumMove + math.sqrt(dx * dx + dz * dz)
  lastPos = p
  return accumMove
end

function __shim.query_walk_distance()
  local p = player:getPos()
  if not lastPos then lastPos = p; return accumWalk end
  local onGround = player:isOnGround()
  if onGround and lastGrounded then
    local dx = p.x - lastPos.x
    local dz = p.z - lastPos.z
    accumWalk = accumWalk + math.sqrt(dx * dx + dz * dz)
  end
  lastPos = p
  lastGrounded = onGround
  return accumWalk
end

function __shim.query_yaw_speed()
  local yaw = player:getRot().y
  if not lastYaw then lastYaw = yaw; return 0 end
  local d = yaw - lastYaw
  if d > 180 then d = d - 360 end
  if d < -180 then d = d + 360 end
  lastYaw = yaw
  return d
end

-- ---- body / head / eye rotation ----

function __shim.query_head_x_rotation()
  return player:getRot().x
end

function __shim.query_head_y_rotation()
  return player:getRot().y
end

function __shim.query_body_x_rotation()
  return player:getRot().x
end

function __shim.query_body_y_rotation()
  return player:getBodyYaw()
end

function __shim.query_eye_target_x_rotation()
  return player:getRot().x
end

function __shim.query_eye_target_y_rotation()
  return player:getRot().y
end

function __shim.query_rotation_to_camera(args)
  local r = renderer:getCameraRot()
  if args == 0 then return r.x end -- pitch
  return r.y -- yaw
end

function __shim.query_cardinal_facing_2d()
  return yawToCardinal(player:getRot().y)
end

-- ---- health / player state ----

function __shim.query_health()
  return player:getHealth()
end

function __shim.query_max_health()
  return player:getMaxHealth()
end

function __shim.query_player_level()
  return player:getExperienceLevel()
end

function __shim.query_hurt_time()
  local nbt = player:getNbt()
  return nbt and nbt.HurtTime or 0
end

function __shim.query_is_spectator()
  return player:getGamemode() == "SPECTATOR"
end

function __shim.query_is_sleeping()
  return player:getPose() == "SLEEPING"
end

function __shim.query_is_eating()
  return player:isUsingItem() and player:getActiveItem():getID() ~= "minecraft:air"
end

function __shim.query_is_playing_dead()
  return player:getPose() == "DYING"
end

function __shim.query_is_using_item()
  return player:isUsingItem()
end

-- ---- item usage timers ----

function __shim.query_item_in_use_duration()
  return player:getActiveItemTime() / 20
end

function __shim.query_item_max_use_duration()
  -- Figura doesn't expose max use duration; approximate for common items
  local item = player:getActiveItem()
  if not item then return 0 end
  local id = item:getID()
  if id == "minecraft:bow" or id == "minecraft:crossbow" then return 1.1 end
  if id == "minecraft:trident" then return 1.1 end
  if id == "minecraft:shield" then return 3.6 end
  if id == "minecraft:goat_horn" then return 1.0 end
  if id == "minecraft:brush" then return 0.5 end
  -- food / potions / other: 32 ticks = 1.6s
  return 1.6
end

function __shim.query_item_remaining_use_duration()
  local max = __shim.query_item_max_use_duration()
  local used = __shim.query_item_in_use_duration()
  return math.max(0, max - used)
end

-- ---- equipment / armor ----

function __shim.query_equipment_count()
  local count = 0
  for i = 3, 6 do
    local item = player:getItem(i)
    if item and item:getID() ~= "minecraft:air" then
      count = count + 1
    end
  end
  return count
end

function __shim.query_has_cape()
  return player:hasCape()
end

function __shim.query_cape_flap_amount()
  -- Molang docs say this returns weird data even in vanilla YSM
  local v = player:getVelocity()
  local speed = math.sqrt(v.x * v.x + v.z * v.z)
  return math.min(1, speed / 3)
end

-- ---- ground / environment checks ----

function __shim.query_is_on_ground()
  return player:isOnGround()
end

function __shim.query_is_jumping()
  return player:isJumping()
end

function __shim.query_is_sneaking()
  return player:isCrouching()
end

function __shim.query_is_sprinting()
  return player:isSprinting()
end

function __shim.query_is_swimming()
  return player:isSwimming()
end

function __shim.query_is_in_water()
  return player:isInWater()
end

function __shim.query_is_in_water_or_rain()
  return player:isInWaterOrRain()
end

function __shim.query_is_on_fire()
  return player:isOnFire()
end

function __shim.query_is_first_person()
  return renderer:isFirstPerson()
end

function __shim.query_is_riding()
  return player:getVehicle() ~= nil
end

function __shim.query_has_rider()
  local passengers = player:getPassengers()
  return passengers and #passengers > 0
end

-- ---- world / time ----

function __shim.query_time_of_day()
  return world:getDayTime() / 24000
end

function __shim.query_time_stamp()
  return world:getTime()
end

function __shim.query_moon_phase()
  return world:getMoonPhase()
end

function __shim.query_distance_from_camera()
  return renderer:getCameraPos():distanceTo(player:getPos())
end

function __shim.query_actor_count()
  local p = player:getPos()
  local entities = world:getEntities(p - vec(8, 8, 8), p + vec(8, 8, 8))
  return entities and #entities or 0
end

-- ---- debug ----

function __shim.query_debug_output(...)
  -- prints to chat when animation debugging is enabled in YSM
  -- in Figura, use print() which appears in chat
  local args = {...}
  local parts = {}
  for _, v in ipairs(args) do parts[#parts + 1] = tostring(v) end
  print(table.concat(parts, " "))
  return 0
end

-- ---- biome ----

function __shim.query_biome_has_all_tags(...)
  local tags = {...}
  if #tags == 0 then return false end
  local biome = world:getBiome(player:getPos())
  if not biome then return false end
  local biomeTags = biome:getTags()
  if not biomeTags then return false end
  for _, t in ipairs(tags) do
    local found = false
    for _, bt in ipairs(biomeTags) do
      if bt == t then found = true; break end
    end
    if not found then return false end
  end
  return true
end

function __shim.query_biome_has_any_tag(...)
  local tags = {...}
  if #tags == 0 then return false end
  local biome = world:getBiome(player:getPos())
  if not biome then return false end
  local biomeTags = biome:getTags()
  if not biomeTags then return false end
  for _, t in ipairs(tags) do
    for _, bt in ipairs(biomeTags) do
      if bt == t then return true end
    end
  end
  return false
end

-- ---- relative block ----

function __shim.query_relative_block_has_all_tags(xOffset, yOffset, zOffset, ...)
  local tags = {...}
  if #tags == 0 then return false end
  local p = player:getPos()
  local block = world:getBlockState(p.x + xOffset, p.y + yOffset, p.z + zOffset)
  if not block then return false end
  local blockTags = block:getTags()
  if not blockTags then return false end
  for _, t in ipairs(tags) do
    local found = false
    for _, bt in ipairs(blockTags) do
      if bt == t then found = true; break end
    end
    if not found then return false end
  end
  return true
end

function __shim.query_relative_block_has_any_tag(xOffset, yOffset, zOffset, ...)
  local tags = {...}
  if #tags == 0 then return false end
  local p = player:getPos()
  local block = world:getBlockState(p.x + xOffset, p.y + yOffset, p.z + zOffset)
  if not block then return false end
  local blockTags = block:getTags()
  if not blockTags then return false end
  for _, t in ipairs(tags) do
    for _, bt in ipairs(blockTags) do
      if bt == t then return true end
    end
  end
  return false
end

-- ---- equipped items ----

local function getSlotItem(slotType)
  local idx = slotIndex[slotType]
  if not idx then return nil end
  return player:getItem(idx)
end

function __shim.query_is_item_name_any(slotType, ...)
  local item = getSlotItem(slotType)
  if not item then return false end
  local itemId = item:getID()
  local ids = {...}
  for _, id in ipairs(ids) do
    if itemId == id then return true end
  end
  return false
end

function __shim.query_equipped_item_all_tags(slotType, ...)
  local item = getSlotItem(slotType)
  if not item then return false end
  local itemTags = item:getTags()
  if not itemTags then return false end
  local tags = {...}
  if #tags == 0 then return false end
  for _, t in ipairs(tags) do
    local found = false
    for _, it in ipairs(itemTags) do
      if it == t then found = true; break end
    end
    if not found then return false end
  end
  return true
end

function __shim.query_equipped_item_any_tag(slotType, ...)
  local item = getSlotItem(slotType)
  if not item then return false end
  local itemTags = item:getTags()
  if not itemTags then return false end
  local tags = {...}
  for _, t in ipairs(tags) do
    for _, it in ipairs(itemTags) do
      if it == t then return true end
    end
  end
  return false
end

-- ---- item durability ----

function __shim.query_max_durability(slotType)
  local item = getSlotItem(slotType)
  if not item then return 0 end
  return item:getMaxDamage()
end

function __shim.query_remaining_durability(slotType)
  local item = getSlotItem(slotType)
  if not item then return 0 end
  return item:getMaxDamage() - item:getDamage()
end
