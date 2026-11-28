import type { FormFilterRule } from "../../../types"
import { ScrollingRuleText } from "./ScrollingRuleText"
import "./ToolbarHeader.css"
import {
	classIdsToNames,
	classNamesToIds,
	defaultEmphasisColor,
	STORE_LABELS,
} from "../../../types"
import { capitalize } from "../../../utils"
import { getWeaponFamily, getWeaponStatLabel } from "../../../weaponCatalog"
import { CURIO_STAT_LABELS, CURIO_STATS, type CurioStat } from "../../../curioStats"

type ToolbarHeaderProps = {
	input: FormFilterRule
}
export function ToolbarHeader(props: ToolbarHeaderProps) {
	function buildHeader(input: FormFilterRule): string {
		let newHeaderAr: string[] = []
		if (input.store) newHeaderAr.push(STORE_LABELS[input.store] || input.store)
		if (input.character) newHeaderAr.push(classIdsToNames(classNamesToIds(input.character)))
		if (input.type) newHeaderAr.push(capitalize(input.type))
		if (input.rarities?.length) {
			const names = ["Gray", "Green", "Blue", "Purple", "Gold"]
			newHeaderAr.push(
				`Rarity: ${input.rarities.map((value) => names[value - 1] ?? value).join(" / ")}`,
			)
		}
		const weaponFamily = getWeaponFamily(input.weaponFamily)
		if (weaponFamily) newHeaderAr.push(weaponFamily.name)
		if (CURIO_STATS.includes(input.curioStat as CurioStat)) {
			const curioStat = input.curioStat as CurioStat
			const minimum = parseFloat(input.minCurioStat)
			newHeaderAr.push(
				minimum > 0 ? `${CURIO_STAT_LABELS[curioStat]}: ${minimum}` : CURIO_STAT_LABELS[curioStat],
			)
		}
		if (input.item) newHeaderAr.push(capitalize(input.item))
		// Blessings
		if (input.blessing) {
			const blessing = capitalize(input.blessing)
			if (parseFloat(input.minBlessingRarity)) {
				newHeaderAr.push(`${blessing} (Min Rarity: ${input.minBlessingRarity})`)
			} else {
				newHeaderAr.push(blessing)
			}
		} else if (parseFloat(input.minBlessingRarity)) {
			newHeaderAr.push(`Min Blessing Rarity: ${input.minBlessingRarity}`)
		}
		// Perks
		if (input.perk) {
			const perk = capitalize(input.perk)
			if (parseFloat(input.minPerkRarity)) {
				newHeaderAr.push(`${perk} (Min Rarity: ${input.minPerkRarity})`)
			} else {
				newHeaderAr.push(perk)
			}
		} else if (parseFloat(input.minPerkRarity)) {
			newHeaderAr.push(`Min Perk Rarity: ${input.minPerkRarity}`)
		}
		if (input.dumpStat) newHeaderAr.push(`Perfect Dump: ${capitalize(input.dumpStat)}`)
		if (input.stat60) newHeaderAr.push(`Max 60: ${capitalize(input.stat60)}`)
		if (input.unowned) newHeaderAr.push("Not In Collection")
		// Statistics
		if (input.stats?.length) {
			const statRules: string[] = []
			input.stats.forEach((statRule) => {
				if (statRule.name !== "" && statRule.min > 0) {
					statRules.push(`${capitalize(statRule.name)}: ${statRule.min}`)
				}
			})
			if (statRules.length) {
				newHeaderAr.push(statRules.join(", "))
			}
		}
		if (weaponFamily && input.weaponStats.length) {
			const weaponStatRules = input.weaponStats.flatMap((statRule) => {
				const min = parseFloat(statRule.min)
				const label = getWeaponStatLabel(weaponFamily.id, statRule.id)
				return min > 0 && label ? [`${label}: ${min}`] : []
			})
			if (weaponStatRules.length) newHeaderAr.push(weaponStatRules.join(", "))
		}
		// Minimums
		if (parseFloat(input.minStats)) newHeaderAr.push(`Min Stats: ${input.minStats}`)
		if (parseFloat(input.minRating)) newHeaderAr.push(`Min Power: ${input.minRating}`)
		return newHeaderAr.length ? newHeaderAr.join(" - ") : ""
	}

	const header: string = buildHeader(props.input)

	return (
		<>
			<div
				className={"filter-rules-toolbar-header"}
				title={header}
				onDragStart={(e) => {
					e.preventDefault()
					e.stopPropagation()
				}}
				onMouseDown={(e) => {
					e.stopPropagation()
				}}
			>
				<div
					className={"filter-rules-toolbar-header-color"}
					style={{ background: props.input.color || defaultEmphasisColor }}
				/>
				<ScrollingRuleText text={header} />
			</div>
		</>
	)
}
