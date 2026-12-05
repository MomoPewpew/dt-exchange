import { type ChangeEvent, useState } from "react"
import {
	type Collection,
	DEFAULT_DUMP_RANKING,
	dumpRankingOf,
	importExport,
	isGameGearExport,
	ownedIndex,
	parseCollection,
	RELIC_STATS,
	setDumpRanking,
	setWeaponTarget,
} from "../collection"
import { CURIO_STAT_LABELS } from "../curioStats"
import { useAccount } from "../hooks/useAccount"
import { useCollection } from "../hooks/useCollection"
import {
	getStatSlotLabel,
	getWeaponStatLabel,
	WEAPON_FAMILY_LABELS,
	WEAPON_STAT_SLOTS,
} from "../weaponCatalog"
import { Text } from "./Text"
import { FavoriteReport } from "./FavoriteReport"
import { SaveButton } from "./RuleBasedFilters/components/Buttons/SaveButton"
import "./CollectionEditor.css"

/** Import the in-game export, see what each character owns, and set how many of each item to want. */
export function CollectionEditor() {
	const [collection, update] = useCollection()
	const [text, setText] = useState("")
	const [error, setError] = useState("")
	const [notice, setNotice] = useState("")

	function load(json: string) {
		setError("")
		setNotice("")
		try {
			const data = JSON.parse(json)
			if (isGameGearExport(data)) {
				let message = ""
				update((current) => {
					const result = importExport(current, data)
					message =
						`Imported ${result.scanned} items from the game.` +
						(result.replaced
							? ` ${result.replaced} earlier addition(s) are now covered by it.`
							: "") +
						(result.kept ? ` Kept ${result.kept} newer addition(s).` : "")
					return result.collection
				})
				setNotice(message)
			} else {
				const restored = parseCollection(json)
				update((current) => ({
					...restored,
					recordedOffers: [...new Set([...current.recordedOffers, ...restored.recordedOffers])],
				}))
				setNotice("Backup restored.")
			}
			setText("")
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e))
		}
	}

	async function loadFile(event: ChangeEvent<HTMLInputElement>) {
		const file = event.target.files?.[0]
		event.target.value = ""
		if (file) load(await file.text())
	}

	function downloadBackup() {
		const blob = new Blob([JSON.stringify(collection)], { type: "application/json" })
		const link = document.createElement("a")
		link.href = URL.createObjectURL(blob)
		link.download = "armoury-exchange-collection.json"
		link.click()
		URL.revokeObjectURL(link.href)
	}

	return (
		<div className="collection-editor">
			<section>
				<Text>
					In game, type <code>/dtx_export</code>, then load{" "}
					<code>AppData/Roaming/Fatshark/Darktide/dt_exchange_gear.json</code> here. It replaces
					what the extension knows you own; shop purchases since the export are kept.
				</Text>
				<ExportStatus collection={collection} />
				<div className="collection-editor-row">
					<label className="collection-button collection-file">
						Load export or backup file…
						<input type="file" accept=".json,application/json" onChange={loadFile} />
					</label>
					<button type="button" className="collection-button" onClick={downloadBackup}>
						Download backup
					</button>
				</div>
				<form
					onSubmit={(event) => {
						event.preventDefault()
						load(text)
					}}
				>
					<textarea
						className="filter-rules-json-editor"
						rows={4}
						placeholder="…or paste the export (or a backup) here"
						value={text}
						onChange={(event) => setText(event.target.value)}
					/>
					<div className="filter-rules-section-footer">
						<SaveButton disabled={!text.trim()}>Import</SaveButton>
					</div>
				</form>
				{error ? <Text>Couldn't import: {error}</Text> : null}
				{notice && !error ? <Text>{notice}</Text> : null}
			</section>

			<CharacterSummary collection={collection} />
			<FavoriteReport collection={collection} />
			<TargetSettings collection={collection} update={update} />
			<DumpRanking collection={collection} update={update} />
		</div>
	)
}

function ExportStatus({ collection }: { collection: Collection }) {
	const purchases = collection.additions.filter(({ source }) => source === "purchase").length
	const manual = collection.additions.length - purchases
	const exported = collection.export
	return (
		<Text>
			{exported
				? `Export: ${exported.items.length} items` +
					(exported.exportedAt
						? `, from ${new Date(exported.exportedAt * 1000).toLocaleString()}`
						: "")
				: "No export loaded yet."}
			{` Since then: ${purchases} bought, ${manual} marked by hand.`}
		</Text>
	)
}

function CharacterSummary({ collection }: { collection: Collection }) {
	const account = useAccount()
	const index = ownedIndex(collection)
	if (!account?.characters.length) return null
	return (
		<section>
			<table className="collection-table">
				<thead>
					<tr>
						<th>Character</th>
						<th>Perfect weapon combos</th>
						{RELIC_STATS.map((stat) => (
							<th key={stat}>{CURIO_STAT_LABELS[stat]} relics</th>
						))}
					</tr>
				</thead>
				<tbody>
					{account.characters.map((character) => {
						const counts = index.get(character.id) ?? new Map<string, number>()
						const weapons = [...counts.keys()].filter((key) => !key.startsWith("relic:")).length
						return (
							<tr key={character.id}>
								<td>{character.name}</td>
								<td>{weapons}</td>
								{RELIC_STATS.map((stat) => (
									<td key={stat}>
										{counts.get(`relic:${stat}`) ?? 0}/{collection.targets.relics[stat]}
									</td>
								))}
							</tr>
						)
					})}
				</tbody>
			</table>
		</section>
	)
}

function NumberInput({
	value,
	onChange,
	label,
}: {
	value: number
	onChange: (value: number) => void
	label: string
}) {
	return (
		<label className="collection-number">
			<Text>{label}</Text>
			<input
				type="number"
				min={0}
				value={value}
				onChange={(event) => {
					const next = parseInt(event.target.value, 10)
					if (Number.isFinite(next) && next >= 0) onChange(next)
				}}
			/>
		</label>
	)
}

function TargetSettings({
	collection,
	update,
}: {
	collection: Collection
	update: (fn: (current: Collection) => Collection) => void
}) {
	const { targets } = collection
	const overrides = Object.entries(targets.weapons).sort(([a], [b]) => a.localeCompare(b))
	return (
		<section>
			<Text>
				How many to want per character. Items you have fewer of show as "★ Wanted" and trigger
				notifications. Set a specific weapon + dump stat with the Want buttons on a shop item.
			</Text>
			<div className="collection-editor-row">
				<NumberInput
					label="Each weapon + dump stat"
					value={targets.weapon}
					onChange={(weapon) =>
						update((current) => ({ ...current, targets: { ...current.targets, weapon } }))
					}
				/>
				{RELIC_STATS.map((stat) => (
					<NumberInput
						key={stat}
						label={`${CURIO_STAT_LABELS[stat]} relics`}
						value={targets.relics[stat]}
						onChange={(count) =>
							update((current) => ({
								...current,
								targets: {
									...current.targets,
									relics: { ...current.targets.relics, [stat]: count },
								},
							}))
						}
					/>
				))}
			</div>
			{overrides.length ? (
				<table className="collection-table">
					<thead>
						<tr>
							<th>Weapon</th>
							<th>Dump stat</th>
							<th>Want</th>
							<th />
						</tr>
					</thead>
					<tbody>
						{overrides.map(([key, count]) => {
							const [familyId = key, statId = ""] = key.split(":")
							return (
								<tr key={key}>
									<td>{WEAPON_FAMILY_LABELS[familyId] ?? familyId}</td>
									<td>{getWeaponStatLabel(familyId, statId) ?? statId}</td>
									<td>
										<input
											type="number"
											min={0}
											value={count}
											onChange={(event) => {
												const next = parseInt(event.target.value, 10)
												if (Number.isFinite(next) && next >= 0)
													update((current) => setWeaponTarget(current, familyId, statId, next))
											}}
										/>
									</td>
									<td>
										<button
											type="button"
											className="collection-button"
											onClick={() =>
												update((current) => setWeaponTarget(current, familyId, statId, undefined))
											}
										>
											Use default
										</button>
									</td>
								</tr>
							)
						})}
					</tbody>
				</table>
			) : null}
		</section>
	)
}

type Update = (fn: (current: Collection) => Collection) => void

/** Order of dump stats from best to worst, used by "Hide owned or covered by a better dump". */
function DumpRanking({ collection, update }: { collection: Collection; update: Update }) {
	const ranking = dumpRankingOf(collection)
	const custom = !!collection.targets.dumpRanking
	const unranked = WEAPON_STAT_SLOTS.filter(({ id }) => !ranking.includes(id))
	const set = (next: string[]) => update((current) => setDumpRanking(current, next))
	const move = (index: number, by: number) => {
		const next = [...ranking]
		const [id] = next.splice(index, 1)
		if (id !== undefined) next.splice(index + by, 0, id)
		set(next)
	}
	return (
		<section>
			<Text>
				Dump stats from best to worst. With "Hide owned or covered by a better dump", a perfect
				weapon whose dump ranks higher counts for the same family with a lower-ranked dump. Stats
				not listed rank below all listed ones, and equal to each other. "Hide owned or unlisted dump
				stat" hides perfect weapons whose dump stat isn't listed here, unless none of the weapon's
				stats are listed.
			</Text>
			<ol className="dump-ranking">
				{ranking.map((id, index) => (
					<li key={id}>
						<Text>{getStatSlotLabel(id)}</Text>
						<button
							type="button"
							className="collection-button"
							aria-label={`Move ${getStatSlotLabel(id)} up`}
							disabled={index === 0}
							onClick={() => move(index, -1)}
						>
							↑
						</button>
						<button
							type="button"
							className="collection-button"
							aria-label={`Move ${getStatSlotLabel(id)} down`}
							disabled={index === ranking.length - 1}
							onClick={() => move(index, 1)}
						>
							↓
						</button>
						<button
							type="button"
							className="collection-button"
							aria-label={`Remove ${getStatSlotLabel(id)}`}
							onClick={() => set(ranking.filter((other) => other !== id))}
						>
							✕
						</button>
					</li>
				))}
			</ol>
			<div className="collection-editor-row">
				<select
					className="hide-owned-select"
					value=""
					onChange={(event) => event.target.value && set([...ranking, event.target.value])}
				>
					<option value="">Add a stat…</option>
					{unranked.map(({ id, label }) => (
						<option key={id} value={id}>
							{label}
						</option>
					))}
				</select>
				{custom ? (
					<button
						type="button"
						className="collection-button"
						title="Follow the built-in ranking, which is updated as the best dumps become known"
						onClick={() => set([...DEFAULT_DUMP_RANKING])}
					>
						Reset to default
					</button>
				) : (
					<Text>Using the default ranking.</Text>
				)}
			</div>
		</section>
	)
}
