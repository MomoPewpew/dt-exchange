import { describe, expect, test } from "vitest"
import type { FormFilterRule } from "../../types"
import { formDataToRules, rulesToFormData } from "./RuleBasedFilters.service"

function formRule(overrides: Partial<FormFilterRule> = {}): FormFilterRule {
	return {
		character: "",
		item: "",
		weaponFamily: "",
		weaponStats: [],
		curioStat: "",
		minCurioStat: "",
		type: "",
		blessing: "",
		perk: "",
		dumpStat: "",
		stat60: "",
		store: "",
		minBlessingRarity: "0",
		minPerkRarity: "0",
		minStats: "0",
		minRating: "0",
		color: "",
		stats: [],
		isOpen: true,
		...overrides,
	}
}

describe("dump stat rule conversion", () => {
	test("preserves arbitrary rarity selections across saving and reopening", () => {
		const rules = formDataToRules([formRule({ rarities: [1, 2, 5] })])
		expect(rules[0]?.rarities).toEqual([1, 2, 5])
		expect(formDataToRules(rulesToFormData(rules))[0]?.rarities).toEqual([1, 2, 5])
		expect(formDataToRules([formRule({ rarities: [] })])[0]?.rarities).toBeUndefined()
		expect(rulesToFormData([{}])[0]?.rarities).toEqual([])
	})
	test("converts comma-separated dump stat names to a filter array", () => {
		const [rule] = formDataToRules([formRule({ dumpStat: "Mobility, Defences" })])

		expect(rule?.dumpStat).toEqual(["Mobility", "Defences"])
	})

	test("restores a dump stat filter for the form editor", () => {
		const [form] = rulesToFormData([{ dumpStat: ["Mobility", "Defences"] }])

		expect(form?.dumpStat).toBe("Mobility, Defences")
	})
})

describe("stat 60 rule conversion", () => {
	test("round-trips the stat names", () => {
		const [rule] = formDataToRules([formRule({ stat60: "Mobility, any" })])
		expect(rule?.stat60).toEqual(["Mobility", "any"])
		expect(rulesToFormData([rule!])[0]?.stat60).toBe("Mobility, any")
	})

	test("omits an empty value", () => {
		expect(formDataToRules([formRule()])[0]?.stat60).toBeUndefined()
	})
})

describe("weapon family rule conversion", () => {
	test("stores only populated modifier requirements", () => {
		const [rule] = formDataToRules([
			formRule({
				weaponFamily: "combatsword_p3",
				weaponStats: [
					{ id: "cleave-damage__defences", min: "70" },
					{ id: "penetration", min: "" },
					{ id: "finesse", min: "80" },
					{ id: "damage", min: "0" },
					{ id: "mobility", min: "" },
				],
			}),
		])

		expect(rule?.weaponFamily).toBe("combatsword_p3")
		expect(rule?.weaponStats).toEqual([
			{ id: "cleave-damage__defences", min: 70 },
			{ id: "finesse", min: 80 },
		])
	})

	test("restores all five family slots and leaves unspecified values blank", () => {
		const [form] = rulesToFormData([
			{
				weaponFamily: "combatsword_p3",
				weaponStats: [{ id: "cleave-damage__defences", min: 70 }],
			},
		])

		expect(form?.weaponStats).toEqual([
			{ id: "cleave-damage__defences", min: "70" },
			{ id: "penetration", min: "" },
			{ id: "finesse", min: "" },
			{ id: "damage", min: "" },
			{ id: "mobility", min: "" },
		])
	})
})

describe("curio main stat rule conversion", () => {
	test("stores the selected stat and clamps its minimum to the obtainable maximum", () => {
		const [rule] = formDataToRules([
			formRule({ type: "curio", curioStat: "toughness", minCurioStat: "99" }),
		])

		expect(rule?.curioStat).toBe("toughness")
		expect(rule?.minCurioStat).toBe(17)
	})

	test("does not store a minimum for wounds", () => {
		const [rule] = formDataToRules([
			formRule({ type: "curio", curioStat: "wound", minCurioStat: "1" }),
		])

		expect(rule?.curioStat).toBe("wound")
		expect(rule?.minCurioStat).toBeUndefined()
	})
})
