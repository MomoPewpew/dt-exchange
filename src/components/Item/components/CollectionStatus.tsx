import localisation from "../../../localisation"
import type { Personal } from "../../../types"
import { useCollection } from "../../../hooks/useCollection"
import {
	addOwned,
	getPerfectItem,
	isOwned,
	relicCount,
	removeOwned,
	RELIC_TARGET,
} from "../../../collection"
import { getWeaponFamily } from "../../../weaponCatalog"
import "./CollectionStatus.css"

type Props = {
	offer: Personal
	archetype: string
}

const statName = (name: string) => localisation[name].display_name

/** Collection badge and one-click "I own this" control, shown only on perfect items. */
export function CollectionStatus({ offer, archetype }: Props) {
	const [collection, update] = useCollection()
	const item = getPerfectItem(offer, statName)
	if (!item) return null

	const owned = isOwned(collection, archetype, item)
	const familyStatIds =
		item.kind === "weapon" ? (getWeaponFamily(item.familyId)?.stats.map(({ id }) => id) ?? []) : []
	const count = item.kind === "relic" ? relicCount(collection, archetype, item.stat) : 0
	const progress =
		item.kind === "relic" ? ` · ${Math.min(count, RELIC_TARGET)}/${RELIC_TARGET} owned` : ""

	return (
		<div className={`row collection-status ${owned ? "collection-owned" : "collection-new"}`}>
			<span>
				{owned ? "✓ In collection" : "★ New perfect"} · {item.label}
				{progress}
			</span>
			<span className="collection-actions">
				{item.kind === "relic" && count > 0 ? (
					<button
						type="button"
						className="collection-button"
						title="Remove one from your collection"
						onClick={() => update((current) => removeOwned(current, archetype, item))}
					>
						−1
					</button>
				) : null}
				{item.kind === "weapon" && owned ? (
					<button
						type="button"
						className="collection-button"
						onClick={() =>
							update((current) => removeOwned(current, archetype, item, familyStatIds))
						}
					>
						I don't own this
					</button>
				) : (
					<button
						type="button"
						className="collection-button"
						onClick={() => update((current) => addOwned(current, archetype, item))}
					>
						{item.kind === "relic" ? "I own one more" : "I own this"}
					</button>
				)}
			</span>
		</div>
	)
}
