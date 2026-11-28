import { useEffect, useState } from "react"
import browser from "webextension-polyfill"
import type { ExtensionMessage, LastCheck } from "../extensionStorage"
import type { FilterRule } from "../types"
import { Text } from "./Text"

function send(message: ExtensionMessage) {
	return browser.runtime.sendMessage(message)
}

function describe(check: LastCheck | undefined) {
	if (!check) return "No shop check has run yet."
	const when = new Date(check.time).toLocaleTimeString()
	if (check.error) return `Last check ${when} failed: ${check.error}`
	return `Last check ${when}: ${check.hits ? `${check.hits} new item(s) notified` : "nothing new"}.`
}

/** Manual triggers for the background shop check, plus its last result. */
export function NotificationControls({ rules }: { rules: FilterRule[] }) {
	const [lastCheck, setLastCheck] = useState<LastCheck>()
	const [busy, setBusy] = useState(false)
	const [testResult, setTestResult] = useState("")

	async function sendTest() {
		setTestResult("Sending…")
		try {
			const reply = (await send({ type: "test-notification" })) as
				| { ok: boolean; id?: string; error?: string }
				| undefined
			if (!reply)
				setTestResult("The background worker didn't answer. Reload the extension, then this page.")
			else if (reply.ok)
				setTestResult(
					`Sent (id ${reply.id}). If nothing appeared, Brave or your desktop is blocking it.`,
				)
			else setTestResult(`Brave refused the notification: ${reply.error}`)
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error)
			setTestResult(
				`Couldn't reach the extension (${message}). Refresh this page after reloading the extension.`,
			)
		}
	}

	useEffect(() => {
		browser.storage.local
			.get("lastCheck")
			.then((data) => setLastCheck(data["lastCheck"] as LastCheck))
		const onChanged = (changes: Record<string, browser.Storage.StorageChange>) => {
			if (changes["lastCheck"]) setLastCheck(changes["lastCheck"].newValue as LastCheck)
		}
		browser.storage.onChanged.addListener(onChanged)
		return () => browser.storage.onChanged.removeListener(onChanged)
	}, [])

	const hasNotifyingRule = rules.some((rule) => rule.unowned)

	return (
		<div className="notification-controls">
			<Text>
				Shop notifications: {describe(lastCheck)}
				{hasNotifyingRule
					? ""
					: ' No rule has "Perfect and not in collection" set, so nothing will be notified.'}
			</Text>
			{testResult ? <Text>{testResult}</Text> : null}
			<div className="notification-buttons">
				<button type="button" className="collection-button" onClick={() => void sendTest()}>
					Send test notification
				</button>
				<button
					type="button"
					className="collection-button"
					disabled={busy}
					onClick={() => {
						setBusy(true)
						send({ type: "check-now" }).finally(() => setBusy(false))
					}}
				>
					{busy ? "Checking…" : "Check shops now"}
				</button>
			</div>
		</div>
	)
}
