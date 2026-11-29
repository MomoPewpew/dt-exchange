import type { Personal } from "../../../types"
import { useCollection } from "../../../hooks/useCollection"
import {
	addManual,
	betterOwnedCount,
	getPerfectItem,
	ownedCount,
	removeAddition,
	setTarget,
	targetFor,
} from "../../../collection"
import "./CollectionStatus.css"

type Props = {
	offer: Personal
	characterId: string
}

/** Owned/wanted count for perfect items, with "I own this" and a per-item "want" setting. */
export function CollectionStatus({ offer, characterId }: Props) {
	const [collection, update] = useCollection()
	const item = getPerfectItem(offer)
	if (!item) return null

	const owned = ownedCount(collection, characterId, item)
	const wanted = targetFor(collection, item)
	const enough = owned >= wanted
	const better = betterOwnedCount(collection, characterId, item)
	const covered = !enough && owned + better >= wanted
	const markedByHand = collection.additions.some(
		({ item: gear, source }) => source === "manual" && gear.uuid === offer.offerId,
	)
	const wantTitle =
		item.kind === "relic"
			? `Max-roll ${item.label} relics wanted per character`
			: `Copies of this weapon with this dump stat wanted per character`

	return (
		<div
			className={`row collection-status ${enough || covered ? "collection-owned" : "collection-new"}`}
		>
			<span>
				{enough ? "✓ Have enough" : covered ? "✓ Covered by a better dump" : "★ Wanted"} ·{" "}
				{item.label} · {owned}/{wanted} owned
				{better ? ` (+${better} with a better dump)` : ""}
			</span>
			<span className="collection-actions">
				<span className="collection-want" title={wantTitle}>
					Want
					<button
						type="button"
						className="collection-button"
						aria-label="Want one fewer"
						disabled={wanted === 0}
						onClick={() =>
							update((current) => setTarget(current, item, targetFor(current, item) - 1))
						}
					>
						−
					</button>
					{wanted}
					<button
						type="button"
						className="collection-button"
						aria-label="Want one more"
						onClick={() =>
							update((current) => setTarget(current, item, targetFor(current, item) + 1))
						}
					>
						+
					</button>
				</span>
				{markedByHand ? (
					<button
						type="button"
						className="collection-button"
						onClick={() => update((current) => removeAddition(current, offer.offerId))}
					>
						Undo "I own this"
					</button>
				) : offer.state === "completed" ? null : (
					<button
						type="button"
						className="collection-button"
						title="Count this item as owned by this character until your next in-game export"
						onClick={() => update((current) => addManual(current, characterId, offer))}
					>
						I own this
					</button>
				)}
			</span>
		</div>
	)
}
