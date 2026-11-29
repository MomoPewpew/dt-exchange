import { describe, expect, test } from "vitest"
import type { Personal } from "./types"
import {
	addManual,
	betterOwnedCount,
	DEFAULT_DUMP_RANKING,
	dumpRank,
	dumpRankingOf,
	favoriteMismatches,
	emptyCollection,
	gearToOffer,
	getPerfectItem,
	importExport,
	isCoveredByBetter,
	isOwned,
	offerToGear,
	ownedCount,
	parseCollection,
	recordPurchase,
	removeAddition,
	setDumpRanking,
	setTarget,
	type Collection,
	type GameGear,
	type PerfectItem,
} from "./collection"

const KNIFE = "content/items/weapons/player/melee/combatknife_p1_m1"
const STAT_NAMES = ["Penetration", "First Target", "Finesse", "Damage", "Mobility"]
const statName = (name: string) => name

function weapon(values: number[], offerId = "w", id = KNIFE): Personal {
	return {
		offerId,
		description: {
			id,
			type: "weapon",
			overrides: {
				base_stats: values.map((value, i) => ({ name: STAT_NAMES[i]!, value: value / 100 })),
				traits: [],
				perks: [],
			},
		},
	} as unknown as Personal
}

function relic(traitSuffix: string, value: number, offerId = "r"): Personal {
	return {
		offerId,
		description: {
			id: "content/items/gadgets/defensive_gadget_7",
			type: "gadget",
			overrides: {
				traits: [
					{ id: `content/items/traits/gadget_inate_trait/${traitSuffix}`, rarity: 4, value },
				],
				perks: [],
			},
		},
	} as unknown as Personal
}

const knifeMobility: PerfectItem = {
	kind: "weapon",
	familyId: "combatknife_p1",
	statId: "mobility",
	label: "Mobility dump",
}
const health: PerfectItem = { kind: "relic", stat: "health", label: "21% Health" }

describe("getPerfectItem", () => {
	test("describes a perfect weapon by family and dump stat", () => {
		expect(getPerfectItem(weapon([80, 80, 80, 80, 60]), statName)).toEqual(knifeMobility)
	})

	test("ignores weapons without a perfect dump", () => {
		expect(getPerfectItem(weapon([80, 80, 80, 70, 70]), statName)).toBeUndefined()
	})

	test("describes max-roll relics and ignores lower rolls and wounds", () => {
		expect(getPerfectItem(relic("trait_inate_gadget_health", 0.8), statName)).toEqual(health)
		expect(getPerfectItem(relic("trait_inate_gadget_health", 0.7), statName)).toBeUndefined()
		expect(getPerfectItem(relic("trait_inate_gadget_stamina", 1), statName)?.label).toBe(
			"3 Stamina",
		)
		expect(getPerfectItem(relic("trait_inate_gadget_health_segment", 1), statName)).toBeUndefined()
	})
})

const perfectKnife = (offerId: string) => weapon([80, 80, 80, 80, 60], offerId)
const maxHealth = (offerId: string) => relic("trait_inate_gadget_health", 0.8, offerId)

function withExport(items: GameGear[], exportedAt?: number): Collection {
	return importExport(emptyCollection(), {
		source: "dt_exchange_export",
		...(exportedAt ? { exportedAt } : {}),
		items,
	}).collection
}

describe("better dumps", () => {
	const finesseKnife = (offerId: string) => weapon([80, 80, 60, 80, 80], offerId)
	const penetrationKnife = (offerId: string) => weapon([60, 80, 80, 80, 80], offerId)
	const knifeFinesse: PerfectItem = { ...knifeMobility, statId: "finesse", label: "Finesse dump" }
	const knifePenetration: PerfectItem = {
		...knifeMobility,
		statId: "penetration",
		label: "Penetration dump",
	}

	test("ranks listed stats in order, merged slots by their best part, the rest last", () => {
		const ranking = ["mobility", "stability"]
		expect(dumpRank(ranking, "mobility")).toBe(0)
		expect(dumpRank(ranking, "stability")).toBe(1)
		expect(dumpRank(ranking, "finesse")).toBe(2)
		expect(dumpRank(ranking, "damage")).toBe(2)
		expect(dumpRank(ranking, "collateral__stability")).toBe(1)
	})

	test("a mobility dump covers the same family with any other dump", () => {
		const collection = withExport([offerToGear(perfectKnife("a"), "c1")])
		expect(isOwned(collection, "c1", knifeFinesse, statName)).toBe(false)
		expect(betterOwnedCount(collection, "c1", knifeFinesse, statName)).toBe(1)
		expect(isCoveredByBetter(collection, "c1", knifeFinesse, statName)).toBe(true)
		expect(isCoveredByBetter(collection, "c2", knifeFinesse, statName)).toBe(false)
		// Nothing ranks above mobility.
		expect(betterOwnedCount(collection, "c1", knifeMobility, statName)).toBe(0)
	})

	test("unranked dumps don't cover each other, and worse dumps never cover better ones", () => {
		const collection = withExport([offerToGear(finesseKnife("a"), "c1")])
		expect(isCoveredByBetter(collection, "c1", knifePenetration, statName)).toBe(false)
		expect(isCoveredByBetter(collection, "c1", knifeMobility, statName)).toBe(false)
		expect(isCoveredByBetter(collection, "c1", knifeFinesse, statName)).toBe(true)
	})

	test("follows a custom ranking and the wanted count", () => {
		let collection = withExport([
			offerToGear(finesseKnife("a"), "c1"),
			offerToGear(penetrationKnife("b"), "c1"),
		])
		collection = setDumpRanking(collection, ["mobility", "finesse"])
		expect(betterOwnedCount(collection, "c1", knifePenetration, statName)).toBe(1)
		collection = setTarget(collection, knifePenetration, 3)
		// One penetration plus one finesse is two of the three wanted.
		expect(isCoveredByBetter(collection, "c1", knifePenetration, statName)).toBe(false)
		collection = addManual(collection, "c1", perfectKnife("c"))
		expect(isCoveredByBetter(collection, "c1", knifePenetration, statName)).toBe(true)
	})

	test("relics are never covered by other relics", () => {
		const collection = withExport([offerToGear(relic("trait_inate_gadget_toughness", 0.17), "c1")])
		expect(betterOwnedCount(collection, "c1", health, statName)).toBe(0)
	})

	test("only a custom ranking is stored, so the default can keep growing", () => {
		expect(dumpRankingOf(emptyCollection())).toEqual(DEFAULT_DUMP_RANKING)
		expect(DEFAULT_DUMP_RANKING.slice(0, 3)).toEqual(["mobility", "stability", "quell-speed"])
		const custom = setDumpRanking(emptyCollection(), ["stability", "mobility", "stability"])
		expect(parseCollection(JSON.stringify(custom)).targets.dumpRanking).toEqual([
			"stability",
			"mobility",
		])
		expect(setDumpRanking(custom, [...DEFAULT_DUMP_RANKING]).targets.dumpRanking).toBeUndefined()
		// A saved copy of an older default follows the current one.
		const old = '{"version":2,"targets":{"dumpRanking":["mobility","stability"]}}'
		expect(parseCollection(old).targets.dumpRanking).toBeUndefined()
	})

	test("quell speed covers other force staff dumps", () => {
		const staff = "content/items/weapons/player/ranged/forcestaff_p1_m1"
		const names = ["Warp Resistance", "Quell Speed", "Charge Rate", "Blast Radius", "Damage"]
		const make = (values: number[], offerId: string) => {
			const offer = weapon(values, offerId, staff)
			offer.description.overrides.base_stats!.forEach((stat, i) => (stat.name = names[i]!))
			return offer
		}
		const collection = withExport([offerToGear(make([80, 60, 80, 80, 80], "q"), "c1")])
		const chargeDump = getPerfectItem(make([80, 80, 60, 80, 80], "c"), statName)!
		expect(isCoveredByBetter(collection, "c1", chargeDump, statName)).toBe(true)
	})
})

describe("ownership", () => {
	test("is counted per character from the export", () => {
		const collection = withExport([offerToGear(perfectKnife("a"), "c1")])
		expect(ownedCount(collection, "c1", knifeMobility, statName)).toBe(1)
		expect(isOwned(collection, "c1", knifeMobility, statName)).toBe(true)
		expect(isOwned(collection, "c2", knifeMobility, statName)).toBe(false)
		expect(isOwned(collection, "c1", { ...knifeMobility, statId: "finesse" }, statName)).toBe(false)
	})

	test("compares against the wanted count", () => {
		let collection = withExport([offerToGear(perfectKnife("a"), "c1")])
		collection = setTarget(collection, knifeMobility, 2)
		expect(isOwned(collection, "c1", knifeMobility, statName)).toBe(false)
		collection = addManual(collection, "c1", perfectKnife("b"))
		expect(isOwned(collection, "c1", knifeMobility, statName)).toBe(true)
		expect(isOwned(removeAddition(collection, "b"), "c1", knifeMobility, statName)).toBe(false)
		// Back to the default drops the override.
		expect(setTarget(collection, knifeMobility, 1).targets.weapons).toEqual({})
	})

	test("wants three max-roll relics per stat by default", () => {
		let collection = emptyCollection()
		for (const id of ["1", "2"]) collection = addManual(collection, "c1", maxHealth(id))
		expect(isOwned(collection, "c1", health, statName)).toBe(false)
		collection = addManual(collection, "c1", maxHealth("3"))
		expect(isOwned(collection, "c1", health, statName)).toBe(true)
		expect(isOwned(setTarget(collection, health, 4), "c1", health, statName)).toBe(false)
	})

	test("adding the same item twice counts it once", () => {
		const collection = addManual(
			addManual(emptyCollection(), "c1", maxHealth("x")),
			"c1",
			maxHealth("x"),
		)
		expect(ownedCount(collection, "c1", health, statName)).toBe(1)
	})
})

describe("recordPurchase", () => {
	test("records a completed offer once, even after a new export", () => {
		let collection = recordPurchase(emptyCollection(), offerToGear(maxHealth("offer-1"), "c1"))
		collection = recordPurchase(collection, offerToGear(maxHealth("offer-1"), "c1"))
		expect(ownedCount(collection, "c1", health, statName)).toBe(1)
		collection = importExport(collection, {
			items: [],
			exportedAt: Date.now() / 1000 + 60,
		}).collection
		expect(collection.additions).toEqual([])
		collection = recordPurchase(collection, offerToGear(maxHealth("offer-1"), "c1"))
		expect(collection.additions).toEqual([])
	})

	test("does not store the filter_match the filters write onto offers", () => {
		const offer = perfectKnife("m")
		offer.description.overrides.filter_match = 2
		expect(offerToGear(offer, "c1").masterDataInstance?.overrides).not.toHaveProperty(
			"filter_match",
		)
	})
})

describe("importExport", () => {
	test("keeps additions newer than the export and drops older ones", () => {
		let collection = addManual(emptyCollection(), "c1", maxHealth("old"))
		collection = {
			...collection,
			additions: collection.additions.map((a) => ({ ...a, addedAt: 1_000 })),
		}
		collection = addManual(collection, "c1", maxHealth("new"))
		const result = importExport(collection, { items: [], exportedAt: 500 })
		expect(result.replaced).toBe(1)
		expect(result.collection.additions.map(({ item }) => item.uuid)).toEqual(["new"])
	})

	test("reads the export's Lua-encoded empty lists", () => {
		const gear: GameGear = {
			uuid: "g",
			characterId: "c1",
			masterDataInstance: {
				id: "content/items/gadgets/defensive_gadget_7",
				overrides: {
					traits: [
						{ id: "content/items/traits/gadget_inate_trait/trait_inate_gadget_health", value: 0.8 },
					],
					perks: {},
				},
			},
		}
		expect(gearToOffer(gear)?.description.overrides.perks).toEqual([])
		expect(ownedCount(withExport([gear]), "c1", health, statName)).toBe(1)
	})
})

describe("parseCollection", () => {
	test("round-trips, accepts a raw export, and discards the old per-class format", () => {
		const collection = setTarget(withExport([offerToGear(perfectKnife("a"), "c1")], 100), health, 5)
		expect(parseCollection(JSON.stringify(collection))).toEqual(collection)
		expect(parseCollection(JSON.stringify(collection.export)).export?.items).toHaveLength(1)
		expect(parseCollection('{"version":1,"weapons":{},"relics":{}}')).toEqual(emptyCollection())
	})

	test("rejects invalid data", () => {
		expect(() => parseCollection('{"version":2,"additions":5}')).toThrow()
		expect(() => parseCollection('{"version":2,"targets":{"weapons":{"x":-1}}}')).toThrow()
		expect(() => parseCollection("nope")).toThrow()
	})
})

describe("favoriteMismatches", () => {
	test("lists unfavourited perfect items and favourited imperfect ones", () => {
		const gear = (offer: Personal, favorite: boolean) => ({ ...offerToGear(offer, "c1"), favorite })
		const collection = withExport([
			gear(perfectKnife("perfect-plain"), false),
			gear(perfectKnife("perfect-fav"), true),
			gear(weapon([80, 80, 80, 70, 70], "meh-fav"), true),
			gear(weapon([80, 80, 80, 70, 70], "meh-plain"), false),
			gear(relic("trait_inate_gadget_health_segment", 0.5, "wound-fav"), true),
			gear(relic("trait_inate_gadget_health", 0.7, "low-health-fav"), true),
		])
		const result = favoriteMismatches(collection, statName)!
		expect(result.unfavoritedPerfect.map(({ gear }) => gear.uuid)).toEqual(["perfect-plain"])
		expect(result.favoritedImperfect.map(({ uuid }) => uuid)).toEqual(["meh-fav", "low-health-fav"])
		expect(result.skippedWound).toBe(1)
	})

	test("is unavailable for exports without favourites", () => {
		expect(favoriteMismatches(withExport([offerToGear(perfectKnife("a"), "c1")]))).toBeUndefined()
	})
})
