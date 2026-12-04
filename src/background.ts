import browser from "webextension-polyfill"
import { createFetcher } from "./utils"
import { checkShops, type ShopHit } from "./shopCheck"
import { emptyCollection, parseCollection, recordPurchase, type Collection } from "./collection"
import type { ExtensionMessage, ExtensionState, LastCheck } from "./extensionStorage"
import { classLabel, type User } from "./types"

const dashboardUrl = "https://accounts.atoma.cloud/dashboard"
const ALARM = "shop-check"
const RESET_DELAY_MS = 60_000 // give the backend a minute to roll the new rotation
const FALLBACK_PERIOD_MIN = 60
const MAX_REMEMBERED_OFFERS = 1000

browser.action.onClicked.addListener(() => {
	browser.tabs.create({ url: dashboardUrl })
})

browser.notifications.onClicked.addListener((id) => {
	browser.tabs.create({ url: dashboardUrl })
	browser.notifications.clear(id)
})

browser.runtime.onInstalled.addListener(() => scheduleFallback())
browser.runtime.onStartup.addListener(() => scheduleFallback())

browser.alarms.onAlarm.addListener((alarm) => {
	if (alarm.name === ALARM) void runCheck(false)
})

browser.runtime.onMessage.addListener((message: unknown) => {
	const msg = message as ExtensionMessage
	if (msg?.type === "test-notification") {
		return notify("test", "Armoury Exchange", "Test notification: notifications are working.").then(
			(id) => ({ ok: true, id }),
			(error) => ({ ok: false, error: error instanceof Error ? error.message : String(error) }),
		)
	}
	if (msg?.type === "check-now") return runCheck(true)
	return undefined
})

function scheduleFallback() {
	browser.alarms.create(ALARM, { delayInMinutes: 1, periodInMinutes: FALLBACK_PERIOD_MIN })
}

function scheduleAt(when: number) {
	browser.alarms.create(ALARM, {
		when: Math.max(when, Date.now() + 30_000),
		periodInMinutes: FALLBACK_PERIOD_MIN,
	})
}

// Mirrors the accounts site: GET queue/refresh with the refresh token as a Bearer token.
async function refreshUser(user: User): Promise<User> {
	const res = await fetch("https://login.shr-prod-identity.fatshark.services/queue/refresh", {
		headers: { authorization: `Bearer ${user.RefreshToken}` },
	})
	if (!res.ok)
		throw new Error(
			`Login refresh failed (HTTP ${res.status}). Open the dashboard to sign in again.`,
		)
	const data = (await res.json()) as Partial<User>
	if (!data.AccessToken) throw new Error("Login refresh returned no access token")
	const expiresIn = data.ExpiresIn ?? 1800
	return {
		...user,
		...data,
		AccessToken: data.AccessToken,
		RefreshToken: data.RefreshToken ?? user.RefreshToken,
		ExpiresIn: expiresIn,
		RefreshAt: Date.now() + (expiresIn - 300) * 1000,
	}
}

async function freshUser(user: User): Promise<User> {
	if (user.RefreshAt && user.RefreshAt > Date.now() + 60_000) return user
	const refreshed = await refreshUser(user)
	await browser.storage.local.set({ user: refreshed })
	return refreshed
}

function notify(id: string, title: string, message: string) {
	return browser.notifications.create(`${id}-${Date.now()}`, {
		type: "basic",
		iconUrl: browser.runtime.getURL("icon128.png"),
		title,
		message,
	})
}

function describe(hit: ShopHit) {
	const store = hit.storeType === "marks" ? "Melk's" : "Armoury"
	return `${hit.characterName} (${classLabel(hit.archetype)}, ${store}): ${hit.itemName}, ${hit.label}`
}

/** The dashboard's collection as last synced; anything unreadable (e.g. an old format) counts as empty. */
function storedCollection(state: ExtensionState): Collection {
	try {
		return state.collection ? parseCollection(JSON.stringify(state.collection)) : emptyCollection()
	} catch {
		return emptyCollection()
	}
}

async function runCheck(manual: boolean): Promise<LastCheck> {
	const state = (await browser.storage.local.get(null)) as ExtensionState
	let lastCheck: LastCheck
	try {
		if (!state.user)
			throw new Error(
				"Not signed in yet. Open the dashboard once so the extension can pick up your login.",
			)
		const user = await freshUser(state.user)
		const notified = new Set(state.notifiedOffers ?? [])
		const stored = storedCollection(state)
		// A manual check reports everything that matches right now; scheduled ones only new offers.
		const result = await checkShops(
			createFetcher(user),
			state.rules ?? [],
			stored,
			manual ? new Set() : notified,
			state.view,
		)

		const fresh = manual ? "" : "new "
		if (result.hits.length > 3) {
			await notify(
				"hits",
				`${result.hits.length} ${fresh}matching items in the shops`,
				result.hits.slice(0, 3).map(describe).join("\n") + "\n…",
			)
		} else {
			for (const hit of result.hits)
				await notify(
					hit.offerId,
					manual ? "Matching item in the shop" : "New matching item in the shop",
					describe(hit),
				)
		}
		if (manual && !result.hits.length) {
			await notify(
				"none",
				"Armoury Exchange",
				"Checked all shops: nothing in them matches your rules and settings.",
			)
		}

		// Bought perfect items count as owned. Update the worker's copy now and queue them for the
		// dashboard, whose collection is the one that gets saved.
		if (result.purchases.length) {
			const collection = result.purchases.reduce(
				(current, p) => recordPurchase(current, p.gear),
				stored,
			)
			const pending = [...(state.pendingPurchases ?? [])]
			for (const purchase of result.purchases) {
				if (!pending.some((p) => p.offerId === purchase.offerId)) pending.push(purchase)
			}
			await browser.storage.local.set({ collection, pendingPurchases: pending })
		}

		const remembered = [...new Set([...notified, ...result.hits.map((hit) => hit.offerId)])].slice(
			-MAX_REMEMBERED_OFFERS,
		)
		lastCheck = { time: Date.now(), hits: result.hits.length, manual }
		await browser.storage.local.set({ notifiedOffers: remembered, lastCheck })
		if (result.nextRotationEnd) scheduleAt(result.nextRotationEnd + RESET_DELAY_MS)
	} catch (error) {
		lastCheck = {
			time: Date.now(),
			hits: 0,
			manual,
			error: error instanceof Error ? error.message : String(error),
		}
		await browser.storage.local.set({ lastCheck })
		if (manual) await notify("error", "Armoury Exchange check failed", lastCheck.error!)
	}
	return lastCheck
}
