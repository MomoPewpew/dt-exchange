import { type Collection, type GameGear, favoriteMismatches, gearToOffer } from "../collection"
import { CURIO_STAT_LABELS, findCurioMainStat } from "../curioStats"
import { useAccount } from "../hooks/useAccount"
import localisation from "../localisation"
import { calculateMaxBaseStats } from "./Item/baseStats"
import { Text } from "./Text"

function itemName(gear: GameGear) {
	const id = gear.masterDataInstance?.id ?? ""
	return localisation[id]?.display_name ?? id.split("/").at(-1) ?? gear.uuid
}

/** Why an item isn't perfect: its max-potential spread, or its relic main stat. */
function imperfection(gear: GameGear) {
	const offer = gearToOffer(gear)
	if (!offer) return ""
	const { overrides } = offer.description
	if (offer.description.type === "gadget") {
		const main = findCurioMainStat(overrides.traits)
		if (!main) return "no main stat"
		return `${main.value}${main.stat === "stamina" ? "" : "%"} ${CURIO_STAT_LABELS[main.stat]}`
	}
	const max = calculateMaxBaseStats(overrides.base_stats ?? [], overrides.expertise_stat_increases)
	if (!max.length) return "no stats"
	return `max ${max.map(({ value }) => Math.round(value * 100)).join("/")}`
}

type Row = { gear: GameGear; detail: string }

function Group({ title, rows, names }: { title: string; rows: Row[]; names: Map<string, string> }) {
	const byCharacter = new Map<string, Row[]>()
	for (const row of rows) {
		const name = names.get(row.gear.characterId ?? "") ?? "Unknown character"
		byCharacter.set(name, [...(byCharacter.get(name) ?? []), row])
	}
	return (
		<details>
			<summary>
				<Text>
					{title} ({rows.length})
				</Text>
			</summary>
			{rows.length ? (
				<table className="collection-table">
					<tbody>
						{[...byCharacter].flatMap(([character, characterRows]) =>
							characterRows
								.sort((a, b) => itemName(a.gear).localeCompare(itemName(b.gear)))
								.map((row, i) => (
									<tr key={row.gear.uuid}>
										<td>{i === 0 ? character : ""}</td>
										<td>{itemName(row.gear)}</td>
										<td>{row.detail}</td>
									</tr>
								)),
						)}
					</tbody>
				</table>
			) : (
				<Text>None.</Text>
			)}
		</details>
	)
}

/** Perfect items you haven't favourited, and favourited items that aren't perfect. */
export function FavoriteReport({ collection }: { collection: Collection }) {
	const account = useAccount()
	const mismatches = favoriteMismatches(collection)
	if (!collection.export) return null
	if (!mismatches) {
		return (
			<section>
				<Text>
					Favourites: this export was made with an older version of the mod. Run /dtx_export again
					to compare favourites.
				</Text>
			</section>
		)
	}
	const names = new Map((account?.characters ?? []).map(({ id, name }) => [id, name]))
	return (
		<section>
			<Group
				title="Perfect but not favourited"
				names={names}
				rows={mismatches.unfavoritedPerfect.map(({ gear, item }) => ({ gear, detail: item.label }))}
			/>
			<Group
				title="Favourited but not perfect"
				names={names}
				rows={mismatches.favoritedImperfect.map((gear) => ({ gear, detail: imperfection(gear) }))}
			/>
			{mismatches.skippedWound ? (
				<Text>
					{mismatches.skippedWound} favourited wound curio(s) aren't listed, since wound isn't
					tracked.
				</Text>
			) : null}
		</section>
	)
}
