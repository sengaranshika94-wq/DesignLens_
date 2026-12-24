const test = require("node:test")
const assert = require("node:assert/strict")
const { randomBytes } = require("node:crypto")
const { once } = require("node:events")
const { workerApp } = require("../src/workerApp")
const { remoteQueue, mediaType } = require("../src/services/remoteCapture")
const { CaptureError } = require("../src/services/publicPage")

const token = randomBytes(32).toString("hex")

async function serve(t, captureWebsite) {
    const server = workerApp({ captureWebsite }, token).listen(0, "127.0.0.1")
    await once(server, "listening")
    t.after(() => {
        server.close()
        server.closeAllConnections()
    })
    return "http://127.0.0.1:" + server.address().port
}

test("worker rejects missing or wrong credentials before any dispatch", async (t) => {
    let calls = 0
    const address = await serve(t, () => calls++)
    assert.equal((await fetch(address + "/health")).status, 200)
    assert.equal((await fetch(address + "/capture", { method: "POST" })).status, 401)
    const client = remoteQueue(address, randomBytes(32).toString("hex"))
    await assert.rejects(client.captureWebsite("example.com"), { status: 503 })
    assert.equal(calls, 0)
    assert.throws(() => remoteQueue(address, "short"))
    assert.throws(() => remoteQueue("http://example.com", token))
    assert.throws(() => remoteQueue("https://user@example.com", token))
})

test("remote queue streams progress, retry screenshots and raw previews with matching identity", async (t) => {
    const original = randomBytes(180000)
    const preview = randomBytes(91000)
    const address = await serve(t, async (url, device, verifyOnly, progress, screenshot) => {
        assert.equal(device, "mobile")
        assert.equal(url, "example.com")
        assert.equal(verifyOnly, false)
        progress("queued", 2)
        progress("loading", 0, 721)
        screenshot(Buffer.from("old"))
        screenshot(original)
        return { buffer: original, elements: [{ label: "Δ" }], fixImages: { 1: preview } }
    })
    const stages = [],
        images = []
    const result = await remoteQueue(address, token).captureWebsite(
        "example.com",
        "mobile",
        false,
        (...args) => stages.push(args),
        (image) => images.push(image),
    )
    assert.deepEqual(stages, [
        ["queued", 2, undefined],
        ["loading", 0, 721],
    ])
    assert.equal(images[0].toString(), "old")
    assert.equal(images[1], result.buffer)
    assert.deepEqual(result.buffer, original)
    assert.deepEqual(result.fixImages[1], preview)
    assert.equal(result.elements[0].label, "Δ")
})

test("verification stays synchronous and queue failures do not start a local browser", async (t) => {
    const address = await serve(t, async (_url, _device, verifyOnly, progress) => {
        assert.equal(progress, undefined)
        if (!verifyOnly) throw new CaptureError("Queue is full", 429)
        return { elements: [], targetKeys: [], finalAddress: "https://example.com/" }
    })
    const client = remoteQueue(address, token)
    const result = await client.captureWebsite("example.com", "desktop", true)
    assert.equal(result.buffer, undefined)
    assert.equal(result.finalAddress, "https://example.com/")
    await assert.rejects(client.captureWebsite("example.com"), { status: 429, message: "Queue is full" })
    await assert.rejects(client.captureWebsite("http://localhost"), { status: 400 })
    client.stop()
    await assert.rejects(client.captureWebsite("example.com"), { status: 503 })
})

test("interrupted or oversized image frames fail without saving a partial capture", async (t) => {
    const http = require("node:http")
    let bytes = 300
    const server = http
        .createServer((_req, res) => {
            res.setHeader("Content-Type", mediaType)
            res.end(JSON.stringify({ type: "screenshot", bytes }) + "\npartial")
        })
        .listen(0, "127.0.0.1")
    await once(server, "listening")
    t.after(() => server.close())
    const client = remoteQueue("http://127.0.0.1:" + server.address().port, token)
    await assert.rejects(client.captureWebsite("example.com"), { status: 503 })
    bytes = 12 * 1024 * 1024
    await assert.rejects(client.captureWebsite("example.com"), { status: 503 })
})
