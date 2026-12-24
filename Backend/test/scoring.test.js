const { test } = require("node:test")
const assert = require("node:assert/strict")
const { feedbackKey, score } = require("../src/services/scoring")

const element = { tag: "a", label: "Sign in", x: 10, y: 20, w: 12, h: 3, metrics: { font: 11 } }
const design = { user: "owner", sourceHost: "example.org", device: "desktop", captureElements: [element] }
const suggestion = { severity: "high", category: "Layout" }

test("saved image identity survives CDN encoding changes without reusing changed content", () => {
    const captured = { ...design, imageDigest: "original-upload-digest" }
    const key = feedbackKey(captured, Buffer.from("original encoding"))
    assert.equal(feedbackKey(captured, Buffer.from("CDN encoding")), key)
    assert.notEqual(feedbackKey({ ...captured, imageDigest: "new-capture" }, Buffer.from("CDN encoding")), key)
    assert.notEqual(feedbackKey({ ...captured, user: "another-owner" }, Buffer.from("CDN encoding")), key)
    assert.notEqual(feedbackKey({ ...captured, captureElements: [] }, Buffer.from("CDN encoding")), key)
})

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
    assert.equal(result.categoryScores.accessibility, 86)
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

test("simulation preserves audit deductions and ignores unsupported historical scores", () => {
    const { simulator } = require("../src/services/scoring")
    const measured = { ...design, audit: { responsive: { overflow: 3 } } }
    const report = { design: measured, issues: [{ rule: "font" }, suggestion], ...score(measured, []) }
    const plan = simulator(report)
    assert.equal(plan.base.layout, 65)
    assert.deepEqual(plan.penalties, [{ typography: 35, ux: 15 }, {}])
    assert.equal(simulator({ ...report, overallScore: 1 }), null)
    assert.equal(simulator({ ...report, scoreMethod: undefined }), null)
    const issues = Array(5).fill(suggestion)
    const visual = simulator({ design: {}, issues, ...score({}, issues) })
    assert.equal(visual.penalties.length, 5)
    assert.equal(visual.penalties[0].layout, 30)
})

test("audit-only contrast counts once and old simulations remain reproducible", () => {
    const { simulator } = require("../src/services/scoring")
    const violation = { id: "color-contrast", impact: "serious" }
    const audit = { axe: { violations: [violation, violation] } }
    const current = { ...design, audit }
    const issues = [{ rule: "font" }]
    const result = score(current, [])
    assert.equal(result.categoryScores.accessibility, 93)
    assert.equal(simulator({ design: current, issues, ...result }).base.accessibility, 93)
    assert.equal(simulator({ design: current, issues, ...score(design, []) }).base.accessibility, 100)
    const lowContrast = { ...element, metrics: {
        confirmed: true, color: [210, 210, 210], background: [255, 255, 255], font: 16, weight: 400,
    } }
    const both = score({ ...current, captureElements: [lowContrast] }, [])
    assert.equal(both.categoryScores.accessibility, 60)
})
