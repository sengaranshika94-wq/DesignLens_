const { test } = require("node:test")
const assert = require("node:assert/strict")
const sharp = require("sharp")
const { checks, contrast, combine, cleanMetrics, checkBackgrounds } = require("../src/services/cssAudit")
const white = [255, 255, 255]
const sample = {
    id: 1,
    tag: "p",
    label: "Example",
    x: 50,
    y: 50,
    w: 100,
    h: 100,
    metrics: { color: [140, 140, 140], background: white, confirmed: true, font: 16, weight: 400 },
}

test("normal and large text use different targets and the replacement passes", () => {
    assert.equal(contrast([0, 0, 0], white), 21)
    const [result] = checks([sample])
    assert.equal(result.source, "verified")
    const hex = result.cssFix.match(/#([\dA-F]{6})/)[1]
    assert.ok(
        contrast(
            hex.match(/../g).map((c) => Number.parseInt(c, 16)),
            white,
        ) >= 4.5,
    )
    for (const metrics of [{ font: 24 }, { font: 19, weight: 700 }, { confirmed: false }]) {
        assert.equal(checks([{ ...sample, metrics: { ...sample.metrics, ...metrics } }]).length, 0)
    }
})

test("reject untrusted colors and skip backgrounds that disagree with pixels", async () => {
    const metrics = cleanMetrics({
        color: "rgb(999, 0, 0)",
        background: "rgba(1, 2, 3, .4)",
        confirmed: true,
    })
    assert.equal(metrics.color, undefined)
    assert.equal(metrics.background, undefined)
    assert.equal(metrics.confirmed, undefined)
    const e = structuredClone(sample)
    for (const background of ["#fff", "#000"]) {
        const buffer = await sharp({ create: { width: 50, height: 50, channels: 3, background } })
            .composite([
                {
                    input: Buffer.from(
                        '<svg width="10" height="10"><rect width="10" height="10" fill="#8c8c8c"/></svg>',
                    ),
                },
            ])
            .png()
            .toBuffer()
        await checkBackgrounds(buffer, [e])
        assert.equal(e.metrics.confirmed, background === "#fff")
    }
})

test("font, gap and alignment are review suggestions with device-specific positions", () => {
    const button = {
        ...sample,
        tag: "button",
        metrics: { font: 11, group: 1, width: 45, height: 24, top: 20, left: 0 },
    }
    const other = { ...button, x: 78, metrics: { ...button.metrics, top: 25, left: 49 } }
    const results = checks([button, other])
    assert.deepEqual(
        results.map((r) => r.rule),
        ["font", "gap", "alignment"],
    )
    assert.ok(results.every((r) => r.source === "review" && r.confidence === 2))
    assert.equal(results[2].position.x, 78)
    assert.match(results[1].measurement, /4 px/)
})

test("AI cannot claim verified evidence or duplicate a measured contrast finding", () => {
    const ai = {
        title: "Low contrast",
        position: { x: 50, y: 50 },
        element: { tag: "p" },
        source: "verified",
        confidence: 3,
        cssFix: "unsafe",
    }
    assert.equal(combine([ai], [sample]).length, 1)
    const [visual] = combine([ai], [])
    assert.equal(visual.source, "ai")
    assert.equal(visual.confidence, 1)
    assert.equal(visual.cssFix, undefined)
    const passing = { ...sample, metrics: { ...sample.metrics, color: [0, 0, 0] } }
    assert.equal(combine([ai], [passing]).length, 0)
})

test("merge removes repeated small type but preserves unrelated border contrast", () => {
    const first = { ...sample, metrics: { font: 9 } }
    const second = { ...sample, x: 75, metrics: { font: 10 } }
    const ai = { title: "Small Body Text Size", element: { tag: "p" }, position: { x: 75, y: 50 } }
    assert.equal(combine([ai], [first, second]).length, 1)
    const border = { ...ai, title: "Low border contrast", position: { x: 50, y: 50 } }
    assert.equal(combine([border], [sample]).length, 2)
})
