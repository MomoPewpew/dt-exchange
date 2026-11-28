import { describe, expect, test } from "vitest"
import type { BaseStat, Personal, Character } from "../types"
import { compareStoreOffers, filterFunc, isOfferOwned } from "./Store"
import { addManual, emptyCollection } from "../collection"

const stats = (total: number): BaseStat[] => [{ name: "damage", value: total / 100 }]

function offer(id: string, modifierTotal: number, filterMatch: number | undefined): Personal {
	return {
		offerId: id,
		description: {
			type: "weapons",
			overrides: {
				base_stats: stats(modifierTotal),
				filter_match: filterMatch,
			},
		},
	} as Personal
}

describe("compareStoreOffers", () => {
	test("matches only selected rarities and leaves unselected rules unrestricted", () => {
		const character = { archetype: "veteran" } as Character
		for (const rarity of [1, 2, 3, 4, 5] as const) {
			const item = offer(`rarity-${rarity}`, 320, undefined)
			item.description.overrides.rarity = rarity
			filterFunc(character, "credits", item, [{ rarities: [1, 2] }], {})
			expect(item.description.overrides.filter_match).toBe(rarity <= 2 ? 0 : -1)
			filterFunc(character, "credits", item, [{ rarities: [1, 5] }, {}], {})
			expect(item.description.overrides.filter_match).toBe(rarity === 1 || rarity === 5 ? 0 : 1)
		}
	})
	test("puts matches in filter priority order before non-matches", () => {
		const offers = [
			offer("non-match-500", 380, -1),
			offer("match-400", 320, 0),
			offer("non-match-400", 320, -1),
			offer("match-500", 380, 1),
		]

		offers.sort((a, b) => compareStoreOffers(a, b, "itemRating", true))

		expect(offers.map(({ offerId }) => offerId)).toEqual([
			"match-400",
			"match-500",
			"non-match-500",
			"non-match-400",
		])
	})

	test("sorts each filter group by fractional power and resolves exact ties consistently", () => {
		const offers = [
			offer("lower", 320.1, 0),
			offer("b", 320.2, 0),
			offer("a", 320.2, 0),
			offer("later-rule", 380, 1),
		]
		const sort = (items: Personal[]) =>
			items.sort((a, b) => compareStoreOffers(a, b, "itemRating", true))
		expect(sort([...offers]).map(({ offerId }) => offerId)).toEqual([
			"a",
			"b",
			"lower",
			"later-rule",
		])
		expect(sort([...offers].reverse())).toEqual(sort([...offers]))
		expect(compareStoreOffers(offers[0], offers[0], "itemRating", true)).toBe(0)
	})

	test("uses only the selected ordering when match prioritization is disabled", () => {
		const offers = [offer("match-400", 320, 0), offer("non-match-500", 380, -1)]

		offers.sort((a, b) => compareStoreOffers(a, b, "itemRating", false))

		expect(offers.map(({ offerId }) => offerId)).toEqual(["non-match-500", "match-400"])
	})

	test("treats a missing filter result as a non-match", () => {
		const offers = [offer("missing", 320, undefined), offer("match", 320, 0)]

		offers.sort((a, b) => compareStoreOffers(a, b, "itemRating", true))

		expect(offers.map(({ offerId }) => offerId)).toEqual(["match", "missing"])
	})
})

describe("stat 60 filter", () => {
	const character = { archetype: "veteran" } as Character
	function weapon(...values: number[]): Personal {
		return {
			offerId: "weapon",
			description: {
				id: "weapon",
				type: "weapons",
				overrides: {
					base_stats: values.map((value, index) => ({ name: `stat-${index}`, value: value / 100 })),
					traits: [],
					perks: [],
				},
			},
		} as unknown as Personal
	}

	test("matches when any max stat is exactly 60", () => {
		const item = weapon(80, 80, 60, 80, 80)
		filterFunc(character, "credits", item, [{ stat60: ["any"] }], {})
		expect(item.description.overrides.filter_match).toBe(0)
	})

	test("rejects weapons without a 60 max stat", () => {
		const item = weapon(80, 80, 80, 70, 70)
		filterFunc(character, "credits", item, [{ stat60: "any" }], {})
		expect(item.description.overrides.filter_match).toBe(-1)
	})

	test("filters by the name of the 60 stat", () => {
		const item = weapon(80, 80, 60, 80, 80)
		filterFunc(character, "credits", item, [{ stat60: ["stat-1"] }, { stat60: ["stat-2"] }], {})
		expect(item.description.overrides.filter_match).toBe(1)
	})
})

describe("isOfferOwned", () => {
	function knife(values: number[], state = "active"): Personal {
		return {
			offerId: "k",
			state,
			description: {
				id: "content/items/weapons/player/melee/combatknife_p1_m1",
				type: "weapon",
				overrides: {
					base_stats: values.map((value, i) => ({ name: `s${i}`, value: value / 100 })),
					traits: [],
					perks: [],
				},
			},
		} as unknown as Personal
	}

	test("treats bought offers and collected perfect items as owned", () => {
		const perfect = knife([80, 80, 80, 80, 60])
		const collection = addManual(emptyCollection(), "c1", perfect)
		expect(isOfferOwned(perfect, "c1", collection)).toBe(true)
		expect(isOfferOwned(perfect, "c2", collection)).toBe(false)
		expect(isOfferOwned(knife([80, 80, 80, 70, 70], "completed"), "c1", emptyCollection())).toBe(
			true,
		)
		expect(isOfferOwned(knife([80, 80, 80, 70, 70]), "c1", collection)).toBe(false)
	})
})

describe("class names", () => {
	test("maps player-facing names to class ids and back", async () => {
		const { classNamesToIds, classIdsToNames } = await import("../types")
		expect(classNamesToIds("Arbites, hive scum,Skitarii, zealot")).toBe(
			"adamant, broker, cryptic, zealot",
		)
		expect(classIdsToNames("adamant, broker, cryptic, ogryn")).toBe(
			"Arbites, Hive Scum, Skitarius, Ogryn",
		)
	})
})

describe("blessings missing from the localisation", () => {
	test("are matched by their weapon catalog name instead of crashing", () => {
		const character = { archetype: "ogryn" } as Character
		const hammer = {
			offerId: "hammer",
			description: {
				id: "content/items/weapons/player/melee/ogryn_hammer_2h_p1_m1",
				type: "weapon",
				overrides: {
					base_stats: [],
					traits: [
						{ id: "content/items/traits/bespoke_ogryn_hammer_2h_p1/damage_vs_stagger", rarity: 1 },
					],
					perks: [],
				},
			},
		} as unknown as Personal
		filterFunc(character, "credits", hammer, [{ blessing: ["execution"] }], {})
		expect(hammer.description.overrides.filter_match).toBe(0)
		filterFunc(character, "credits", hammer, [{ blessing: ["limbsplitter"] }], {})
		expect(hammer.description.overrides.filter_match).toBe(-1)
	})
})
