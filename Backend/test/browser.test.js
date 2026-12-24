const test = require("node:test")
const assert = require("node:assert/strict")
const { resolveHost } = require("../src/services/publicPage")

test("refused DNS uses checked system IPv4 addresses and rejects mixed private answers", async () => {
    const refused = async () => { throw Object.assign(new Error(), { code: "ECONNREFUSED" }) }
    const records = [{ address: "93.184.216.34" }]
    const resolver = {
        resolve4: refused,
        resolve6: refused,
        lookup: async (host, options) => {
            assert.equal(host, "example.com")
            assert.deepEqual(options, { family: 4, all: true })
            return records
        },
    }
    assert.equal(await resolveHost("example.com", resolver), records[0].address)
    records.push({ address: "127.0.0.1" })
    await assert.rejects(resolveHost("example.com", resolver), /public website/)
})

test("browser launch failures return a service error without leaking internal paths", async t => {
    const reader = require("../src/services/publicPage")
    t.mock.method(reader, "createReader", () => async () => ({
        url: new URL("https://example.com"),
        response: { status: 200, headers: { "content-type": "text/html" } },
    }))
    t.mock.method(require("../src/services/siteAudit"), "warmUp", () => {})
    const launch = t.mock.method(require("playwright").chromium, "launch", async options => {
        assert.equal(options.chromiumSandbox, true)
        if (launch.mock.callCount() === 0) throw new Error("Timeout launching browser")
        throw new Error("Executable doesn't exist at /private/path")
    })
    const { captureWebsite } = require("../src/services/browserRender")
    await assert.rejects(captureWebsite("https://example.com"), error =>
        error.status === 503 && error.message.includes("capture browser") && !error.message.includes("/private"))
    assert.equal(launch.mock.callCount(), 2)
})

test("hosted capture avoids a second browser unless explicitly enabled", () => {
    const { useLighthouse } = require("../src/services/siteAudit")
    assert.equal(useLighthouse({}), true)
    assert.equal(useLighthouse({ RENDER: "true" }), false)
    assert.equal(useLighthouse({ RENDER: "true", ENABLE_LIGHTHOUSE: "true" }), true)
})

test("fix preview retries a stale frame and restores the original styles", async () => {
    const { renderFixes } = require("../src/services/fixStudio")
    const original = Buffer.from("before"), changed = Buffer.from("after")
    const frames = [original, changed]
    const page = {
        screenshot: async () => frames.shift(),
        waitForTimeout: async () => {},
    }
    const styles = new Map()
    const node = {
        isConnected: true,
        getAttribute: () => null,
        removeAttribute: () => styles.clear(),
        style: { setProperty: (key, value) => styles.set(key, value) },
        getBoundingClientRect() {
            assert.equal(styles.get("transition"), "none")
            assert.equal(styles.get("font-size"), "14px")
            return { left: 10, top: 10, width: 20, height: 20 }
        },
    }
    const entries = {
        evaluateHandle(fn, args) {
            const result = fn([{ node }], args)
            return { evaluate: callback => callback(result), dispose: () => {} }
        },
    }
    const elements = [{ index: 0, label: "Small caption", tag: "p", metrics: { font: 9 }, x: 20, y: 20 }]
    const result = await renderFixes(page, entries, elements, { width: 100, height: 100 }, original, 100)
    assert.equal(result.fixImages[1], changed)
    assert.deepEqual(result.fixStudio.variants[1], [{ x: 20, y: 20 }])
    assert.equal(styles.size, 0)
})
