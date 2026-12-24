const assert = require("node:assert/strict")
const sharp = require("sharp")
const { remoteQueue } = require("../src/services/remoteCapture")

async function main() {
    const queue = remoteQueue(process.env.CAPTURE_WORKER_URL, process.env.CAPTURE_WORKER_TOKEN)
    const portfolio = "www.shivammer.me"
    async function check(host) {
        const started = Date.now()
        let original, waitMs
        const snapshot = await queue.captureWebsite(
            "https://" + host + "/",
            "desktop",
            false,
            (_stage, _position, wait) => {
                waitMs = wait ?? waitMs
            },
            (image) => {
                original = image
            },
        )
        assert.equal(snapshot.buffer, original)
        assert.ok(snapshot.elements.length)
        assert.equal(snapshot.elements.length, snapshot.targetKeys.length)
        const expected = host === "lenis.darkroom.engineering" ? [host, "lenis.dev"] : [host]
        assert.ok(expected.includes(snapshot.sourceHost), "Unexpected destination " + snapshot.sourceHost)
        const { width, height } = await sharp(original).metadata()
        assert.equal(width, 1440)
        assert.ok(height >= 900 && height <= 7200)
        for (const preview of Object.values(snapshot.fixImages || {})) {
            assert.equal((await sharp(preview).metadata()).width, width)
        }
        console.log(snapshot.sourceHost, {
            width,
            height,
            waitMs,
            elapsedMs: Date.now() - started,
            elements: snapshot.elements.length,
            previews: Object.keys(snapshot.fixImages || {}).length,
        })
    }
    for (const pair of [
        [portfolio, "gsap.com"],
        ["motion.dev", "lenis.darkroom.engineering"],
    ]) {
        const results = await Promise.allSettled(pair.map(check))
        for (const result of results) {
            if (result.status === "rejected") {
                console.error(result.reason.message)
                process.exitCode = 1
            }
        }
    }
    const verification = await queue.captureWebsite("https://" + portfolio + "/", "mobile", true)
    assert.ok(verification.elements.length && !verification.buffer)
    console.log("Mobile verification passed")
}

main().catch((error) => {
    console.error(error.message)
    process.exitCode = 1
})
