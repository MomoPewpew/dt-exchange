import type { ClassType, FilterRule, FormFilterRule, ItemCategory, StoreType } from "../../types"
import {
	CLASS_TYPES,
	classIdsToNames,
	classNamesToIds,
	defaultEmphasisColor,
	ITEM_CATEGORIES,
	STORE_TYPES,
} from "../../types"
import { getWeaponFamily } from "../../weaponCatalog"
import { CURIO_STAT_LIMITS, CURIO_STATS, type CurioStat } from "../../curioStats"

export function formDataToRules(rulesFormData: FormFilterRule[]): FilterRule[] {
	return rulesFormData.map(function (formRule: FormFilterRule): FilterRule {
		const statRules = formRule.stats?.filter((statRule) => !!statRule.name && statRule.min > 0)
		const weaponFamily = getWeaponFamily(formRule.weaponFamily)
		const weaponStats = formRule.weaponStats
			.filter(
				(statRule) =>
					!!weaponFamily?.stats.some(({ id }) => id === statRule.id) &&
					(parseFloat(statRule.min) || 0) > 0,
			)
			.map((statRule) => ({ id: statRule.id, min: parseFloat(statRule.min) }))
		const curioStat = ruleStringToStringValue(formRule.curioStat, CURIO_STATS) as CurioStat
		const parsedCurioMinimum = parseFloat(formRule.minCurioStat)
		const curioLimits = curioStat ? CURIO_STAT_LIMITS[curioStat] : undefined
		const minCurioStat =
			curioStat && curioStat !== "wound" && curioLimits && parsedCurioMinimum
				? Math.min(Math.max(parsedCurioMinimum, curioLimits.min), curioLimits.max)
				: undefined
		return {
			minStats: parseFloat(formRule.minStats) || undefined,
			rarities:
				formRule.type !== "curio" && formRule.rarities?.length ? [...formRule.rarities] : undefined,
			minRating: parseFloat(formRule.minRating) || undefined,
			minBlessingRarity: parseFloat(formRule.minBlessingRarity) || undefined,
			minPerkRarity: parseFloat(formRule.minPerkRarity) || undefined,
			character: ruleStringToArrayValue(
				classNamesToIds(formRule.character),
				CLASS_TYPES,
			) as ClassType[],
			item: ruleStringToArrayValue(formRule.item),
			weaponFamily: weaponFamily?.id,
			weaponStats: weaponStats.length ? weaponStats : undefined,
			curioStat,
			minCurioStat,
			type: ruleStringToStringValue(formRule.type, ITEM_CATEGORIES) as ItemCategory,
			blessing: ruleStringToArrayValue(formRule.blessing),
			perk: ruleStringToArrayValue(formRule.perk),
			dumpStat: ruleStringToArrayValue(formRule.dumpStat),
			stat60: ruleStringToArrayValue(formRule.stat60 ?? ""),
			unowned: formRule.unowned === "unowned" || undefined,
			store: ruleStringToArrayValue(formRule.store, STORE_TYPES) as StoreType[],
			color:
				formRule.color && formRule.color !== defaultEmphasisColor.toLowerCase()
					? formRule.color
					: undefined,
			stats: statRules?.length ? statRules : undefined,
		}
	})
}

export function rulesToFormData(rulesData: FilterRule[]): FormFilterRule[] {
	return rulesData.map(function (rule: FilterRule): FormFilterRule {
		const weaponFamily = getWeaponFamily(rule.weaponFamily)
		return {
			isOpen: false,
			rarities: rule.type === "curio" ? [] : [...(rule.rarities ?? [])],
			minStats: rule.minStats?.toString() || "0",
			minRating: rule.minRating?.toString() || "0",
			minBlessingRarity: rule.minBlessingRarity?.toString() || "0",
			minPerkRarity: rule.minPerkRarity?.toString() || "0",
			character: classIdsToNames(ruleValueToString(rule.character, CLASS_TYPES, true)),
			item: ruleValueToString(rule.item),
			weaponFamily: weaponFamily?.id ?? "",
			weaponStats:
				weaponFamily?.stats.map(({ id }) => ({
					id,
					min: rule.weaponStats?.find((statRule) => statRule.id === id)?.min.toString() ?? "",
				})) ?? [],
			curioStat: ruleValueToString(rule.curioStat, CURIO_STATS),
			minCurioStat: rule.minCurioStat?.toString() ?? "",
			type: ruleValueToString(rule.type, ITEM_CATEGORIES),
			blessing: ruleValueToString(rule.blessing),
			perk: ruleValueToString(rule.perk),
			dumpStat: ruleValueToString(rule.dumpStat),
			stat60: ruleValueToString(rule.stat60),
			unowned: rule.unowned ? "unowned" : "",
			store: ruleValueToString(rule.store, STORE_TYPES, true),
			color: rule.color || "",
			stats: rule.stats ? [...rule.stats] : [],
		}
	})
}

export function rulesToJson(rulesData: FilterRule[]): string {
	return JSON.stringify(rulesData, null, 4)
}

function ruleStringToStringValue(ruleString: string, options?: any): string | undefined {
	const trimmedRule = ruleString.trim()
	if (!trimmedRule.length || (options?.length && options.indexOf(trimmedRule) === -1)) {
		return
	}
	return trimmedRule
}

function ruleStringToArrayValue(ruleString: string, options?: any): string[] | undefined {
	if (!ruleString.length) return
	const splitAtCommas: string[] = ruleString.split(",")
	return splitAtCommas.flatMap(function (item: string) {
		const trimmedItem: string = item.trim()
		if (options?.length && options.indexOf(trimmedItem) === -1) {
			return []
		}
		return trimmedItem
	})
}

function ruleValueToString(value: any, options?: any, mapAllToEmpty?: boolean): string {
	if (typeof value === "string") {
		if (options?.length && options.indexOf(value) === -1) return ""
		return value
	}
	if (Array.isArray(value) && value.length) {
		if (options?.length) {
			value = value.filter((item: string) => options.indexOf(item) !== -1)
			if (mapAllToEmpty && value.length === options.length) return ""
		}
		return value.join(", ")
	}
	return ""
}
