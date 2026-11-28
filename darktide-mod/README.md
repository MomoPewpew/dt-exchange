# Armoury Exchange Export (Darktide mod)

Exports your weapons and curios to a JSON file that the Armoury Exchange extension can import,
so your collection reflects what you actually own (including crafted items and mission rewards).

## Install

1. Install the Darktide Mod Loader and the Darktide Mod Framework (DMF).
2. Copy the `dt_exchange_export` folder into the game's `mods` folder.
3. Add a line `dt_exchange_export` to `mods/mod_load_order.txt` (below `dmf`).

## Use

In the game (the Mourningstar is fine), type `/dtx_export` in chat, or bind a key under
Options → Mod Options → Armoury Exchange Export.

The mod writes `%APPDATA%/Fatshark/Darktide/dt_exchange_gear.json`. Under Steam Proton that is:

```
<steam library>/steamapps/compatdata/1361210/pfx/drive_c/users/steamuser/AppData/Roaming/Fatshark/Darktide/dt_exchange_gear.json
```

Open the dashboard, tick "Edit perfect-item collection", paste the file's contents and press
"Save collection". A game export is merged into your collection: perfect weapons are added, and
relic counts are raised to what you own. Nothing you marked manually is removed.

The file contains your item data (no login details). Don't share it if you'd rather keep that private.
