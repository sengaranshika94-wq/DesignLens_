const test = require("node:test")
const assert = require("node:assert/strict")
process.env.IMAGEKIT_PVT_KEY = "test"
process.env.LOG_LEVEL = "silent"

test("a capture that fails after starting the upload removes its own file", async t => {
    const kit = require("../src/config/imagekit")
    const capture = require("../src/services/capture")
    const removed = []
    let uploading = false
    t.mock.method(kit.files, "upload", async () => {
        uploading = true
        return { url: "https://example.com/test.jpg", fileId: "test-only" }
    })
    t.mock.method(kit.files, "delete", async id => removed.push(id))
    t.mock.method(capture, "captureWebsite", async (_url, _device, _verify, _progress, onScreenshot) => {
        onScreenshot(Buffer.from("original"))
        assert.ok(uploading)
        throw new Error("browser closed")
    })
    const { captureDesign } = require("../src/controllers/designController")
    const req = { body: { url: "example.com" }, user: { id: "test" } }
    await assert.rejects(captureDesign(req, { status() { return this } }), /browser closed/)
    assert.deepEqual(removed, ["test-only"])
})
