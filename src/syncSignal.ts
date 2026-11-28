export const SYNC_EVENT = "armoury-exchange-sync"

/** Ask the extension sync (if running) to push this tab's changes to the background right away. */
export function syncSoon() {
	if (typeof window !== "undefined") window.dispatchEvent(new Event(SYNC_EVENT))
}
