import type { Items, Personal } from "./types"
import { getPerfectItem, isCoveredByBetter, isOwned, type Collection } from "./collection"

/** The dashboard's "Filter By" choices. */
export const filterOptions = {
	none: () => () => true,

	ranged: (items: Items) => (item: Personal) => {
		return items[item.description.id]?.item_type === "WEAPON_RANGED"
	},

	melee: (items: Items) => (item: Personal) => {
		return items[item.description.id]?.item_type === "WEAPON_MELEE"
	},

	curio: (items: Items) => (item: Personal) => {
		return items[item.description.id]?.item_type === "GADGET"
	},
}

export type FilterOption = keyof typeof filterOptions
export const FILTER_OPTIONS = Object.keys(filterOptions) as FilterOption[]

/** "exact": hide items you have enough of. "better": also count better-dump copies of the family. */
export type HideOwnedMode = "off" | "exact" | "better"
export const HIDE_OWNED_MODES: HideOwnedMode[] = ["off", "exact", "better"]
export const HIDE_OWNED_LABELS: Record<HideOwnedMode, string> = {
	off: "Show everything",
	exact: "Hide owned",
	better: "Hide owned or covered by a better dump",
}

/** The dashboard settings that decide which offers are shown. */
export interface ViewSettings {
	filterOption: FilterOption
	hideOwned: HideOwnedMode
	/** "Enable rule based filtering": without it no offer matches a rule. */
	rulesEnabled: boolean
}

export const DEFAULT_VIEW_SETTINGS: ViewSettings = {
	filterOption: "none",
	hideOwned: "off",
	rulesEnabled: true,
}

/**
 * Bought this rotation, or a perfect item that's already in the player's collection. With
 * `countBetter`, better-dump copies of the same weapon family count too.
 */
export function isOfferOwned(
	offer: Personal,
	characterId: string,
	collection: Collection,
	countBetter = false,
): boolean {
	if (offer.state === "completed") return true
	const perfect = getPerfectItem(offer)
	if (!perfect) return false
	return countBetter
		? isCoveredByBetter(collection, characterId, perfect)
		: isOwned(collection, characterId, perfect)
}

/** Whether the dashboard would list this offer with these settings. */
export function isOfferVisible(
	offer: Personal,
	characterId: string,
	items: Items,
	collection: Collection,
	view: ViewSettings,
): boolean {
	const filter = filterOptions[view.filterOption] ?? filterOptions.none
	if (!filter(items)(offer)) return false
	return (
		view.hideOwned === "off" ||
		!isOfferOwned(offer, characterId, collection, view.hideOwned === "better")
	)
}
