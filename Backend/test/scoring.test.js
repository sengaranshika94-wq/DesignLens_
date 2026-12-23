const { test } = require("node:test")
const assert = require("node:assert/strict")
const { feedbackKey, score } = require("../src/services/scoring")

const element = { tag: "a", label: "Sign in", x: 10, y: 20, w: 12, h: 3, metrics: { font: 11 } }
const design = { user: "owner", sourceHost: "example.org", device: "desktop", captureElements: [element] }
const suggestion = { severity: "high", category: "Layout" }

test("fresh content and different model suggestions cannot change unchanged measured scores", () => {
    const first = score(design, [])
    const changed = { ...design, captureElements: [{ ...element, label: "Log in" }, element] }
    assert.deepEqual(score(changed, [suggestion, suggestion]), first)
    assert.equal(first.scoreMethod, "measured-v1")
    assert.equal(first.overallScore, 92)
    assert.equal(first.categoryScores.typography, 65)
    assert.equal(
        score({ ...design, captureElements: [{ ...element, metrics: { font: 16 } }] }, []).categoryScores
            .typography,
        100,
    )
})

test("viewport and distinct serious violations deduct once and ignore performance noise", () => {
    const violation = { impact: "serious", id: "label" }
    const audit = {
        responsive: { overflow: 14, viewport: false },
        axe: { violations: [violation, violation, { id: "color-contrast", impact: "critical" }] },
    }
    const result = score({ ...design, device: "mobile", audit }, [])
    assert.equal(result.categoryScores.accessibility, 93)
    assert.equal(result.categoryScores.layout, 65)
    assert.equal(result.categoryScores.ux, 60)
    assert.deepEqual(
        score({ ...design, device: "mobile", audit: { ...audit, lab: { scores: { performance: 10 } } } }, []),
        result,
    )
})

test("visual scores use bounded fixed penalties regardless of order", () => {
    const items = [
        suggestion,
        { severity: "low", category: "UX" },
        { severity: "medium", category: "Visual Design" },
    ]
    const result = score({}, items)
    assert.deepEqual(score({}, items.reverse()), result)
    assert.equal(result.categoryScores.visualDesign, 82)
    assert.equal(result.categoryScores.ux, 91)
    assert.equal(result.categoryScores.layout, 70)
    assert.equal(score({}, Array(10).fill(suggestion)).categoryScores.layout, 0)
})

test("feedback identity isolates accounts, devices, targets and changed pixels", () => {
    const img = Buffer.from("image")
    const key = feedbackKey(design, img)
    assert.equal(key, feedbackKey({ ...design, title: "Copy", _id: "another" }, img))
    for (const change of [
        { user: "other" },
        { device: "mobile" },
        { sourceHost: "other.org" },
        { captureElements: [{ ...element, x: 11 }] },
    ]) {
        assert.notEqual(feedbackKey({ ...design, ...change }, img), key)
    }
    assert.notEqual(feedbackKey(design, Buffer.from("changed")), key)
})
