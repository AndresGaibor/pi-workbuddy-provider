import { expect, test } from "bun:test"
import { balance, listing, authorize } from "./credits"

const chat = { id: "chat", credits: "x0.01", supportsToolCall: true }
const summary = (available: string) => ({ code: 0, data: { Packages: [{
	CycleTotalCapacity: "150", CycleRemainCapacity: available, CycleFrozenCapacity: "2", CycleUsedCapacity: "1.5",
}] } })

test("use spendable credits, not nominal plan capacity or a fixed fee per prompt", async () => {
	const quota = balance(summary("146.5"))
	expect(quota).toEqual({ available: 146.5, used: 1.5, frozen: 2 })
	expect(await authorize("credits-x0.01-chat", [chat], [], async () => quota)).toBe("chat")
})

test("zero, frozen-only, malformed or unavailable quota cannot authorize spending", async () => {
	for (const value of ["0", "NaN", "-1", "Infinity", "", "0x10"]) {
		await expect(authorize("credits-x0.01-chat", [chat], [], async () => balance(summary(value)))).rejects.toThrow()
	}
	expect(() => balance({ ...summary("1"), code: 401 })).toThrow()
	await expect(authorize("credits-x0.01-chat", [chat], [], async () => { throw Error("offline") })).rejects.toThrow("offline")
})

test("expired promotion, changed multiplier and missing models never silently bill", async () => {
	let calls = 0
	const meter = async () => { calls++; return balance(summary("12")) }
	expect(await authorize("chat", [chat], ["chat"], meter)).toBe("chat")
	for (const id of ["chat", "credits-x0.02-chat", "unknown"]) {
		await expect(authorize(id, [chat], [], meter)).rejects.toThrow()
	}
	expect(calls).toBe(0)
})

test("catalog distinguishes free, credit, unknown and non-chat entries", () => {
	expect(listing(chat, true)).toBe("chat")
	expect(listing({ ...chat, credits: "x1.33 credits" }, false)).toBe("credits-x1.33-chat")
	expect(listing({ ...chat, credits: "unknown" }, false)).toBeUndefined()
	expect(listing({ ...chat, supportsToolCall: false }, false)).toBeUndefined()
	expect(listing({ id: "hy-image-3.5" }, false)).toBeUndefined()
})
