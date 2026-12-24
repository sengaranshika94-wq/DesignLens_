const { setTimeout: sleep } = require("node:timers/promises")
const { log } = require("../config/log")

const defaults = ["gemini-3.5-flash-lite", "gemini-3.5-flash", "gemini-3.6-flash"]
const transient = new Set([429, 500, 502, 503, 504])

function retryDelay(error) {
    const headers = error?.response?.headers ?? error?.headers
    const value = headers?.get?.("retry-after") ?? headers?.["retry-after"]
    if (value == null) return 0
    if (Number.isFinite(Number(value))) return Math.max(0, Number(value) * 1000)
    return Math.max(0, Date.parse(value) - Date.now()) || 0
}

// Bound the entire operation, including backoff, across configured models.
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
    let cause
    let retryAfter = 0
    for (let attempt = 0; attempt < limit; attempt++) {
        const model = models[attempt % models.length]
        const timeout = Math.min(45000, deadline - now())
        if (timeout < 5000) break
        try {
            const response = await generate(model, timeout)
            log("gemini_completed", { model, attempt: attempt + 1 })
            return response
        } catch (error) {
            const status = Number(error?.status || error?.response?.status || error?.error?.code)
            const interrupted = ["AbortError", "TimeoutError"].includes(error?.name) ||
                ["ECONNRESET", "ETIMEDOUT", "EAI_AGAIN", "UND_ERR_SOCKET", "UND_ERR_CONNECT_TIMEOUT"]
                    .includes(error?.cause?.code || error?.code)
            if (!interrupted && !transient.has(status)) throw error
            cause = error
            retryAfter = retryDelay(error)
            const delay = Math.max(
                retryAfter,
                Math.round(Math.min(12000, 1000 * 2 ** attempt) * (0.75 + random() / 2)),
            )
            const retry = attempt + 1 < limit && now() + delay + 5000 <= deadline
            log(
                "gemini_attempt_failed",
                {
                    model,
                    status: status || undefined,
                    attempt: attempt + 1,
                    retryMs: retry ? delay : undefined,
                },
                "error",
            )
            if (!retry) break
            await wait(delay)
        }
    }
    const error = new Error("AI analysis is temporarily unavailable.", { cause })
    error.status = 503
    error.code = "AI_TEMPORARILY_UNAVAILABLE"
    error.retryAfter = Math.max(15, Math.ceil(retryAfter / 1000))
    throw error
}

module.exports = { withGeminiRetry }
