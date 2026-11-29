import type { BaseStat, Personal } from "./types"
import {
	CURIO_STAT_LABELS,
	CURIO_STAT_LIMITS,
	CURIO_TRAIT_IDS,
	findCurioMainStat,
	type CurioStat,
} from "./curioStats"
import { getWeaponFamilyForItem } from "./weaponCatalog"
import { calculateMaxBaseStats, findDumpStat } from "./components/Item/baseStats"
import localisation from "./localisation"

/** One item from the in-game export mod (the backend's own gear shape). */
export interface GameGear {
	uuid: string
	characterId?: string
	slots?: string[]
	masterDataInstance?: { id?: string; overrides?: Record<string, unknown> }
	/** Favourited in game (export version 2+; absent in older exports and shop purchases). */
	favorite?: boolean
}

export interface GameGearExport {
	source?: string
	version?: number
	/** Seconds since the epoch, from the game's clock. */
	exportedAt?: number
	items: GameGear[]
}

/** An item added after the last export: bought in a shop, or marked by hand. */
export interface Addition {
	item: GameGear
	/** Milliseconds since the epoch. */
	addedAt: number
	source: "purchase" | "manual"
}

export type RelicStat = Exclude<CurioStat, "wound">
export const RELIC_STATS: RelicStat[] = ["toughness", "health", "stamina"]
export const DEFAULT_WEAPON_TARGET = 1
export const DEFAULT_RELIC_TARGET = 3
/**
 * Weapon stat slot ids, best dump first. Stats not listed rank below all listed ones. Grows as we
 * learn which dump is best for each weapon; collections that keep the default pick up changes.
 */
export const DEFAULT_DUMP_RANKING = [
	"mobility",
	"stability",
	"quell-speed",
	"cleave-efficiency",
	"defences",
	"melee-damage",
	"thermal-resistance",
]
/** Defaults from earlier versions, stored before the default stopped being saved. */
const PREVIOUS_DEFAULT_RANKINGS = [["mobility", "stability"]]

/** How many copies of each perfect item the player wants per character. */
export interface Targets {
	/** Wanted copies of every weapon family + dump stat combination without its own entry. */
	weapon: number
	/** Wanted max-roll relics per main stat. */
	relics: Record<RelicStat, number>
	/** Per-combination overrides, keyed by `weaponKey()`. */
	weapons: Record<string, number>
	/**
	 * Stat slot ids from best to worst to dump. A perfect weapon with a better-ranked dump stat
	 * counts towards (covers) the same family with a worse-ranked one. Absent means
	 * `DEFAULT_DUMP_RANKING`.
	 */
	dumpRanking?: string[]
}

/**
 * The player's inventory: the latest in-game export exactly as the mod wrote it, plus items gained
 * since. Ownership is counted per character from these items.
 */
export interface Collection {
	version: 2
	export?: GameGearExport
	additions: Addition[]
	/** Offer ids already recorded as purchases, so a completed offer is only counted once. */
	recordedOffers: string[]
	targets: Targets
}

export type PerfectItem =
	| { kind: "weapon"; familyId: string; statId: string; label: string }
	| { kind: "relic"; stat: RelicStat; label: string }

export const defaultStatName = (name: string) => localisation[name]?.display_name ?? name

export function defaultTargets(): Targets {
	return {
		weapon: DEFAULT_WEAPON_TARGET,
		relics: {
			toughness: DEFAULT_RELIC_TARGET,
			health: DEFAULT_RELIC_TARGET,
			stamina: DEFAULT_RELIC_TARGET,
		},
		weapons: {},
	}
}

export function emptyCollection(): Collection {
	return { version: 2, additions: [], recordedOffers: [], targets: defaultTargets() }
}

/**
 * Describe an offer as a perfect item: a weapon with an 80/80/80/80/60 max-stat spread, or a
 * relic whose main stat (not wound) is at its maximum roll.
 */
export function getPerfectItem(
	offer: Personal,
	getStatName: (statName: string) => string = defaultStatName,
): PerfectItem | undefined {
	const overrides = offer.description.overrides

	if (offer.description.type === "gadget") {
		const main = findCurioMainStat(overrides.traits ?? [])
		if (!main || main.stat === "wound" || main.value !== CURIO_STAT_LIMITS[main.stat].max)
			return undefined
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
	return perfectWeapon(offer.description.id, dump, getStatName)
}

function perfectWeapon(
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

export function weaponKey(familyId: string, statId: string) {
	return `${familyId}:${statId}`
}

/** Identifies a perfect item regardless of which copy it is. */
export function itemKey(item: PerfectItem) {
	return item.kind === "weapon" ? weaponKey(item.familyId, item.statId) : `relic:${item.stat}`
}

export function targetFor(collection: Collection, item: PerfectItem): number {
	const { targets } = collection
	if (item.kind === "relic") return targets.relics[item.stat] ?? DEFAULT_RELIC_TARGET
	return targets.weapons[weaponKey(item.familyId, item.statId)] ?? targets.weapon
}

/** Read an exported item like a shop offer, so the same perfect-item rules apply to both. */
export function gearToOffer(gear: GameGear): Personal | undefined {
	const id = gear.masterDataInstance?.id
	if (!id) return undefined
	// Lua's JSON encoder writes empty lists as {}, so coerce the list fields back to arrays.
	const raw = gear.masterDataInstance?.overrides ?? {}
	const list = (value: unknown) => (Array.isArray(value) ? value : [])
	return {
		offerId: gear.uuid,
		description: {
			id,
			type: id.includes("/gadgets/") ? "gadget" : "weapon",
			overrides: {
				...raw,
				traits: list(raw["traits"]),
				perks: list(raw["perks"]),
				base_stats: list(raw["base_stats"]),
				expertise_stat_increases: list(raw["expertise_stat_increases"]),
			},
		},
	} as unknown as Personal
}

/** Store a shop offer in the export's gear shape, owned by the given character. */
export function offerToGear(offer: Personal, characterId: string): GameGear {
	const { filter_match: _ignored, ...overrides } = offer.description.overrides
	return {
		uuid: offer.offerId,
		characterId,
		masterDataInstance: {
			id: offer.description.id,
			overrides: JSON.parse(JSON.stringify(overrides)),
		},
	}
}

export function allGear(collection: Collection): GameGear[] {
	return [...(collection.export?.items ?? []), ...collection.additions.map(({ item }) => item)]
}

/** characterId -> item key -> copies owned */
export type OwnedIndex = Map<string, Map<string, number>>

const indexCache = new WeakMap<
	Collection,
	{ getStatName: (name: string) => string; index: OwnedIndex }
>()

/** Count every character's perfect items. Cached per collection object. */
export function ownedIndex(
	collection: Collection,
	getStatName: (statName: string) => string = defaultStatName,
): OwnedIndex {
	const cached = indexCache.get(collection)
	if (cached?.getStatName === getStatName) return cached.index
	const index: OwnedIndex = new Map()
	for (const gear of allGear(collection)) {
		if (!gear.characterId) continue
		const offer = gearToOffer(gear)
		const item = offer && getPerfectItem(offer, getStatName)
		if (!item) continue
		const counts = index.get(gear.characterId) ?? new Map<string, number>()
		index.set(gear.characterId, counts)
		const key = itemKey(item)
		counts.set(key, (counts.get(key) ?? 0) + 1)
	}
	indexCache.set(collection, { getStatName, index })
	return index
}

export function ownedCount(
	collection: Collection,
	characterId: string,
	item: PerfectItem,
	getStatName?: (statName: string) => string,
): number {
	return ownedIndex(collection, getStatName).get(characterId)?.get(itemKey(item)) ?? 0
}

/**
 * Where a dump stat sits in the ranking (lower is better); unranked stats share the last place.
 * Merged slot ids such as `cleave-damage__defences` take their best-ranked part.
 */
export function dumpRank(ranking: string[], statId: string): number {
	const ranks = statId
		.split("__")
		.map((part) => ranking.indexOf(part))
		.filter((rank) => rank >= 0)
	return ranks.length ? Math.min(...ranks) : ranking.length
}

/**
 * Copies of the same weapon family with a better-ranked dump stat. They make this one redundant:
 * family members convert freely, and a better dump is what you'd pick anyway. Always 0 for relics.
 */
export function betterOwnedCount(
	collection: Collection,
	characterId: string,
	item: PerfectItem,
	getStatName?: (statName: string) => string,
): number {
	if (item.kind !== "weapon") return 0
	const counts = ownedIndex(collection, getStatName).get(characterId)
	if (!counts) return 0
	const ranking = dumpRankingOf(collection)
	const rank = dumpRank(ranking, item.statId)
	const prefix = `${item.familyId}:`
	let total = 0
	for (const [key, copies] of counts) {
		if (key.startsWith(prefix) && dumpRank(ranking, key.slice(prefix.length)) < rank)
			total += copies
	}
	return total
}

/**
 * Whether the character has enough of this item, counting better-dump copies of the same family
 * towards it.
 */
export function isCoveredByBetter(
	collection: Collection,
	characterId: string,
	item: PerfectItem,
	getStatName?: (statName: string) => string,
): boolean {
	return (
		ownedCount(collection, characterId, item, getStatName) +
			betterOwnedCount(collection, characterId, item, getStatName) >=
		targetFor(collection, item)
	)
}

/** Whether the character already has as many copies as the player wants. */
export function isOwned(
	collection: Collection,
	characterId: string,
	item: PerfectItem,
	getStatName?: (statName: string) => string,
): boolean {
	return ownedCount(collection, characterId, item, getStatName) >= targetFor(collection, item)
}

function addItem(collection: Collection, item: GameGear, source: Addition["source"]): Collection {
	if (allGear(collection).some((gear) => gear.uuid === item.uuid)) return collection
	return {
		...collection,
		additions: [...collection.additions, { item, addedAt: Date.now(), source }],
	}
}

/** The player says they own this offer's item (on this character). */
export function addManual(
	collection: Collection,
	characterId: string,
	offer: Personal,
): Collection {
	return addItem(collection, offerToGear(offer, characterId), "manual")
}

/** Remove an item added since the last export (a purchase or manual mark). */
export function removeAddition(collection: Collection, uuid: string): Collection {
	return { ...collection, additions: collection.additions.filter(({ item }) => item.uuid !== uuid) }
}

/** Uuids of additions on this character that count as the given perfect item, newest first. */
export function additionsFor(
	collection: Collection,
	characterId: string,
	item: PerfectItem,
	getStatName: (statName: string) => string = defaultStatName,
): Addition[] {
	const key = itemKey(item)
	return collection.additions
		.filter(({ item: gear }) => {
			if (gear.characterId !== characterId) return false
			const offer = gearToOffer(gear)
			const perfect = offer && getPerfectItem(offer, getStatName)
			return !!perfect && itemKey(perfect) === key
		})
		.sort((a, b) => b.addedAt - a.addedAt)
}

/** Record a completed (bought) offer once, keyed by its offer id. */
export function recordPurchase(collection: Collection, gear: GameGear): Collection {
	if (collection.recordedOffers.includes(gear.uuid)) return collection
	return {
		...addItem(collection, gear, "purchase"),
		recordedOffers: [...collection.recordedOffers, gear.uuid],
	}
}

export function isGameGearExport(data: unknown): data is GameGearExport {
	return !!data && typeof data === "object" && Array.isArray((data as GameGearExport).items)
}

export interface ImportResult {
	collection: Collection
	scanned: number
	/** Additions dropped because the export is newer and already contains them. */
	replaced: number
	kept: number
}

/**
 * Make an export the new source of truth. Additions from before the export are dropped (the
 * export already has them); later ones are kept. Targets and the purchase record survive.
 */
export function importExport(collection: Collection, data: GameGearExport): ImportResult {
	const exportedAt = data.exportedAt ? data.exportedAt * 1000 : Number.POSITIVE_INFINITY
	const additions = collection.additions.filter(({ addedAt }) => addedAt > exportedAt)
	return {
		collection: { ...collection, export: data, additions },
		scanned: data.items.length,
		replaced: collection.additions.length - additions.length,
		kept: additions.length,
	}
}

export function setWeaponTarget(
	collection: Collection,
	familyId: string,
	statId: string,
	count: number | undefined,
): Collection {
	const weapons = { ...collection.targets.weapons }
	const key = weaponKey(familyId, statId)
	if (count === undefined || count === collection.targets.weapon) delete weapons[key]
	else weapons[key] = Math.max(0, Math.round(count))
	return { ...collection, targets: { ...collection.targets, weapons } }
}

export function setTarget(collection: Collection, item: PerfectItem, count: number): Collection {
	if (item.kind === "weapon") return setWeaponTarget(collection, item.familyId, item.statId, count)
	return {
		...collection,
		targets: {
			...collection.targets,
			relics: { ...collection.targets.relics, [item.stat]: Math.max(0, Math.round(count)) },
		},
	}
}

function count(value: unknown, fallback: number): number {
	return typeof value === "number" && Number.isFinite(value) && value >= 0
		? Math.round(value)
		: fallback
}

/**
 * Parse stored or pasted collection JSON. A raw export is accepted too. Data from the old per-class
 * format (version 1) can't be mapped to characters and is discarded. Throws when invalid.
 */
export function parseCollection(json: string): Collection {
	const data = JSON.parse(json)
	if (!data || typeof data !== "object") throw new Error("Collection must be a JSON object")
	if (isGameGearExport(data)) return importExport(emptyCollection(), data).collection
	if (data.version !== 2) return emptyCollection()
	if (data.export !== undefined && !isGameGearExport(data.export))
		throw new Error("export must be an in-game export with an items list")
	if (data.additions !== undefined && !Array.isArray(data.additions))
		throw new Error("additions must be a list")
	const defaults = defaultTargets()
	const targets = data.targets ?? {}
	const weapons: Record<string, number> = {}
	for (const [key, value] of Object.entries(targets.weapons ?? {})) {
		if (typeof value !== "number" || value < 0)
			throw new Error(`targets.weapons.${key} must be a non-negative number`)
		weapons[key] = Math.round(value)
	}
	return {
		version: 2,
		...(data.export ? { export: data.export } : {}),
		additions: (data.additions ?? []).filter(
			(addition: Addition) => addition?.item && typeof addition.item.uuid === "string",
		),
		recordedOffers: Array.isArray(data.recordedOffers)
			? data.recordedOffers.filter((id: unknown) => typeof id === "string")
			: [],
		targets: {
			weapon: count(targets.weapon, defaults.weapon),
			relics: {
				toughness: count(targets.relics?.toughness, defaults.relics.toughness),
				health: count(targets.relics?.health, defaults.relics.health),
				stamina: count(targets.relics?.stamina, defaults.relics.stamina),
			},
			weapons,
			...customRanking(
				Array.isArray(targets.dumpRanking)
					? targets.dumpRanking.filter((id: unknown) => typeof id === "string" && id)
					: undefined,
			),
		},
	}
}

const sameList = (a: string[], b: string[]) =>
	a.length === b.length && a.every((value, i) => value === b[i])

/** `{ dumpRanking }` when it differs from the default, otherwise nothing. */
function customRanking(ranking: string[] | undefined): Pick<Targets, "dumpRanking"> {
	if (!ranking) return {}
	const unique = [...new Set(ranking)]
	if ([DEFAULT_DUMP_RANKING, ...PREVIOUS_DEFAULT_RANKINGS].some((d) => sameList(unique, d)))
		return {}
	return { dumpRanking: unique }
}

export function dumpRankingOf(collection: Collection): string[] {
	return collection.targets.dumpRanking ?? DEFAULT_DUMP_RANKING
}

export function setDumpRanking(collection: Collection, dumpRanking: string[]): Collection {
	const { dumpRanking: _old, ...targets } = collection.targets
	return { ...collection, targets: { ...targets, ...customRanking(dumpRanking) } }
}

export interface FavoriteMismatches {
	/** Perfect items you haven't favourited (so you might scrap them by accident). */
	unfavoritedPerfect: { gear: GameGear; item: PerfectItem }[]
	/** Favourited items that aren't perfect. */
	favoritedImperfect: GameGear[]
	/** Favourited wound curios, left out because wound isn't tracked. */
	skippedWound: number
}

function isWoundCurio(offer: Personal) {
	const traits = offer.description.overrides.traits ?? []
	return (
		offer.description.type === "gadget" &&
		!findCurioMainStat(traits) &&
		traits.some(({ id }) => id === CURIO_TRAIT_IDS.wound)
	)
}

/**
 * Compare favourites with perfection, using the latest export. Undefined when the export doesn't
 * record favourites (made with an older version of the mod).
 */
export function favoriteMismatches(
	collection: Collection,
	getStatName: (statName: string) => string = defaultStatName,
): FavoriteMismatches | undefined {
	const items = collection.export?.items ?? []
	if (!items.some((gear) => typeof gear.favorite === "boolean")) return undefined
	const result: FavoriteMismatches = {
		unfavoritedPerfect: [],
		favoritedImperfect: [],
		skippedWound: 0,
	}
	for (const gear of items) {
		const offer = gearToOffer(gear)
		if (!offer) continue
		const item = getPerfectItem(offer, getStatName)
		if (item && !gear.favorite) result.unfavoritedPerfect.push({ gear, item })
		else if (!item && gear.favorite) {
			if (isWoundCurio(offer)) result.skippedWound++
			else result.favoritedImperfect.push(gear)
		}
	}
	return result
}
