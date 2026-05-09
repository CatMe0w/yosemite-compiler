-- yosemite-compiler: animation controller shim
-- Provides __shim.ctrl.* predicates used by compileController()-generated code.
-- Call __shim_update_ctrl_state() once per tick before the state machine runs.

__shim = __shim or {}
__shim.ctrl = __shim.ctrl or {}

-- ---- controller state predicates ----
-- Updated each frame by __shim_update_ctrl_state().

__shim.ctrl.death = false
__shim.ctrl.riptide = false
__shim.ctrl.sleep = false
__shim.ctrl.swim = false
__shim.ctrl.climb = false
__shim.ctrl.climbing = false
__shim.ctrl.ladder_up = false
__shim.ctrl.ladder_stillness = false
__shim.ctrl.ladder_down = false
__shim.ctrl.fly = false
__shim.ctrl.elytra_fly = false
__shim.ctrl.swim_stand = false
__shim.ctrl.attacked = false
__shim.ctrl.jump = false
__shim.ctrl.sneak = false
__shim.ctrl.sneaking = false
__shim.ctrl.run = false
__shim.ctrl.walk = false
__shim.ctrl.idle = true
__shim.ctrl.playing_extra_animation = false

-- ---- loop type constants ----

__shim.ctrl.loop = "loop"
__shim.ctrl.play_once = "play_once"
__shim.ctrl.hold_on_last_frame = "hold_on_last_frame"

-- ---- controller action constants ----

__shim.ctrl.state_continue = 0
__shim.ctrl.state_stop = 1
__shim.ctrl.state_pause = 2
__shim.ctrl.state_bypass = 3

-- ---- slot/item queries ----
-- Used in controller transition conditions: ctrl.hold('mainhand', ':sword')

-- YSM :category → Minecraft item tags.  Falls back to ID prefix matching
-- when no tag is available.
local categoryTags = {
  sword   = "minecraft:swords",
  axe     = "minecraft:axes",
  pickaxe = "minecraft:pickaxes",
  shovel  = "minecraft:shovels",
  hoe     = "minecraft:hoes",
  bow     = "minecraft:bows",
  crossbow = "minecraft:crossbows",
}

local slotIndex = {
  mainhand = 1,
  offhand = 2,
  feet = 3,
  legs = 4,
  chest = 5,
  head = 6,
}

local function getItemInSlot(slot)
  local idx = slotIndex[slot]
  if not idx then return nil end
  if idx <= 2 then
    return player:getHeldItem(idx == 2)
  end
  return player:getItem(idx)
end

local function itemMatches(item, filter)
  if not item then return false end
  local id = item:getID()
  if id == "minecraft:air" then return false end

  local prefix = filter:sub(1, 1)
  local value = filter:sub(2)

  if prefix == "$" then
    -- exact item ID
    return id == value
  elseif prefix == "#" then
    -- item tag
    local tags = item:getTags()
    if tags then
      for _, t in ipairs(tags) do
        if t == value then return true end
      end
    end
    return false
  elseif prefix == ":" then
    -- YSM category: try Minecraft tag first, then special cases
    local tag = categoryTags[value]
    if tag then
      local tags = item:getTags()
      if tags then
        for _, t in ipairs(tags) do
          if t == tag then return true end
        end
      end
    end
    -- special categories without vanilla tags
    if value == "shield" then return id == "minecraft:shield" end
    if value == "spear" then return id == "minecraft:trident" end
    if value == "mace" then return id == "minecraft:mace" end
    if value == "throwable_potion" then
      return id == "minecraft:splash_potion" or id == "minecraft:lingering_potion"
    end
    if value == "eat" then
      return id:find("potion") ~= nil
          or id:find("stew") ~= nil
          or id:find("apple") ~= nil
          or id:find("beef") ~= nil
          or id:find("pork") ~= nil
          or id:find("mutton") ~= nil
          or id:find("chicken") ~= nil
          or id:find("rabbit") ~= nil
          or id:find("cod") ~= nil
          or id:find("salmon") ~= nil
          or id:find("potato") ~= nil
          or id:find("carrot") ~= nil
          or id:find("bread") ~= nil
          or id:find("cookie") ~= nil
          or id:find("pie") ~= nil
          or id:find("cake") ~= nil
          or id:find("berry") ~= nil
          or id:find("chorus") ~= nil
    end
    return false
  end
  return false
end

function __shim.ctrl.hold(slot, item_filter)
  return itemMatches(getItemInSlot(slot), item_filter)
end

function __shim.ctrl.swing(slot, item_filter)
  return itemMatches(getItemInSlot(slot), item_filter) and player:isSwingingArm()
end

function __shim.ctrl.use(slot, item_filter)
  return itemMatches(getItemInSlot(slot), item_filter) and player:isUsingItem()
end

function __shim.ctrl.armor(slot, item_filter)
  return itemMatches(getItemInSlot(slot), item_filter)
end

function __shim.ctrl.ride(type_, entity_filter)
  if type_ == "vehicle" then
    local v = player:getVehicle()
    if not v then return false end
    if not entity_filter then return true end
    local prefix = entity_filter:sub(1, 1)
    local value = entity_filter:sub(2)
    if prefix == "$" then return v:getType() == value end
    return false
  elseif type_ == "passenger" then
    local pp = player:getPassengers()
    if not pp or #pp == 0 then return false end
    if not entity_filter then return true end
    local prefix = entity_filter:sub(1, 1)
    local value = entity_filter:sub(2)
    if prefix == "$" then
      for _, p in ipairs(pp) do
        if p:getType() == value then return true end
      end
    end
    return false
  end
  return false
end

-- ---- third-party mod stubs ----

__shim.ctrl.tac_hold_gun = false
__shim.ctrl.tac_gun_type = ""
__shim.ctrl.tac_gun_id = ""
__shim.ctrl.tac_is_fire = false
__shim.ctrl.tac_is_aim = false
__shim.ctrl.tac_is_reload = false
__shim.ctrl.tac_is_melee = false
__shim.ctrl.tac_is_draw = false
__shim.ctrl.tac_fire_mode = ""

__shim.ctrl.carryon_type = ""
__shim.ctrl.carryon_is_princess = false
__shim.ctrl.parcool_state = ""
__shim.ctrl.swem_is_ride = false
__shim.ctrl.swem_state = ""
__shim.ctrl.slashblade_animation = ""
__shim.ctrl.create_hanging_skyhook = false
__shim.ctrl.bcombat_attack_animation = ""
__shim.ctrl.iss_animation = ""

-- ---- immersive music stubs ----

__shim.ctrl.im_current = 0
__shim.ctrl.im_delta = 0
__shim.ctrl.im_pitch = 0
__shim.ctrl.im_volume = 0
__shim.ctrl.im_time = 0

-- ---- TLM (Touhou Little Maid) stubs ----
-- Figura has no maid concept.

__shim.tlm = __shim.tlm or {}
__shim.tlm.is_begging = false
__shim.tlm.is_sitting = false
__shim.tlm.has_backpack = false
__shim.tlm.favorability_point = 0
__shim.tlm.favorability_level = 0
__shim.tlm.task_id = ""
__shim.tlm.schedule = ""
__shim.tlm.activity = ""
__shim.tlm.gomoku_win_count = 0
__shim.tlm.gomoku_rank = 0
__shim.tlm.game_statue = ""
__shim.tlm.backpack_type = ""
__shim.tlm.is_entity = false
__shim.tlm.is_statue = false
__shim.tlm.is_garage_kit = false
__shim.tlm.show_item = ""

-- ---- per-frame state update ----
-- Call once at the start of each tick to refresh controller predicates.

function __shim_update_ctrl_state()
  local p = player
  local vel = p:getVelocity()
  local speed = math.sqrt(vel.x * vel.x + vel.z * vel.z)

  __shim.ctrl.death = p:getHealth() <= 0
  __shim.ctrl.sleep = p:getPose() == "SLEEPING"
  __shim.ctrl.swim = p:isSwimming()
  __shim.ctrl.fly = p:isGliding()
  __shim.ctrl.elytra_fly = p:isGliding()
  __shim.ctrl.riptide = p:riptideSpinning()

  local ok, jump = pcall(function() return p:isJumping() end)
  __shim.ctrl.jump = ok and jump or false

  local crouching = p:isCrouching()
  __shim.ctrl.sneak = crouching and speed > 0.05
  __shim.ctrl.sneaking = crouching and speed <= 0.05
  __shim.ctrl.run = p:isSprinting() and speed > 0.05
  __shim.ctrl.walk = not p:isSprinting() and not crouching
                     and not p:isSwimming() and speed > 0.05
  __shim.ctrl.idle = speed < 0.01 and not crouching
                     and not p:isSwimming() and p:getHealth() > 0

  -- climbing / ladder state
  local climbing = p:isClimbing()
  __shim.ctrl.climb = climbing and speed > 0.01
  __shim.ctrl.climbing = climbing and speed <= 0.01
  __shim.ctrl.ladder_up = climbing and vel.y > 0.01
  __shim.ctrl.ladder_down = climbing and vel.y < -0.01
  __shim.ctrl.ladder_stillness = climbing and math.abs(vel.y) <= 0.01

  -- hurt state: check if hurt time is active via NBT
  local nbt = p:getNbt()
  __shim.ctrl.attacked = nbt and (nbt.HurtTime or 0) > 0
end
