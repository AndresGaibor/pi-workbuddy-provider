type Entry = { id: string; credits?: string; supportsToolCall?: boolean }

export function parseCredits(value: unknown): number | null {
	const match = typeof value === "string" && /^x(\d+(?:\.\d+)?)(?: credits)?$/i.exec(value.trim())
	if (!match) return null
	const number = Number(match[1])
	return Number.isFinite(number) && (number > 0 || !/[1-9]/.test(match[1])) ? number : null
}

// The selector itself binds consent to a model and rate, even across cached catalogs.
export function listing(entry: Entry, free: boolean): string | undefined {
	if (entry.supportsToolCall !== true || !/^[a-z0-9][a-z0-9._-]*$/i.test(entry.id) || entry.id.startsWith("credits-")) return
	if (free) return entry.id
	const rate = parseCredits(entry.credits)
	if (rate !== null && rate > 0) return `credits-x${rate}-${entry.id}`
}

function amount(value: unknown): number {
	if (typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value)) value = Number(value)
	if (typeof value !== "number" || !Number.isFinite(value) || value < 0) throw Error("Invalid WorkBuddy credit amount")
	return value
}

export function balance(response: unknown) {
	const result = response as { code?: number; data?: { Packages?: Record<string, unknown>[] } }
	const rows = result?.data?.Packages
	if (result?.code !== 0 || !Array.isArray(rows)) throw Error("WorkBuddy credit balance unavailable")
	let available = 0, used = 0, frozen = 0
	for (const row of rows) {
		const spent = amount(row.CycleUsedCapacity)
		const held = amount(row.CycleFrozenCapacity)
		const unspent = amount(row.CycleTotalCapacity) - spent - held
		available += Math.max(0, Math.min(amount(row.CycleRemainCapacity), unspent))
		used += spent
		frozen += held
	}
	return { available, used, frozen }
}

export async function authorize(id: string, models: Entry[], freeIds: string[], meter: () => Promise<{ available: number }>) {
	const selected = models.find(m => listing(m, freeIds.includes(m.id)) === id)
	if (!selected) throw Error("WorkBuddy model or rate changed. Run /workbuddy-refresh and select a model again.")
	if (id !== selected.id && !((await meter()).available > 0)) {
		throw Error("No available WorkBuddy credits. Use /workbuddy-usage or select a free model.")
	}
	return selected.id
}
