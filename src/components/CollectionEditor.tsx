import { type FormEvent, useEffect, useState } from "react"
import { importGameGear, isGameGearExport, parseCollection } from "../collection"
import { useAccount } from "../hooks/useAccount"
import localisation from "../localisation"
import { useCollection } from "../hooks/useCollection"
import { Text } from "./Text"
import { SaveButton } from "./RuleBasedFilters/components/Buttons/SaveButton"
import { CancelButton } from "./RuleBasedFilters/components/Buttons/CancelButton"

const toJson = (value: unknown) => JSON.stringify(value, null, 4)

/** Import/export box for the perfect-item collection (paste JSON, or copy it out as a backup). */
export function CollectionEditor() {
	const [collection, update] = useCollection()
	const [text, setText] = useState(() => toJson(collection))
	const [dirty, setDirty] = useState(false)
	const [error, setError] = useState("")
	const [notice, setNotice] = useState("")
	const account = useAccount()

	useEffect(() => {
		if (!dirty) setText(toJson(collection))
	}, [collection, dirty])

	function reset() {
		setText(toJson(collection))
		setDirty(false)
		setError("")
	}

	function save(event: FormEvent<HTMLFormElement>) {
		event.preventDefault()
		try {
			const data = JSON.parse(text)
			if (isGameGearExport(data)) {
				// An export from the in-game mod: merge the real inventory into the collection.
				const archetypes = Object.fromEntries(
					(account?.characters ?? []).map((character) => [character.id, character.archetype]),
				)
				let summary = ""
				update((current) => {
					const result = importGameGear(
						current,
						data,
						archetypes,
						(name) => localisation[name].display_name,
					)
					summary =
						`Imported from game: scanned ${result.scanned} items, added ${result.weapons} perfect weapon(s) ` +
						`and ${result.relics} max-roll relic(s).` +
						(result.unknownCharacters
							? ` ${result.unknownCharacters} item(s) belonged to characters this account page doesn't list and were skipped.`
							: "")
					return result.collection
				})
				setDirty(false)
				setError("")
				setNotice(summary)
				return
			}
			const imported = parseCollection(text)
			// Keep the record of already-counted purchases so they aren't counted again.
			update((current) => ({
				...imported,
				recordedOffers: [
					...new Set([...(current.recordedOffers ?? []), ...(imported.recordedOffers ?? [])]),
				],
			}))
			setDirty(false)
			setError("")
			setNotice("Collection saved.")
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e))
		}
	}

	return (
		<form onSubmit={save}>
			<Text>
				Your perfect-item collection per class. Paste a collection here to replace it, or paste the
				in-game export (dt_exchange_gear.json) to merge your real inventory in. Copy it out as a
				backup.
			</Text>
			<textarea
				className={"filter-rules-json-editor"}
				rows={15}
				value={text}
				onChange={(event) => {
					setText(event.target.value)
					setDirty(true)
					setError("")
					setNotice("")
				}}
			/>
			{error ? <Text>Invalid collection: {error}</Text> : null}
			{notice && !error ? <Text>{notice}</Text> : null}
			<div className={"filter-rules-section-footer"}>
				<CancelButton disabled={!dirty} onClick={reset} />
				<SaveButton disabled={!dirty}>Save collection</SaveButton>
			</div>
		</form>
	)
}
