const { test } = require("node:test")
const assert = require("node:assert/strict")
const { identities, pageKey, evidence, evaluate } = require("../src/services/verification")

const make = (label, metrics) => ({ tag: "a", label, x: 10, y: 20, w: 4, h: 2, metrics })
const originalText = make("Read more", { font: 10 })
const original = { captureElements: [originalText], targetKeys: ["stable"] }
const issue = { rule: "font", element: { tag: "a", label: "Read more" }, position: { x: 10, y: 20 } }
const fixed = { elements: [make("Read more", { font: 14 })], targetKeys: ["stable"] }

test("page identity separates owners, paths and query strings", () => {
    const key = pageKey("a", "https://site.org/?v=1")
    assert.notEqual(pageKey("b", "https://site.org/?v=1"), key)
    assert.notEqual(pageKey("a", "https://site.org/?v=2"), key)
    assert.notEqual(pageKey("a", "https://site.org/about?v=1"), key)
})

test("duplicate labels require distinguishing evidence before sampling", () => {
    const elements = [{ index: 0 }]
    assert.deepEqual(identities([originalText, originalText], elements), [null])
    assert.ok(identities([{ ...originalText, identity: "id-1" }, originalText], elements)[0])
    assert.deepEqual(identities([{ ...originalText, label: "x".repeat(72) }], elements), [null])
})

test("a pass requires fresh evidence, a unique target and a complete capture", () => {
    assert.equal(evidence(issue, original, fixed).outcome, "passed")
    for (const current of [
        { elements: [] },
        { ...fixed, targetKeys: [null] },
        { ...fixed, truncated: true },
        { ...fixed, elements: [make("Read more", {})] },
        { ...fixed, targetKeys: ["stable", "stable"] },
    ]) {
        assert.equal(evidence(issue, original, current).outcome, "uncertain")
    }
    assert.equal(
        evidence(issue, original, {
            ...fixed,
            elements: [...fixed.elements, make("Other text", { font: 11 })],
        }).outcome,
        "failed",
    )
})

test("contrast needs confirmed foreground and background colors", () => {
    const contrast = { ...issue, rule: "contrast" }
    const metrics = { font: 15, color: [12, 12, 12], background: [255, 255, 255] }
    const current = { ...fixed, elements: [make("Read more", metrics)] }
    assert.equal(evidence(contrast, original, current).outcome, "uncertain")
    metrics.confirmed = true
    assert.equal(evidence(contrast, original, current).outcome, "passed")
})

test("control measurements need the same adjacent pair", () => {
    const row = (left, top) => ({ group: 1, left, top, width: 20, height: 20 })
    const left = make("Previous", row(0, 0))
    const before = { captureElements: [left, make("Read more", row(22, 5))], targetKeys: ["left", "stable"] }
    const after = { elements: [left, make("Read more", row(32, 0))], targetKeys: ["left", "stable"] }
    for (const rule of ["gap", "alignment"]) {
        assert.equal(evidence({ ...issue, rule }, before, after).outcome, "passed")
        assert.equal(
            evidence({ ...issue, rule }, before, { ...after, targetKeys: ["other", "stable"] }).outcome,
            "uncertain",
        )
    }
})

test("automatic checks reopen regressions, leave unconfirmed checks ready and skip manual findings", () => {
    const report = {
        issues: [issue, issue, {}, issue],
        tracking: {
            0: { status: "verified" },
            1: { status: "ignored" },
            2: { status: "ready" },
            3: { status: "ready" },
        },
    }
    const result = evaluate(report, original, { elements: [originalText] })
    assert.deepEqual(Object.keys(result), ["0", "3"])
    assert.equal(result[0].status, "in_progress")
    assert.equal(result[0].verification.regression, true)
    assert.equal(evaluate(report, original, { elements: [] })[0].status, "ready")
    assert.equal(evaluate(report, original, fixed)[3].status, "verified")
})
