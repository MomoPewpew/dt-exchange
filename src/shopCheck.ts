import type { FilterRule, Items, MasterData, Store, StoreType, Summary } from "./types"
import { filterFunc } from "./filter"
import { getPerfectItem, type Collection, type PerfectItem } from "./collection"
import localisation from "./localisation"

export type Fetcher = <T>(path: string) => Promise<T>

export interface ShopHit {
	offerId: string
	characterName: string
	archetype: string
	storeType: StoreType
	itemName: string
	label: string
}

/** A perfect offer the player bought, to be added to their collection. */
export interface Purchase {
	offerId: string
	archetype: string
	item: PerfectItem
}

export interface ShopCheckResult {
	hits: ShopHit[]
	purchases: Purchase[]
	/** Earliest rotation end (ms since epoch) across the checked shops, if any reported one. */
	nextRotationEnd?: number
}

export const NOTIFY_STORE_TYPES: StoreType[] = ["credits", "marks"]

let cachedItems: { href: string; items: Items } | undefined

async function getItems(fetcher: Fetcher): Promise<Items> {
	const meta = await fetcher<MasterData>("/master-data/meta/items")
	if (cachedItems?.href !== meta.playerItems.href) {
		cachedItems = {
			href: meta.playerItems.href,
			items: await fetcher<Items>(meta.playerItems.href),
		}
	}
	return cachedItems.items
}

/** Rules that ask to be told about perfect items missing from the collection. */
export function notifyingRules(rules: FilterRule[]): FilterRule[] {
	return rules.filter((rule) => rule.unowned)
}

/**
 * Check every character's shops for active offers that match a notifying rule. Offers in
 * `alreadyNotified` are skipped so each one is only reported once.
 */
export async function checkShops(
	fetcher: Fetcher,
	rules: FilterRule[],
	collection: Collection,
	alreadyNotified: ReadonlySet<string>,
	storeTypes: StoreType[] = NOTIFY_STORE_TYPES,
): Promise<ShopCheckResult> {
	const targets = notifyingRules(rules)
	const summary = await fetcher<Summary>("/web/:sub/summary")
	const items = await getItems(fetcher)
	const hits: ShopHit[] = []
	const purchases: Purchase[] = []
	let nextRotationEnd: number | undefined

	for (const character of summary.characters) {
		for (const storeType of storeTypes) {
			let store: Store
			try {
				store = await fetcher<Store>(
					`/store/storefront/${storeType}_store_${character.archetype}?accountId=:sub&personal=true&characterId=${character.id}`,
				)
			} catch {
				continue // e.g. a class without this shop; don't fail the whole check
			}
			const end = parseInt(store.currentRotationEnd, 10)
			if (end && (!nextRotationEnd || end < nextRotationEnd)) nextRotationEnd = end
			for (const offer of store.personal) {
				if (offer.state === "completed") {
					const item = getPerfectItem(offer, (name) => localisation[name].display_name)
					if (item) purchases.push({ offerId: offer.offerId, archetype: character.archetype, item })
					continue
				}
				if (!targets.length || alreadyNotified.has(offer.offerId)) continue
				filterFunc(character, storeType, offer, targets, items, collection)
				if ((offer.description.overrides.filter_match ?? -1) < 0) continue
				const perfect = getPerfectItem(offer, (name) => localisation[name].display_name)
				hits.push({
					offerId: offer.offerId,
					characterName: character.name,
					archetype: character.archetype,
					storeType,
					itemName: localisation[offer.description.id].display_name,
					label: perfect?.label ?? "Matches your rules",
				})
			}
		}
	}

	return nextRotationEnd ? { hits, purchases, nextRotationEnd } : { hits, purchases }
}
