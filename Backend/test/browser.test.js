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
    t.mock.method(require("playwright").chromium, "launch", async options => {
        assert.equal(options.chromiumSandbox, true)
        throw new Error("Executable doesn't exist at /private/path")
    })
    const { captureWebsite } = require("../src/services/capture")
    await assert.rejects(captureWebsite("https://example.com"), error =>
        error.status === 503 && error.message.includes("capture browser") && !error.message.includes("/private"))
})

test("hosted capture avoids a second browser unless explicitly enabled", () => {
    const { useLighthouse } = require("../src/services/siteAudit")
    assert.equal(useLighthouse({}), true)
    assert.equal(useLighthouse({ RENDER: "true" }), false)
    assert.equal(useLighthouse({ RENDER: "true", ENABLE_LIGHTHOUSE: "true" }), true)
})
