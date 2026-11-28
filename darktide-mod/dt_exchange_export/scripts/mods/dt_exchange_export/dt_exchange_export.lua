local mod = get_mod("dt_exchange_export")

-- Raw Lua io/os are only reachable through the mod loader's sandbox escape.
local _io = Mods.lua.io
local _os = Mods.lua.os

local FILE_NAME = "dt_exchange_gear.json"
local EXPORT_VERSION = 1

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

-- Keep only the fields the extension needs, in the backend's own shape.
local function export_entry(gear_id, gear)
	return {
		uuid = gear.uuid or gear_id,
		characterId = gear.characterId,
		slots = gear.slots,
		masterDataInstance = gear.masterDataInstance,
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
			mod:echo(string.format("Armoury Exchange Export: wrote %d items to %s", #items, path))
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
