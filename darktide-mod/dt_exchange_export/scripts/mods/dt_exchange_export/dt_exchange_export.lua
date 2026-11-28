local mod = get_mod("dt_exchange_export")

-- Raw Lua io/os are only reachable through the mod loader's sandbox escape.
local _io = Mods.lua.io
local _os = Mods.lua.os

local FILE_NAME = "dt_exchange_gear.json"
local EXPORT_VERSION = 2

-- Weapons and curios; skip cosmetics, portraits, emotes and so on.
local EXPORTED_SLOTS = {
	slot_primary = true,
	slot_secondary = true,
	slot_attachment_1 = true,
	slot_attachment_2 = true,
	slot_attachment_3 = true,
}

local function output_path()
	local appdata = _os.getenv("APPDATA")
	if not appdata or appdata == "" then
		return FILE_NAME
	end
	return appdata .. "/Fatshark/Darktide/" .. FILE_NAME
end

local function is_exported(gear)
	if type(gear.slots) ~= "table" then
		return false
	end
	for _, slot in ipairs(gear.slots) do
		if EXPORTED_SLOTS[slot] then
			return true
		end
	end
	return false
end

local function write_file(path, contents)
	local file, err = _io.open(path, "w")
	if not file then
		return false, err
	end
	file:write(contents)
	file:close()
	return true
end

-- Favourites live in each character's local save data (favorite_items[gear_id] = true), not on
-- the item itself.
local function is_favorite(character_id, gear_id)
	if not character_id or not Managers.save then
		return false
	end
	local ok, favorite = pcall(function()
		local character_data = Managers.save:character_data(character_id)
		local favorites = character_data and character_data.favorite_items
		return favorites and favorites[gear_id]
	end)
	return ok and favorite == true
end

-- The backend's own gear shape, plus whether the item is favourited.
local function export_entry(gear_id, gear)
	local uuid = gear.uuid or gear_id
	return {
		uuid = uuid,
		characterId = gear.characterId,
		slots = gear.slots,
		masterDataInstance = gear.masterDataInstance,
		favorite = is_favorite(gear.characterId, gear_id),
	}
end

mod.export_gear = function()
	local gear_service = Managers.data_service and Managers.data_service.gear
	if not gear_service then
		mod:echo("Armoury Exchange Export: gear service not ready yet. Try again in the Mourningstar.")
		return
	end

	mod:echo("Armoury Exchange Export: fetching your gear...")

	gear_service:fetch_gear():next(function(gear_list)
		local items = {}
		for gear_id, gear in pairs(gear_list or {}) do
			if is_exported(gear) then
				items[#items + 1] = export_entry(gear_id, gear)
			end
		end
		local favorites = 0
		for _, item in ipairs(items) do
			if item.favorite then
				favorites = favorites + 1
			end
		end

		local ok_encode, json = pcall(cjson.encode, {
			source = "dt_exchange_export",
			version = EXPORT_VERSION,
			exportedAt = _os.time(),
			items = items,
		})
		if not ok_encode then
			mod:echo("Armoury Exchange Export: could not encode gear (" .. tostring(json) .. ")")
			return
		end

		local path = output_path()
		local ok_write, err = write_file(path, json)
		if ok_write then
			mod:echo(string.format("Armoury Exchange Export: wrote %d items (%d favourited) to %s", #items, favorites, path))
		else
			mod:echo("Armoury Exchange Export: could not write " .. path .. " (" .. tostring(err) .. ")")
		end
	end):catch(function(error)
		mod:echo("Armoury Exchange Export: fetching gear failed (" .. tostring(error and error.description or error) .. ")")
	end)
end

mod:command("dtx_export", mod:localize("mod_description"), function()
	mod.export_gear()
end)
