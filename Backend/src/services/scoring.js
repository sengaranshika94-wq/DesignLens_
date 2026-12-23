const { createHash } = require("node:crypto")
const { checks } = require("./cssAudit")

// Include all model inputs and the account. A report is reusable only while retained.
function feedbackKey(design, image) {
    return createHash("sha256")
        .update(
            JSON.stringify([
                "feedback-v1",
                String(design.user),
                design.sourceHost,
                design.device,
                design.truncated,
                design.captureElements || [],
            ]),
        )
        .update(image)
        .digest("hex")
}

const categories = ["visualDesign", "ux", "accessibility", "typography", "layout", "consistency"]
function score(design, issues) {
    const points = Object.fromEntries(categories.map((k) => [k, 100]))
    const measured = design.captureElements?.some((e) => e.metrics?.font > 0)
    if (measured) {
        // Deduct once per check. Repeated rows and dynamic feed lengths must not multiply penalties.
        const rules = new Map(checks(design.captureElements).map((i) => [i.rule, i]))
        if (rules.has("contrast")) {
            const severe = rules.get("contrast").severity === "high"
            points.accessibility -= severe ? 40 : 25
            points.visualDesign -= severe ? 20 : 12
        }
        if (rules.has("font")) {
            points.typography -= 35
            points.ux -= 15
        }
        if (rules.has("gap")) {
            points.ux -= 25
            points.layout -= 15
        }
        if (rules.has("alignment")) {
            points.consistency -= 25
            points.layout -= 15
        }
        const responsive = design.audit?.responsive
        if (responsive?.overflow > 1) points.layout -= 35
        if (design.device === "mobile" && responsive?.viewport === false) points.ux -= 25
        const violations = design.audit?.axe?.violations || []
        const other = new Set(
            violations
                .filter((v) => v.id !== "color-contrast" && ["serious", "critical"].includes(v.impact))
                .map((v) => v.id),
        )
        points.accessibility -= Math.min(35, other.size * 7)
    } else {
        // Screenshots lack CSS evidence. Each visual finding affects its category only.
        for (const issue of issues) {
            const name = String(issue.category)
                .toLowerCase()
                .replace(/[^a-z]/g, "")
            const key =
                categories.find((k) => k.toLowerCase() === name) ||
                (name === "userexperience" ? "ux" : "visualDesign")
            points[key] = Math.max(0, points[key] - ({ high: 30, medium: 18, low: 9 }[issue.severity] || 18))
        }
    }
    return {
        scoreMethod: measured ? "measured-v1" : "visual-v1",
        categoryScores: points,
        overallScore: Math.round(Object.values(points).reduce((a, b) => a + b, 0) / categories.length),
    }
}

module.exports = { score, feedbackKey }
