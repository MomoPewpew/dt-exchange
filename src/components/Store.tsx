import { Loading } from "./Loading"
import { Text } from "./Text"
import type { Items, Personal, StoreType, FilterRule, Character } from "../types"
import { useMasterList } from "../hooks/useMasterList"
import { useStore } from "../hooks/useStore"
import localisation from "../localisation"
import "./Store.css"
import { Countdown } from "./Countdown"
import { Item } from "./Item/Item"
import type { DeemphasizeOption } from "./Item/Item"
import { calculateUnroundedItemPower } from "./Item/powerLevel"
import { useEffect } from "react"
import { filterFunc } from "../filter"
import {
	getPerfectItem,
	isCoveredByBetter,
	isOwned,
	offerToGear,
	recordPurchase,
	type Collection,
} from "../collection"
import { useCollection } from "../hooks/useCollection"

const sortOptions = {
	modifiersRating: (a: Personal, b: Personal) => {
		let aRating =
			a.description.overrides.base_stats?.reduce((sum, stat) => {
				return Math.round(sum + stat.value * 100)
			}, 0) || a.description.overrides.itemLevel
		let bRating =
			b.description.overrides.base_stats?.reduce((sum, stat) => {
				return Math.round(sum + stat.value * 100)
			}, 0) || b.description.overrides.itemLevel
		return bRating - aRating
	},

	itemRating: (a: Personal, b: Personal) => {
		return calculateUnroundedItemPower(b.description) - calculateUnroundedItemPower(a.description)
	},

	rarity: (a: Personal, b: Personal) => {
		if (b.description.overrides.rarity === a.description.overrides.rarity) {
			return calculateUnroundedItemPower(b.description) - calculateUnroundedItemPower(a.description)
		}
		return b.description.overrides.rarity - a.description.overrides.rarity
	},

	alphabetical: (a: Personal, b: Personal) => {
		let aName = localisation[a.description.id].display_name
		let bName = localisation[b.description.id].display_name
		return aName.localeCompare(bName)
	},

	credits: (a: Personal, b: Personal) => {
		return b.price.amount.amount - a.price.amount.amount
	},
} as const

export type SortOption = keyof typeof sortOptions
export const SORT_OPTIONS = Object.keys(sortOptions) as SortOption[]
export const SORT_LABELS: Record<SortOption, string> = {
	modifiersRating: "Modifier Rating",
	itemRating: "Item Power",
	rarity: "Rarity",
	alphabetical: "Alphabetical",
	credits: "Credits",
}

export function compareStoreOffers(
	a: Personal,
	b: Personal,
	sortOption: SortOption,
	matchesFirst: boolean,
) {
	if (matchesFirst) {
		const aMatch = a.description.overrides.filter_match ?? -1
		const bMatch = b.description.overrides.filter_match ?? -1
		const priority = (aMatch >= 0 ? aMatch : Infinity) - (bMatch >= 0 ? bMatch : Infinity)
		if (priority) return priority
	}

	return (
		sortOptions[sortOption](a, b) ||
		calculateUnroundedItemPower(b.description) - calculateUnroundedItemPower(a.description) ||
		a.offerId.localeCompare(b.offerId)
	)
}

let filterOptions = {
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
export { filterFunc }
export const FILTER_OPTIONS = Object.keys(filterOptions) as FilterOption[]

export function Store({
	character,
	storeType,
	sortOption,
	filterOption,
	enableRuleBasedFilterOption,
	filterRules,
	deemphasizeOption,
	hideOwned = "off",
}: {
	character: Character
	storeType: StoreType
	sortOption: SortOption
	filterOption: FilterOption
	enableRuleBasedFilterOption: boolean
	filterRules: FilterRule[]
	deemphasizeOption: DeemphasizeOption
	hideOwned?: HideOwnedMode
}) {
	let store = useStore(character, storeType)
	let items = useMasterList()
	let [collection, updateCollection] = useCollection()
	var targets: FilterRule[]

	// Offers you bought show up as "completed"; count perfect ones towards your collection once.
	useEffect(() => {
		const completed = store?.personal.filter((offer) => offer.state === "completed") ?? []
		if (!completed.length) return
		updateCollection((current) =>
			completed.reduce(
				(collection, offer) =>
					getPerfectItem(offer)
						? recordPurchase(collection, offerToGear(offer, character.id))
						: collection,
				current,
			),
		)
	}, [store, character.id, updateCollection])

	if (!store) {
		return <Loading />
	}

	if (!items) {
		return <Loading />
	}

	let matchesFirst = false
	if (enableRuleBasedFilterOption) {
		try {
			targets = filterRules
			if (targets.length > 0) {
				store.personal.map(function (offer) {
					filterFunc(character, storeType, offer, targets, items!, collection)
				})
				matchesFirst = true
			}
		} catch (e) {
			console.log("Failed to parse filter rules", e)
		}
	} else {
		deemphasizeOption = "none"
	}

	return (
		<>
			<Text>
				Refresh in{" "}
				<Countdown key={store.currentRotationEnd} until={parseInt(store.currentRotationEnd, 10)} />
			</Text>
			{store.personal
				.filter(filterOptions[filterOption](items))
				.filter(
					(offer) =>
						hideOwned === "off" ||
						!isOfferOwned(offer, character.id, collection, hideOwned === "better"),
				)
				.sort((a, b) => compareStoreOffers(a, b, sortOption, matchesFirst))
				.map((offer) => {
					return (
						<Item
							key={offer.offerId}
							offer={offer}
							character={character}
							rbfEnabled={enableRuleBasedFilterOption}
							deemphasizeOption={deemphasizeOption}
							items={items!}
							targets={targets}
						/>
					)
				})}
		</>
	)
}

/** "exact": hide items you have enough of. "better": also count better-dump copies of the family. */
export type HideOwnedMode = "off" | "exact" | "better"
export const HIDE_OWNED_MODES: HideOwnedMode[] = ["off", "exact", "better"]
export const HIDE_OWNED_LABELS: Record<HideOwnedMode, string> = {
	off: "Show everything",
	exact: "Hide owned",
	better: "Hide owned or covered by a better dump",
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
