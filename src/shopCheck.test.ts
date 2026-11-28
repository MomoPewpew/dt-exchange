import { describe, expect, test } from "vitest"
import { checkShops, type Fetcher } from "./shopCheck"
import { addOwned, emptyCollection, getPerfectItem } from "./collection"
import localisation from "./localisation"
import type { Personal } from "./types"
import { newerUser } from "./extensionStorage"
import type { User } from "./types"

const KNIFE = "content/items/weapons/player/melee/combatknife_p1_m1"
const statNames = ["penetration", "first_target", "finesse", "damage", "mobility"]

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

function fakeFetcher(offers: unknown[]): Fetcher {
	return (async (path: string) => {
		if (path.startsWith("/web/")) {
			return { characters: [{ id: "c1", name: "Kasr", archetype: "zealot", level: 30 }] }
		}
		if (path === "/master-data/meta/items") return { playerItems: { href: "items-v1" } }
		if (path === "items-v1") return {}
		if (path.includes("credits_store")) {
			return { personal: offers, currentRotationEnd: String(Date.now() + 3_600_000) }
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
		expect(result.purchases.map((p) => [p.offerId, p.archetype])).toEqual([["bought", "zealot"]])
		expect(result.nextRotationEnd).toBeGreaterThan(Date.now())

		const again = await checkShops(
			fakeFetcher(offers),
			rules,
			emptyCollection(),
			new Set(["perfect"]),
		)
		expect(again.hits).toEqual([])
	})

	test("skips items already in the collection and rules without the unowned option", async () => {
		const offers = [offer("perfect", [80, 80, 80, 80, 60])]
		const perfect = getPerfectItem(
			offers[0] as unknown as Personal,
			(name) => localisation[name].display_name,
		)!
		const owned = addOwned(emptyCollection(), "zealot", perfect)
		expect((await checkShops(fakeFetcher(offers), rules, owned, new Set())).hits).toEqual([])
		expect(addOwned(emptyCollection(), "psyker", perfect).weapons["zealot"]).toBeUndefined()
		expect(
			(await checkShops(fakeFetcher(offers), [{}], emptyCollection(), new Set())).hits,
		).toEqual([])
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
})
