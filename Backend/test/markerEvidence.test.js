const test = require("node:test")
const assert = require("node:assert/strict")
process.env.GEMINI_API_KEY = "test"
const { positionIssue } = require("../src/services/ai.service")
const { cleanMetrics } = require("../src/services/cssAudit")

test("a visible single-line button label contradicts an AI overflow claim", () => {
    const target = { id: 48, tag: "button", label: "Create your space ↗", x: 73.21, y: 95.62 }
    const issue = { elementId: 48, title: "Text Overflow in Footer Button", targetText: "Create your space" }
    const visible = { ...target, metrics: cleanMetrics({ labelFits: true }) }
    assert.equal(positionIssue(issue, [visible]), null)
    assert.equal(positionIssue(issue, [target]).element.label, target.label)
    assert.equal(positionIssue({ ...issue, title: "Small touch target" }, [visible]).position.x, target.x)
})

test("a left aligned link cannot be called centered based on its container width", () => {
    const link = { id: 70, tag: "a", label: "CodeQL query writing", x: 29.34, y: 79.93,
        metrics: cleanMetrics({ labelAtLeft: true }) }
    assert.equal(positionIssue({ elementId: 70, title: "Center-aligned list items" }, [link]), null)
    const valid = positionIssue({ elementId: 70, title: "Small icon" }, [link])
    assert.deepEqual(valid.position, { x: 29.34, y: 79.93 })
})
