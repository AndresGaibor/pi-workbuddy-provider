import { expect, test } from "bun:test"
import { Meter } from "./metrics"

test("live estimates give way to measured generation speed, excluding TTFT", () => {
	const meter = new Meter(100)
	expect(meter.delta(600, 4)).toBe("WB · TTFT 0.50s · ↑— ↓≈1")
	expect(meter.delta(650, 2)).toBeUndefined()
	expect(meter.delta(1600, 6)).toContain("≈3.0 tok/s")
	expect(meter.finish(2200, { input: 12, cacheRead: 3, cacheWrite: 5, output: 60 }, 2500, 500))
		.toBe("WB · avg 30.0 tok/s · TTFT 0.50s · ↑20 ↓60")
})

test("missing usage stays approximate; no fabricated speed for one chunk or empty streams", () => {
	const meter = new Meter(0)
	const missing = { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 }
	expect(meter.finish(0, missing)).toBeUndefined()
	meter.delta(100, 8)
	expect(meter.finish(100, missing)).toBe("WB · TTFT 0.10s · ↑— ↓≈2")
	expect(meter.finish(1100, missing)).toContain("avg ≈2.0 tok/s")
})
