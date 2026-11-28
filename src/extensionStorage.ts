import type { FilterRule, User } from "./types"
import type { Collection } from "./collection"
import type { Purchase } from "./shopCheck"

/** Data the dashboard page hands to the background worker through `browser.storage.local`. */
export interface ExtensionState {
	user?: User
	rules?: FilterRule[]
	collection?: Collection
	notifiedOffers?: string[]
	lastCheck?: LastCheck
	/** Purchases the background found that the dashboard hasn't added to its collection yet. */
	pendingPurchases?: Purchase[]
}

export interface LastCheck {
	time: number
	hits: number
	error?: string
	manual?: boolean
}

export type ExtensionMessage = { type: "test-notification" } | { type: "check-now" }

/**
 * Pick the fresher session (by when it needs refreshing). A session for a different account than
 * the page's own is ignored, so switching accounts on the website always wins.
 */
export function newerUser(page: User | undefined, stored: User | undefined): User | undefined {
	if (!page) return stored
	if (!stored || stored.Sub !== page.Sub) return page
	return (stored.RefreshAt ?? 0) > (page.RefreshAt ?? 0) ? stored : page
}
