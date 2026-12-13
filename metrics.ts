import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent"

type Counts = { input: number; cacheRead: number; cacheWrite: number; output: number }

// Measurements are display-only. Never write estimated counts into billing or history.
export class Meter {
	private chars = 0
	private first?: number
	private next = 0

	constructor(private start: number) {}

	delta(now: number, length: number) {
		this.first ??= now
		this.chars += length
		if (now < this.next) return
		this.next = now + 250
		return this.format(now - this.start, this.first - this.start)
	}

	finish(now: number, usage: Counts, duration?: number, ttft?: number) {
		if (this.first === undefined && !usage.output) return
		const latency = ttft ?? (this.first === undefined ? undefined : this.first - this.start)
		return this.format(duration ?? now - this.start, latency, usage)
	}

	private format(duration: number, latency?: number, usage?: Counts) {
		const input = usage && usage.input + usage.cacheRead + usage.cacheWrite
		const output = usage?.output || Math.ceil(this.chars / 4)
		const mark = usage?.output ? "" : "≈"
		const parts = ["WB"]
		if (latency !== undefined) {
			const elapsed = duration - latency
			if (elapsed >= 100) parts.push(`${usage ? "avg " : ""}${mark}${(output * 1000 / elapsed).toFixed(1)} tok/s`)
			parts.push(`TTFT ${(latency / 1000).toFixed(2)}s`)
		}
		parts.push(`↑${input || "—"} ↓${mark}${output}`)
		return parts.join(" · ")
	}
}

export function registerMetrics(pi: ExtensionAPI) {
	const key = "workbuddy-metrics"
	let meter: Meter | undefined
	pi.on("message_start", ({ message }, ctx) => {
		if (!ctx.hasUI || message.role !== "assistant") return
		// The provider buffers start until the first content arrives. Recover the
		// request start from its timestamp, then use a monotonic clock for deltas.
		meter = message.provider === "workbuddy"
			? new Meter(performance.now() - Math.max(0, Date.now() - message.timestamp))
			: undefined
		ctx.ui.setStatus(key, undefined)
	})
	pi.on("message_update", ({ assistantMessageEvent: event }, ctx) => {
		if (!meter || (event.type !== "text_delta" && event.type !== "thinking_delta" && event.type !== "toolcall_delta")) return
		if (!event.delta) return
		const line = meter.delta(performance.now(), event.delta.length)
		if (line) ctx.ui.setStatus(key, line)
	})
	pi.on("message_end", ({ message }, ctx) => {
		if (!meter || message.role !== "assistant") return
		const current = meter
		meter = undefined
		const failed = message.stopReason === "error" || message.stopReason === "aborted"
		ctx.ui.setStatus(key, failed ? undefined : current.finish(performance.now(), message.usage, message.duration, message.ttft))
	})
	pi.on("session_start", (_, ctx) => {
		meter = undefined
		ctx.ui.setStatus(key, undefined)
	})
}
