import type { Character, FilterRule, Items, Personal, StoreType } from "./types"
import localisation from "./localisation"
import { getBlessingDescription, getPerkDescription } from "./components/Item/utils"
import {
	calculateMaxBaseStats,
	findDumpStat,
	findStatsMaxingAt60,
	matchesDumpStatName,
} from "./components/Item/baseStats"
import { calculateItemPower } from "./components/Item/powerLevel"
import { getWeaponBlessing, getWeaponFamily, matchesWeaponFamilyStats } from "./weaponCatalog"
import { matchesCurioStat } from "./curioStats"
import { getPerfectItem, isOwned, type Collection } from "./collection"

/**
 * Find the first rule the offer matches and store its index in `filter_match` (-1 for none).
 * Pure apart from that mutation, so the background worker can use it without React.
 */
export function filterFunc(
	char: Character | undefined,
	storeType: StoreType,
	offer: Personal,
	targets: FilterRule[],
	items: Items,
	collection?: Collection,
) {
	if (!char) {
		return
	}

	let arr: string[]

	var found = targets.findIndex(function (target) {
		if (target.rarities?.length && !target.rarities.includes(offer.description.overrides.rarity)) {
			return false
		}

		if (target.unowned) {
			const perfect = getPerfectItem(offer)
			if (!perfect || (collection && isOwned(collection, char.id, perfect))) return false
		}
		const needsMaxStats = target.dumpStat || target.stat60 || target.stats || target.weaponStats
		const maxStats = needsMaxStats
			? calculateMaxBaseStats(
					offer.description.overrides.base_stats ?? [],
					offer.description.overrides.expertise_stat_increases,
				)
			: undefined

		arr = typeof target.character === "string" ? [target.character] : target.character
		if (target.character && !arr.includes(char.archetype)) {
			return false
		}

		if (target.store && !target.store.includes(storeType)) {
			return false
		}

		if (target.item) {
			arr = typeof target.item === "string" ? [target.item] : target.item
			if (
				!arr.find((element) =>
					localisation[offer.description.id].display_name.match(new RegExp(element, "i")),
				)
			) {
				return false
			}
		}

		if (target.weaponFamily) {
			const weaponFamily = getWeaponFamily(target.weaponFamily)
			if (!weaponFamily?.itemIds.includes(offer.description.id)) {
				return false
			}

			if (
				target.weaponStats?.length &&
				!matchesWeaponFamilyStats(
					weaponFamily,
					maxStats ?? [],
					target.weaponStats,
					(statId) => localisation[statId].display_name,
				)
			) {
				return false
			}
		} else if (target.weaponStats?.length) {
			return false
		}

		if (
			target.curioStat &&
			!matchesCurioStat(offer.description.overrides.traits, target.curioStat, target.minCurioStat)
		) {
			return false
		}
		if (!target.curioStat && target.minCurioStat) {
			return false
		}

		if (target.type) {
			arr = typeof target.type === "string" ? [target.type] : target.type
			if (
				!arr.find(function (element) {
					switch (items[offer.description.id]?.item_type) {
						case "WEAPON_RANGED":
							return target.type.toLowerCase() == "ranged" ? true : false
						case "WEAPON_MELEE":
							return target.type.toLowerCase() == "melee" ? true : false
						case "GADGET":
							return target.type.toLowerCase() == "curio" ? true : false
						default:
							return false
					}
				})
			) {
				return false
			}
		}

		if (target.minStats && target.minStats > offer.description.overrides.baseItemLevel) {
			return false
		}

		if (target.minRating && target.minRating > calculateItemPower(offer.description)) {
			return false
		}

		if (target.blessing) {
			arr = typeof target.blessing === "string" ? [target.blessing] : target.blessing
			if (
				!offer.description.overrides.traits.find(function (blessing) {
					if (
						!arr.find((element) => {
							const nameMatch = (
								getWeaponBlessing(offer.description.id, blessing.id)?.name ??
								localisation[blessing.id]?.display_name ??
								""
							)
								.toLowerCase()
								.includes(element.toLowerCase())
							const descMatch = getBlessingDescription(blessing, offer, items)
								.toLowerCase()
								.includes(element.toLowerCase())
							return nameMatch || descMatch
						})
					) {
						return false
					}
					return true
				})
			) {
				return false
			}
		}

		if (target.minBlessingRarity) {
			if (
				!offer.description.overrides.traits.find(function (blessing) {
					if (blessing.rarity >= target.minBlessingRarity) {
						return true
					}
					return false
				})
			) {
				return false
			}
		}

		if (target.perk) {
			arr = typeof target.perk === "string" ? [target.perk] : target.perk
			if (
				!offer.description.overrides.perks.find(function (perk) {
					if (
						!arr.find((element) =>
							getPerkDescription(perk, items).toLowerCase().includes(element.toLowerCase()),
						)
					) {
						return false
					}
					return true
				})
			) {
				return false
			}
		}

		if (target.minPerkRarity) {
			if (
				!offer.description.overrides.perks.find(function (perk) {
					if (perk.rarity >= target.minPerkRarity) {
						return true
					}
					return false
				})
			) {
				return false
			}
		}

		if (target.dumpStat) {
			arr = typeof target.dumpStat === "string" ? [target.dumpStat] : target.dumpStat
			const dumpStat = findDumpStat(maxStats ?? [])
			const dumpStatName = dumpStat && localisation[dumpStat.name].display_name
			const dumpStatPass = dumpStatName && matchesDumpStatName(dumpStatName, arr)

			if (!dumpStatPass) return false
		}

		if (target.stat60) {
			arr = typeof target.stat60 === "string" ? [target.stat60] : target.stat60
			const stat60Pass = findStatsMaxingAt60(maxStats ?? []).some((stat) =>
				matchesDumpStatName(localisation[stat.name].display_name, arr),
			)

			if (!stat60Pass) return false
		}

		if (target.stats) {
			const statsPass: boolean = target.stats.every((statRule) => {
				const offerStatFound = maxStats?.find(
					(baseStat) =>
						localisation[baseStat.name].display_name.toLowerCase() ===
							statRule.name.toLowerCase() && baseStat.value * 100 >= statRule.min,
				)
				return !!offerStatFound
			})
			if (!statsPass) return false
		}

		return true
	})

	offer.description.overrides.filter_match = found
}
