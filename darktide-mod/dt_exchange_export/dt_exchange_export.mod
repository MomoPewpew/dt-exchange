return {
	run = function()
		fassert(rawget(_G, "new_mod"), "`dt_exchange_export` encountered an error loading the Darktide Mod Framework.")

		new_mod("dt_exchange_export", {
			mod_script       = "dt_exchange_export/scripts/mods/dt_exchange_export/dt_exchange_export",
			mod_data         = "dt_exchange_export/scripts/mods/dt_exchange_export/dt_exchange_export_data",
			mod_localization = "dt_exchange_export/scripts/mods/dt_exchange_export/dt_exchange_export_localization",
		})
	end,
	packages = {},
}
