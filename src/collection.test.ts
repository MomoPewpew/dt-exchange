import { describe, expect, test } from "vitest"
import type { Personal } from "./types"
import {
	addOwned,
	emptyCollection,
	getPerfectItem,
	importGameGear,
	isOwned,
	parseCollection,
	recordPurchase,
	removeOwned,
	type PerfectItem,
} from "./collection"

const KNIFE = "content/items/weapons/player/melee/combatknife_p1_m1"
const STAT_NAMES = ["Penetration", "First Target", "Finesse", "Damage", "Mobility"]
const statName = (name: string) => name

function weapon(values: number[], id = KNIFE): Personal {
	return {
		offerId: "w",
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

function relic(traitSuffix: string, value: number): Personal {
	return {
		offerId: "r",
		description: {
			id: "relic",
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

describe("ownership", () => {
	test("weapons are owned per class, family and dump stat", () => {
		const collection = addOwned(emptyCollection(), "zealot", knifeMobility)
		expect(isOwned(collection, "zealot", knifeMobility)).toBe(true)
		expect(isOwned(collection, "psyker", knifeMobility)).toBe(false)
		expect(isOwned(collection, "zealot", { ...knifeMobility, statId: "finesse" })).toBe(false)
	})

	test('"all" covers every dump stat and removing one keeps the rest', () => {
		const collection = parseCollection(
			JSON.stringify({ weapons: { zealot: { combatknife_p1: "all" } } }),
		)
		expect(isOwned(collection, "zealot", { ...knifeMobility, statId: "damage" })).toBe(true)
		const removed = removeOwned(collection, "zealot", knifeMobility, [
			"penetration",
			"first-target",
			"finesse",
			"damage",
			"mobility",
		])
		expect(isOwned(removed, "zealot", knifeMobility)).toBe(false)
		expect(isOwned(removed, "zealot", { ...knifeMobility, statId: "damage" })).toBe(true)
	})

	test("relics count as owned from three copies", () => {
		let collection = emptyCollection()
		for (let i = 0; i < 2; i++) collection = addOwned(collection, "veteran", health)
		expect(isOwned(collection, "veteran", health)).toBe(false)
		collection = addOwned(collection, "veteran", health)
		expect(isOwned(collection, "veteran", health)).toBe(true)
		expect(isOwned(removeOwned(collection, "veteran", health), "veteran", health)).toBe(false)
	})

	test("a bought offer is only recorded once", () => {
		let collection = recordPurchase(emptyCollection(), "ogryn", "offer-1", health)
		collection = recordPurchase(collection, "ogryn", "offer-1", health)
		expect(collection.relics["ogryn"]?.health).toBe(1)
	})
})

describe("parseCollection", () => {
	test("rejects malformed data", () => {
		expect(() => parseCollection('{"weapons":{"zealot":{"x":5}}}')).toThrow()
		expect(() => parseCollection('{"relics":{"zealot":{"luck":1}}}')).toThrow()
		expect(() => parseCollection("nope")).toThrow()
	})
})

describe("importGameGear", () => {
	const gear = (
		uuid: string,
		characterId: string,
		id: string,
		overrides: Record<string, unknown>,
	) => ({
		uuid,
		characterId,
		slots: ["slot_primary"],
		masterDataInstance: { id, overrides },
	})
	const knifeStats = (values: number[]) => ({
		base_stats: values.map((value, i) => ({ name: STAT_NAMES[i], value: value / 100 })),
	})
	const healthRelic = (value: number) => ({
		traits: [
			{ id: "content/items/traits/gadget_inate_trait/trait_inate_gadget_health", rarity: 4, value },
		],
	})
	const RELIC = "content/items/gadgets/defensive_gadget_1"

	test("adds perfect weapons and raises relic counts per class", () => {
		const start = addOwned(emptyCollection(), "zealot", health)
		const result = importGameGear(
			start,
			{
				items: [
					gear("a", "c-zealot", KNIFE, knifeStats([80, 80, 80, 80, 60])),
					gear("b", "c-zealot", KNIFE, knifeStats([80, 80, 80, 70, 70])),
					gear("c", "c-zealot", RELIC, healthRelic(0.8)),
					gear("d", "c-zealot", RELIC, healthRelic(0.8)),
					gear("e", "c-zealot", RELIC, healthRelic(0.5)),
					gear("f", "c-gone", KNIFE, knifeStats([80, 80, 80, 80, 60])),
				],
			},
			{ "c-zealot": "zealot" },
			statName,
		)
		expect(isOwned(result.collection, "zealot", knifeMobility)).toBe(true)
		expect(result.collection.relics["zealot"]?.health).toBe(2)
		expect(result).toMatchObject({ weapons: 1, relics: 1, scanned: 6, unknownCharacters: 1 })
	})

	test("never lowers relic counts that are already higher", () => {
		let start = emptyCollection()
		for (let i = 0; i < 3; i++) start = addOwned(start, "zealot", health)
		const result = importGameGear(
			start,
			{ items: [gear("c", "c1", RELIC, healthRelic(0.8))] },
			{ c1: "zealot" },
			statName,
		)
		expect(result.collection.relics["zealot"]?.health).toBe(3)
	})
})
