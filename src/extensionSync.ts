import browser from "webextension-polyfill"
import { getFatSharkUser, safeJsonParse } from "./utils"
import { newerUser, type ExtensionState } from "./extensionStorage"
import type { FilterRule } from "./types"
import { emptyCollection, parseCollection, recordPurchase } from "./collection"
import { SYNC_EVENT } from "./syncSignal"
import {
	DEFAULT_VIEW_SETTINGS,
	FILTER_OPTIONS,
	HIDE_OWNED_MODES,
	type ViewSettings,
} from "./offerVisibility"

const RULES_KEY = "armoury-exchange-filter-rules"
const COLLECTION_KEY = "armoury-exchange-collection"
const SYNC_INTERVAL_MS = 15_000

/** Read a `useLocalStorage` value (stored as JSON under the dashboard's prefix). */
function readSetting(key: string): unknown {
	try {
		return JSON.parse(localStorage.getItem(`armoury-exchange-${key}`) ?? "null")
	} catch {
		return null
	}
}

function viewSettings(): ViewSettings {
	const filterOption = readSetting("filter-option")
	let hideOwned = readSetting("hide-owned-mode")
	// Older versions stored a plain on/off flag.
	if (hideOwned == null) hideOwned = readSetting("hide-owned") === true ? "exact" : "off"
	return {
		filterOption: FILTER_OPTIONS.includes(filterOption as ViewSettings["filterOption"])
			? (filterOption as ViewSettings["filterOption"])
			: DEFAULT_VIEW_SETTINGS.filterOption,
		hideOwned: HIDE_OWNED_MODES.includes(hideOwned as ViewSettings["hideOwned"])
			? (hideOwned as ViewSettings["hideOwned"])
			: DEFAULT_VIEW_SETTINGS.hideOwned,
		rulesEnabled: readSetting("enable-rule-based-filter") === true,
	}
}

let lastSent = ""

/**
 * Hand the dashboard's login, filter rules and collection to the background worker, which can't
 * read the page's localStorage. If the worker refreshed the login while the dashboard was closed,
 * give the site that newer session so its own refresh token stays valid.
 */
async function sync() {
	try {
		const stored = (await browser.storage.local.get(["user", "pendingPurchases"])) as ExtensionState
		const pageUser = getFatSharkUser()
		const user = newerUser(pageUser, stored.user)
		if (user && pageUser && user !== pageUser) {
			localStorage.setItem("user", JSON.stringify(user))
		}

		// Add purchases the background spotted in other characters' shops to the saved collection.
		if (stored.pendingPurchases?.length) {
			let current
			try {
				const raw = localStorage.getItem(COLLECTION_KEY)
				current = raw ? parseCollection(raw) : emptyCollection()
			} catch {
				current = emptyCollection()
			}
			const updated = stored.pendingPurchases.reduce(
				(collection, p) => recordPurchase(collection, p.gear),
				current,
			)
			localStorage.setItem(COLLECTION_KEY, JSON.stringify(updated))
			// Only drop what was applied, in case the background queued more in the meantime.
			const applied = new Set(stored.pendingPurchases.map((p) => p.offerId))
			const latest = (await browser.storage.local.get("pendingPurchases")) as ExtensionState
			await browser.storage.local.set({
				pendingPurchases: (latest.pendingPurchases ?? []).filter((p) => !applied.has(p.offerId)),
			})
			window.dispatchEvent(new StorageEvent("storage", { key: COLLECTION_KEY }))
		}

		const rules = safeJsonParse<FilterRule[]>(localStorage.getItem(RULES_KEY) ?? "") ?? []
		let collection
		try {
			const raw = localStorage.getItem(COLLECTION_KEY)
			collection = raw ? parseCollection(raw) : undefined
		} catch {}

		const next: ExtensionState = {
			rules,
			view: viewSettings(),
			...(user ? { user } : {}),
			...(collection ? { collection } : {}),
		}
		const serialised = JSON.stringify(next)
		if (serialised === lastSent) return
		lastSent = serialised
		await browser.storage.local.set(next as Record<string, unknown>)
	} catch (error) {
		console.warn("Armoury Exchange could not sync with the background worker", error)
	}
}

export function startExtensionSync() {
	void sync()
	setInterval(sync, SYNC_INTERVAL_MS)
	window.addEventListener("storage", () => void sync())
	window.addEventListener(SYNC_EVENT, () => void sync())
}
