const { setTimeout: sleep } = require("node:timers/promises")
const { log } = require("../config/log")

const defaults = ["gemini-3.5-flash-lite", "gemini-3.5-flash", "gemini-3.6-flash"]
const transient = new Set([408, 429, 500, 502, 503, 504])

function retryDelay(error, now) {
    const headers = error?.response?.headers ?? error?.headers
    const value = headers?.get?.("retry-after") ?? headers?.["retry-after"]
    if (value != null) {
        if (Number.isFinite(Number(value))) return Math.max(0, Number(value) * 1000)
        const date = Date.parse(value)
        if (Number.isFinite(date)) return Math.max(0, date - now())
    }
    // The SDK often exposes Google's RetryInfo in the JSON error body instead of headers.
    let payload = error
    try {
        payload = JSON.parse(error.message)
    } catch {}
    const details = payload?.error?.details || payload?.details || []
    const info = Array.isArray(details) && details.find((item) => item["@type"]?.endsWith("RetryInfo"))
    const seconds = Number.parseFloat(info?.retryDelay)
    return Number.isFinite(seconds) ? Math.max(0, seconds * 1000) : 0
}

// One bounded retry layer. Callers disable SDK retries to avoid multiplying attempts.
async function withGeminiRetry(
    generate,
    { wait = sleep, now = Date.now, random = Math.random, maxAttempts = 6 } = {},
) {
    const configured = process.env.GEMINI_MODELS?.split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    const models = [...new Set(configured?.length ? configured : defaults)]
    const deadline = now() + 150000
    const limit = Math.min(maxAttempts, Math.max(3, models.length * 2))
    const cooling = new Map()
    let cause
    let transientFailure = false
    for (let attempt = 0; attempt < limit; attempt++) {
        // Try a healthy fallback before waiting for an overloaded model again.
        const available = models.filter((model) => !cooling.get(model)?.disabled)
        if (!available.length) break
        let model =
            available.find((model) => !cooling.has(model)) ||
            available.find((model) => cooling.get(model).until <= now())
        if (!model) {
            const delay = Math.min(...available.map((model) => cooling.get(model).until)) - now()
            if (now() + delay + 5000 > deadline) break
            await wait(delay)
            model = available.reduce((first, next) =>
                cooling.get(first).until <= cooling.get(next).until ? first : next,
            )
        }
        const timeout = Math.min(45000, deadline - now())
        if (timeout < 5000) break
        try {
            const response = await generate(model, timeout)
            log("gemini_completed", { model, attempt: attempt + 1 })
            return response
        } catch (error) {
            const status = Number(error?.status || error?.response?.status || error?.error?.code)
            const interrupted =
                ["AbortError", "TimeoutError"].includes(error?.name) ||
                [
                    "ECONNRESET",
                    "ETIMEDOUT",
                    "EAI_AGAIN",
                    "UND_ERR_SOCKET",
                    "UND_ERR_CONNECT_TIMEOUT",
                ].includes(error?.cause?.code || error?.code)
            const disabled = [404, 410].includes(status)
            if (!disabled && !interrupted && !transient.has(status)) throw error
            cause = error
            transientFailure ||= !disabled
            const failures = (cooling.get(model)?.failures || 0) + 1
            const delay = Math.max(
                retryDelay(error, now),
                Math.round(Math.min(60000, 10000 * 2 ** (failures - 1)) * (0.75 + random() / 2)),
            )
            cooling.set(model, { until: now() + delay, failures, disabled })
            log(
                "gemini_attempt_failed",
                { model, status: status || undefined, attempt: attempt + 1, retryMs: delay },
                "error",
            )
        }
    }
    if (cause && !transientFailure) throw cause
    const next = models
        .filter((model) => !cooling.get(model)?.disabled)
        .map((model) => Math.max(0, (cooling.get(model)?.until || 0) - now()))
    const error = new Error("AI analysis is temporarily unavailable.", { cause })
    error.status = 503
    error.code = "AI_TEMPORARILY_UNAVAILABLE"
    error.retryAfter = Math.max(15, Math.ceil((next.length ? Math.min(...next) : 15000) / 1000) || 0)
    throw error
}

module.exports = { withGeminiRetry }
