import type { FilterRule, Items, MasterData, Store, StoreType, Summary } from "./types"
import { filterFunc } from "./filter"
import { getPerfectItem, offerToGear, type Collection, type GameGear } from "./collection"
import localisation from "./localisation"
import { DEFAULT_VIEW_SETTINGS, isOfferVisible, type ViewSettings } from "./offerVisibility"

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
	/** The bought item in the export's gear shape, owned by the buying character. */
	gear: GameGear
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

/**
 * Check every character's shops for active offers that the dashboard would show with the given
 * view settings and that match any of the rules (as highlighted there). Offers in `alreadyNotified` are skipped so
 * each one is only reported once.
 */
export async function checkShops(
	fetcher: Fetcher,
	rules: FilterRule[],
	collection: Collection,
	alreadyNotified: ReadonlySet<string>,
	view: ViewSettings = DEFAULT_VIEW_SETTINGS,
	storeTypes: StoreType[] = NOTIFY_STORE_TYPES,
): Promise<ShopCheckResult> {
	// The dashboard only applies rules while rule-based filtering is on.
	const targets = view.rulesEnabled === false ? [] : rules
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
			// A shop whose rotation has already ended is old data; its offers are gone.
			const stale = !!end && end <= Date.now()
			if (end && !stale && (!nextRotationEnd || end < nextRotationEnd)) nextRotationEnd = end
			for (const offer of store.personal) {
				if (offer.state === "completed") {
					if (getPerfectItem(offer))
						purchases.push({ offerId: offer.offerId, gear: offerToGear(offer, character.id) })
					continue
				}
				if (stale || !targets.length || alreadyNotified.has(offer.offerId)) continue
				if (!isOfferVisible(offer, character.id, items, collection, view)) continue
				filterFunc(character, storeType, offer, targets, items, collection)
				if ((offer.description.overrides.filter_match ?? -1) < 0) continue
				const perfect = getPerfectItem(offer)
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
