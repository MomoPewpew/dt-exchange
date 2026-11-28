import type { BaseStat, Personal } from "./types"
import {
	CURIO_STAT_LABELS,
	CURIO_STAT_LIMITS,
	findCurioMainStat,
	type CurioStat,
} from "./curioStats"
import { getWeaponFamilyForItem } from "./weaponCatalog"
import { calculateMaxBaseStats, findDumpStat } from "./components/Item/baseStats"

/** How many max-roll relics of one stat a class needs before that stat counts as owned. */
export const RELIC_TARGET = 3

/**
 * The player's own record of perfect items, keyed by class (character archetype).
 * Weapons: family id -> "all" (every dump stat owned) or the family stat ids owned with a 60 dump.
 * Relics: number of max-roll relics owned per main stat.
 */
export interface Collection {
	version: 1
	weapons: Record<string, Record<string, "all" | string[]>>
	relics: Record<string, Partial<Record<CurioStat, number>>>
	/** Offer ids already recorded automatically, so a completed offer is only counted once. */
	recordedOffers?: string[]
}

export type PerfectItem =
	| { kind: "weapon"; familyId: string; statId: string; label: string }
	| { kind: "relic"; stat: CurioStat; label: string }

export function emptyCollection(): Collection {
	return { version: 1, weapons: {}, relics: {} }
}

/**
 * Describe an offer as a perfect item: a weapon with an 80/80/80/80/60 max-stat spread, or a
 * relic whose main stat (not wound) is at its maximum roll.
 */
export function getPerfectItem(
	offer: Personal,
	getStatName: (statName: string) => string,
): PerfectItem | undefined {
	const overrides = offer.description.overrides

	if (offer.description.type === "gadget") {
		const main = findCurioMainStat(overrides.traits ?? [])
		if (!main || main.value !== CURIO_STAT_LIMITS[main.stat].max) return undefined
		return {
			kind: "relic",
			stat: main.stat,
			label: `${main.value}${main.stat === "stamina" ? "" : "%"} ${CURIO_STAT_LABELS[main.stat]}`,
		}
	}

	if (!overrides.base_stats?.length) return undefined
	const maxStats = calculateMaxBaseStats(overrides.base_stats, overrides.expertise_stat_increases)
	const dump = findDumpStat(maxStats)
	if (!dump) return undefined
	return weaponKey(offer.description.id, dump, getStatName)
}

function weaponKey(
	itemId: string,
	dump: BaseStat,
	getStatName: (statName: string) => string,
): PerfectItem {
	const statName = getStatName(dump.name)
	const family = getWeaponFamilyForItem(itemId)
	const slot = family?.stats.find(({ names }) => names.includes(statName))
	return {
		kind: "weapon",
		familyId: family?.id ?? itemId,
		statId: slot?.id ?? statName.toLowerCase(),
		label: `${statName} dump`,
	}
}

export function relicCount(collection: Collection, cls: string, stat: CurioStat): number {
	return collection.relics[cls]?.[stat] ?? 0
}

export function isOwned(collection: Collection, cls: string, item: PerfectItem): boolean {
	if (item.kind === "relic") return relicCount(collection, cls, item.stat) >= RELIC_TARGET
	const owned = collection.weapons[cls]?.[item.familyId]
	return owned === "all" || (!!owned && owned.includes(item.statId))
}

/** Record one more copy of the item. Weapons become owned; relics increase their count. */
export function addOwned(collection: Collection, cls: string, item: PerfectItem): Collection {
	if (item.kind === "relic") {
		return {
			...collection,
			relics: {
				...collection.relics,
				[cls]: {
					...collection.relics[cls],
					[item.stat]: relicCount(collection, cls, item.stat) + 1,
				},
			},
		}
	}
	if (isOwned(collection, cls, item)) return collection
	const owned = collection.weapons[cls]?.[item.familyId]
	const stats = Array.isArray(owned) ? owned : []
	return {
		...collection,
		weapons: {
			...collection.weapons,
			[cls]: { ...collection.weapons[cls], [item.familyId]: [...stats, item.statId] },
		},
	}
}

/**
 * Undo one copy. Relics decrease their count. A weapon family marked "all" is expanded to the
 * family's stats minus this one, so the other dump stats stay owned.
 */
export function removeOwned(
	collection: Collection,
	cls: string,
	item: PerfectItem,
	familyStatIds: string[] = [],
): Collection {
	if (item.kind === "relic") {
		return {
			...collection,
			relics: {
				...collection.relics,
				[cls]: {
					...collection.relics[cls],
					[item.stat]: Math.max(relicCount(collection, cls, item.stat) - 1, 0),
				},
			},
		}
	}
	const owned = collection.weapons[cls]?.[item.familyId]
	if (!owned) return collection
	const stats = (owned === "all" ? familyStatIds : owned).filter((id) => id !== item.statId)
	const classWeapons = { ...collection.weapons[cls] }
	if (stats.length) classWeapons[item.familyId] = stats
	else delete classWeapons[item.familyId]
	return { ...collection, weapons: { ...collection.weapons, [cls]: classWeapons } }
}

/** Record a completed (bought) offer once, keyed by its offer id. */
export function recordPurchase(
	collection: Collection,
	cls: string,
	offerId: string,
	item: PerfectItem,
): Collection {
	if (collection.recordedOffers?.includes(offerId)) return collection
	return {
		...addOwned(collection, cls, item),
		recordedOffers: [...(collection.recordedOffers ?? []), offerId],
	}
}

/** Parse and validate imported collection JSON. Throws with a readable message when invalid. */
export function parseCollection(json: string): Collection {
	const data = JSON.parse(json)
	if (!data || typeof data !== "object") throw new Error("Collection must be a JSON object")
	const weapons = data.weapons ?? {}
	const relics = data.relics ?? {}
	for (const [cls, families] of Object.entries(weapons)) {
		for (const [familyId, owned] of Object.entries(families as object)) {
			if (
				owned !== "all" &&
				!(Array.isArray(owned) && owned.every((id) => typeof id === "string"))
			) {
				throw new Error(`weapons.${cls}.${familyId} must be "all" or a list of stat ids`)
			}
		}
	}
	for (const [cls, counts] of Object.entries(relics)) {
		for (const [stat, count] of Object.entries(counts as object)) {
			if (!(stat in CURIO_STAT_LIMITS) || typeof count !== "number" || count < 0) {
				throw new Error(`relics.${cls}.${stat} must be a known stat with a non-negative count`)
			}
		}
	}
	return {
		version: 1,
		weapons,
		relics,
		...(Array.isArray(data.recordedOffers) ? { recordedOffers: data.recordedOffers } : {}),
	}
}

/** One item from the in-game export mod (the backend's own gear shape). */
export interface GameGear {
	uuid: string
	characterId?: string
	slots?: string[]
	masterDataInstance?: { id?: string; overrides?: Record<string, unknown> }
}

export interface GameGearExport {
	source?: string
	version?: number
	items: GameGear[]
}

export function isGameGearExport(data: unknown): data is GameGearExport {
	return !!data && typeof data === "object" && Array.isArray((data as GameGearExport).items)
}

export interface GameImportResult {
	collection: Collection
	weapons: number
	relics: number
	scanned: number
	unknownCharacters: number
}

/**
 * Merge the player's real inventory into the collection. Perfect weapons are added; relic counts
 * are raised to what the inventory actually holds (never lowered, so manual marks survive).
 */
export function importGameGear(
	collection: Collection,
	data: GameGearExport,
	archetypeByCharacterId: Record<string, string>,
	getStatName: (statName: string) => string,
): GameImportResult {
	let result = collection
	let weapons = 0
	let unknownCharacters = 0
	const relicCounts: Record<string, Partial<Record<CurioStat, number>>> = {}

	for (const gear of data.items) {
		const id = gear.masterDataInstance?.id
		if (!id) continue
		const archetype = gear.characterId ? archetypeByCharacterId[gear.characterId] : undefined
		if (!archetype) {
			unknownCharacters++
			continue
		}
		// Lua's JSON encoder writes empty lists as {}, so coerce the list fields back to arrays.
		const raw = gear.masterDataInstance?.overrides ?? {}
		const list = (value: unknown) => (Array.isArray(value) ? value : [])
		const overrides = {
			...raw,
			traits: list(raw["traits"]),
			perks: list(raw["perks"]),
			base_stats: list(raw["base_stats"]),
			...(Array.isArray(raw["expertise_stat_increases"]) ? {} : { expertise_stat_increases: [] }),
		}
		const offer = {
			offerId: gear.uuid,
			description: {
				id,
				type: id.includes("/gadgets/") ? "gadget" : "weapons",
				overrides,
			},
		} as unknown as Personal
		const item = getPerfectItem(offer, getStatName)
		if (!item) continue
		if (item.kind === "weapon") {
			if (!isOwned(result, archetype, item)) weapons++
			result = addOwned(result, archetype, item)
		} else {
			const counts = (relicCounts[archetype] ??= {})
			counts[item.stat] = (counts[item.stat] ?? 0) + 1
		}
	}

	let relics = 0
	for (const [archetype, counts] of Object.entries(relicCounts)) {
		for (const [stat, count] of Object.entries(counts) as [CurioStat, number][]) {
			const current = relicCount(result, archetype, stat)
			if (count > current) {
				relics += count - current
				result = {
					...result,
					relics: { ...result.relics, [archetype]: { ...result.relics[archetype], [stat]: count } },
				}
			}
		}
	}

	return { collection: result, weapons, relics, scanned: data.items.length, unknownCharacters }
}
