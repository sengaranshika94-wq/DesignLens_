const { test } = require("node:test")
const assert = require("node:assert/strict")
const { withGeminiRetry } = require("../src/services/geminiRetry")

function setup(t, models = "a,b") {
    const initial = process.env.GEMINI_MODELS
    process.env.GEMINI_MODELS = models
    t.after(() => {
        if (initial === undefined) delete process.env.GEMINI_MODELS
        else process.env.GEMINI_MODELS = initial
    })
    const waits = []
    let clock = 0
    const advance = (ms) => {
        clock += ms
    }
    const options = {
        now: () => clock,
        random: () => 0.5,
        wait: async (ms) => {
            waits.push(ms)
            advance(ms)
        },
    }
    return { options, advance, waits }
}

test("503 across every model can recover on the second pass", async (t) => {
    const { options, waits } = setup(t)
    const calls = []
    const result = await withGeminiRetry(async (model) => {
        calls.push(model)
        if (calls.length < 3) throw { status: 503 }
        return "done"
    }, options)
    assert.equal(result, "done")
    assert.deepEqual(calls, ["a", "b", "a"])
    assert.deepEqual(waits, [10000])
})

test("single model honors retry-after, caps attempts, and skips the final wait", async (t) => {
    const { options, waits } = setup(t, "a,a")
    await assert.rejects(
        withGeminiRetry(async () => {
            throw { response: { status: 503, headers: { "retry-after": "4" } } }
        }, options),
        { code: "AI_TEMPORARILY_UNAVAILABLE", status: 503 },
    )
    assert.deepEqual(waits, [10000, 20000])
})

test("long Retry-After and nonretryable errors don't trigger extra calls", async (t) => {
    const { options, waits } = setup(t)
    await assert.rejects(
        withGeminiRetry(async () => {
            throw { status: 429, headers: new Headers({ "Retry-After": "300" }) }
        }, options),
        { retryAfter: 300 },
    )
    await assert.rejects(
        withGeminiRetry(async () => {
            throw { status: 403 }
        }, options),
        { status: 403 },
    )
    assert.deepEqual(waits, [])
})

test("slow 503s share one time budget with retries", async (t) => {
    const { options, advance } = setup(t)
    const timeouts = []
    await assert.rejects(
        withGeminiRetry(async (_, timeout) => {
            timeouts.push(timeout)
            advance(timeout)
            throw { status: 503 }
        }, options),
        { status: 503 },
    )
    assert.deepEqual(timeouts, [45000, 45000, 45000, 15000])
})

test("healthy fallback runs immediately and exhausted background attempts cover all models", async (t) => {
    const { options, waits, advance } = setup(t, "a,b,c")
    const calls = []
    assert.equal(
        await withGeminiRetry(
            async (model) => {
                calls.push(model)
                advance(30000)
                if (model !== "c") throw { status: 503 }
                return "ok"
            },
            { ...options, maxAttempts: 3 },
        ),
        "ok",
    )
    assert.deepEqual(calls, ["a", "b", "c"])
    assert.deepEqual(waits, [])
})
test("retired models fall through and all-retired configuration errors remain visible", async (t) => {
    const { options } = setup(t)
    const calls = []
    assert.equal(
        await withGeminiRetry(async (model) => {
            calls.push(model)
            if (model === "a") throw { status: 404 }
            return "ok"
        }, options),
        "ok",
    )
    assert.deepEqual(calls, ["a", "b"])
    await assert.rejects(
        withGeminiRetry(async () => {
            throw { status: 404 }
        }, options),
        { status: 404 },
    )
})
test("Google RetryInfo cooldown is honored without delaying a healthy alternative", async (t) => {
    const { options, waits } = setup(t)
    assert.equal(
        await withGeminiRetry(async (model) => {
            if (model === "a")
                throw {
                    status: 429,
                    message: JSON.stringify({
                        error: {
                            details: [
                                { "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "300s" },
                            ],
                        },
                    }),
                }
            return "ok"
        }, options),
        "ok",
    )
    assert.deepEqual(waits, [])
})
