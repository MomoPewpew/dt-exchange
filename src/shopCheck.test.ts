import { describe, expect, test } from "vitest"
import { checkShops, type Fetcher } from "./shopCheck"
import { addManual, emptyCollection, getPerfectItem, isOwned, setDumpRanking } from "./collection"
import localisation from "./localisation"
import type { Personal } from "./types"
import { newerUser } from "./extensionStorage"
import type { User } from "./types"

const KNIFE = "content/items/weapons/player/melee/combatknife_p1_m1"
const statNames = ["armor_pierce", "first_target", "finesse", "dps", "mobility"].map(
	(stat) => `combatknife_p1_m1_${stat}_stat`,
)

function offer(offerId: string, values: number[], state = "active") {
	return {
		offerId,
		state,
		description: {
			id: KNIFE,
			type: "weapon",
			overrides: {
				rarity: 4,
				base_stats: values.map((value, i) => ({ name: statNames[i], value: value / 100 })),
				traits: [],
				perks: [],
			},
		},
	}
}

function fakeFetcher(offers: unknown[], rotationEnd = Date.now() + 3_600_000): Fetcher {
	return (async (path: string) => {
		if (path.startsWith("/web/")) {
			return { characters: [{ id: "c1", name: "Kasr", archetype: "zealot", level: 30 }] }
		}
		if (path === "/master-data/meta/items") return { playerItems: { href: "items-v1" } }
		if (path === "items-v1") return {}
		if (path.includes("credits_store")) {
			return { personal: offers, currentRotationEnd: String(rotationEnd) }
		}
		throw new Error("no marks store")
	}) as Fetcher
}

describe("checkShops", () => {
	const rules = [{ unowned: true }]

	test("reports perfect, unowned, active offers once", async () => {
		const offers = [
			offer("perfect", [80, 80, 80, 80, 60]),
			offer("meh", [80, 80, 80, 70, 70]),
			offer("bought", [80, 80, 80, 80, 60], "completed"),
		]
		const result = await checkShops(fakeFetcher(offers), rules, emptyCollection(), new Set())
		expect(result.hits.map((hit) => hit.offerId)).toEqual(["perfect"])
		expect(result.purchases.map((p) => [p.offerId, p.gear.characterId])).toEqual([["bought", "c1"]])
		expect(result.nextRotationEnd).toBeGreaterThan(Date.now())

		const again = await checkShops(
			fakeFetcher(offers),
			rules,
			emptyCollection(),
			new Set(["perfect"]),
		)
		expect(again.hits).toEqual([])
	})

	test("skips items already in the collection; other rules match without it", async () => {
		const offers = [offer("perfect", [80, 80, 80, 80, 60])]
		const perfect = getPerfectItem(
			offers[0] as unknown as Personal,
			(name) => localisation[name].display_name,
		)!
		const owned = addManual(emptyCollection(), "c1", offers[0] as unknown as Personal)
		expect((await checkShops(fakeFetcher(offers), rules, owned, new Set())).hits).toEqual([])
		expect(isOwned(owned, "c2", perfect)).toBe(false)
		// Any rule counts, like the dashboard's highlighting: an empty rule matches everything.
		expect(
			(await checkShops(fakeFetcher(offers), [{}], owned, new Set())).hits.map((h) => h.offerId),
		).toEqual(["perfect"])
		// With rule-based filtering off, nothing matches.
		const off = { filterOption: "none" as const, hideOwned: "off" as const, rulesEnabled: false }
		expect((await checkShops(fakeFetcher(offers), [{}], owned, new Set(), off)).hits).toEqual([])
	})
})

describe("newerUser", () => {
	const user = (Sub: string, RefreshAt: number) => ({ Sub, RefreshAt }) as User
	test("prefers the fresher session for the same account and the page's account otherwise", () => {
		expect(newerUser(user("a", 1), user("a", 2))?.RefreshAt).toBe(2)
		expect(newerUser(user("a", 3), user("a", 2))?.RefreshAt).toBe(3)
		expect(newerUser(user("a", 1), user("b", 9))?.Sub).toBe("a")
		expect(newerUser(undefined, user("b", 9))?.Sub).toBe("b")
	})

	test("only reports offers the dashboard would show with the saved view settings", async () => {
		const mobility = offer("mobility", [80, 80, 80, 80, 60])
		const finesse = offer("finesse", [80, 80, 60, 80, 80])
		const owned = addManual(emptyCollection(), "c1", mobility as unknown as Personal)
		const ids = async (view: Parameters<typeof checkShops>[4]) =>
			(
				await checkShops(fakeFetcher([finesse]), [{ unowned: true }], owned, new Set(), view)
			).hits.map((hit) => hit.offerId)
		// The rule only asks for an exact match, so a finesse dump is still "not in the collection".
		expect(await ids({ filterOption: "none", hideOwned: "exact", rulesEnabled: true })).toEqual([
			"finesse",
		])
		// Hidden on the dashboard because the owned mobility dump covers it, so no notification.
		expect(await ids({ filterOption: "none", hideOwned: "better", rulesEnabled: true })).toEqual([])
		// Filter By hides it too (the test master list has no item types).
		expect(await ids({ filterOption: "melee", hideOwned: "off", rulesEnabled: true })).toEqual([])
	})

	test("ignores offers from a shop whose rotation has already ended", async () => {
		const offers = [
			offer("old-perfect", [80, 80, 80, 80, 60]),
			offer("old-bought", [80, 80, 80, 80, 60], "completed"),
		]
		const result = await checkShops(
			fakeFetcher(offers, Date.now() - 60_000),
			[{ unowned: true }],
			emptyCollection(),
			new Set(),
		)
		expect(result.hits).toEqual([])
		// Purchases are still real, and a stale rotation end isn't used for scheduling.
		expect(result.purchases.map((p) => p.offerId)).toEqual(["old-bought"])
		expect(result.nextRotationEnd).toBeUndefined()
	})

	test("reports a curio that matches a plain curio rule, until enough are owned", async () => {
		const curio = {
			offerId: "curio",
			state: "active",
			description: {
				id: "content/items/gadgets/defensive_gadget_7",
				type: "gadget",
				overrides: {
					rarity: 5,
					traits: [
						{
							id: "content/items/traits/gadget_inate_trait/trait_inate_gadget_health",
							rarity: 4,
							value: 0.8,
						},
					],
					perks: [],
				},
			},
		}
		// The user's setup: a weapon-only notifying rule, and a curio rule without "not in collection".
		const userRules = [
			{ curioStat: "health" as const, minCurioStat: 21 },
			{ dumpStat: "any", unowned: true },
		]
		const view = { filterOption: "none" as const, hideOwned: "exact" as const, rulesEnabled: true }
		const check = (collection: ReturnType<typeof emptyCollection>) =>
			checkShops(fakeFetcher([curio]), userRules, collection, new Set(), view)
		expect((await check(emptyCollection())).hits.map((hit) => hit.offerId)).toEqual(["curio"])
		// Hidden on the dashboard once the character has the wanted three, so not reported either.
		let full = emptyCollection()
		for (const id of ["a", "b", "c"])
			full = addManual(full, "c1", { ...curio, offerId: id } as unknown as Personal)
		expect((await check(full)).hits).toEqual([])
	})

	test("the unlisted mode hides perfect weapons whose dump isn't ranked", async () => {
		const mobility = offer("mobility", [80, 80, 80, 80, 60])
		const finesse = offer("finesse", [80, 80, 60, 80, 80])
		const meh = offer("meh", [80, 80, 80, 70, 70])
		const view = {
			filterOption: "none" as const,
			hideOwned: "unlisted" as const,
			rulesEnabled: true,
		}
		const ids = async (collection: ReturnType<typeof emptyCollection>) =>
			(
				await checkShops(fakeFetcher([mobility, finesse, meh]), [{}], collection, new Set(), view)
			).hits.map((hit) => hit.offerId)
		// Finesse isn't ranked; imperfect items are never hidden by this setting.
		expect(await ids(emptyCollection())).toEqual(["mobility", "meh"])
		// Owned items are hidden too.
		expect(await ids(addManual(emptyCollection(), "c1", mobility as unknown as Personal))).toEqual([
			"meh",
		])
		// Once finesse is ranked it shows.
		expect(await ids(setDumpRanking(emptyCollection(), ["mobility", "finesse"]))).toEqual([
			"mobility",
			"finesse",
			"meh",
		])
	})

	test("the unlisted mode shows weapons with none of their stats ranked", async () => {
		const finesse = offer("finesse", [80, 80, 60, 80, 80])
		const view = {
			filterOption: "none" as const,
			hideOwned: "unlisted" as const,
			rulesEnabled: true,
		}
		// Only stats the knife doesn't have are ranked, so there's no better dump to prefer.
		const collection = setDumpRanking(emptyCollection(), ["stability", "quell-speed"])
		const result = await checkShops(fakeFetcher([finesse]), [{}], collection, new Set(), view)
		expect(result.hits.map((hit) => hit.offerId)).toEqual(["finesse"])
	})
})
