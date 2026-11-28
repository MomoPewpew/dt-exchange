import { useCallback, useSyncExternalStore } from "react"
import { emptyCollection, parseCollection, type Collection } from "../collection"
import { syncSoon } from "../syncSignal"

const KEY = "armoury-exchange-collection"
const listeners = new Set<() => void>()
let cachedRaw: string | null | undefined
let cached: Collection = emptyCollection()

function read(): Collection {
	let raw: string | null = null
	try {
		raw = localStorage.getItem(KEY)
	} catch {}
	if (raw !== cachedRaw) {
		cachedRaw = raw
		try {
			cached = raw ? parseCollection(raw) : emptyCollection()
		} catch {
			cached = emptyCollection()
		}
	}
	return cached
}

export function writeCollection(collection: Collection) {
	try {
		localStorage.setItem(KEY, JSON.stringify(collection))
	} catch {}
	listeners.forEach((listener) => listener())
	syncSoon()
}

function subscribe(listener: () => void) {
	listeners.add(listener)
	const onStorage = (event: StorageEvent) => event.key === KEY && listener()
	window.addEventListener("storage", onStorage)
	return () => {
		listeners.delete(listener)
		window.removeEventListener("storage", onStorage)
	}
}

/** The player's collection, shared by every component and kept in sync across tabs. */
export function useCollection(): [
	Collection,
	(update: (current: Collection) => Collection) => void,
] {
	const collection = useSyncExternalStore(subscribe, read)
	const update = useCallback((fn: (current: Collection) => Collection) => {
		writeCollection(fn(read()))
	}, [])
	return [collection, update]
}
