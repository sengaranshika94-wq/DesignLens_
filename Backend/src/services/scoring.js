const { createHash } = require("node:crypto")
const { checks } = require("./cssAudit")

// Include all model inputs and the account. A report is reusable only while retained.
function feedbackKey(design, image) {
    return createHash("sha256")
        .update(
            JSON.stringify([
                design.imageDigest ? "feedback-v4" : "feedback-v3",
                String(design.user),
                design.sourceHost,
                design.device,
                design.truncated,
                design.captureElements || [],
            ]),
        )
        // The capture handoff and the image CDN can encode the same saved image differently.
        // Use the digest recorded at upload so retries retain the original image identity.
        .update(design.imageDigest || image)
        .digest("hex")
}

const categories = ["visualDesign", "ux", "accessibility", "typography", "layout", "consistency"]
function penalty(issue, measured) {
    if (measured) {
        switch (issue.rule) {
            case "contrast":
                return issue.severity === "high"
                    ? { accessibility: 40, visualDesign: 20 }
                    : { accessibility: 25, visualDesign: 12 }
            case "font":
                return { typography: 35, ux: 15 }
            case "clipped":
                return { ux: 20 }
            case "gap":
                return { ux: 25, layout: 15 }
            case "alignment":
                return { consistency: 25, layout: 15 }
            default:
                return {}
        }
    }
    const name = String(issue.category)
        .toLowerCase()
        .replace(/[^a-z]/g, "")
    const key =
        categories.find((k) => k.toLowerCase() === name) ||
        (name === "userexperience" ? "ux" : "visualDesign")
    return { [key]: issue.severity === "high" ? 30 : issue.severity === "low" ? 9 : 18 }
}

function rubric(design, issues, measured, legacyContrast = false) {
    const base = Object.fromEntries(categories.map((k) => [k, 100]))
    if (measured) {
        const responsive = design.audit?.responsive
        if (responsive?.overflow > 1) base.layout -= 35
        if (design.device === "mobile" && responsive?.viewport === false) base.ux -= 25
        const violations = design.audit?.axe?.violations || []
        // The audit can see text outside the sampled DOM elements. Only skip
        // its contrast deduction when the more specific CSS penalty applies.
        const contrastCovered = legacyContrast || issues.some(issue => issue.rule === "contrast")
        const other = new Set(
            violations
                .filter((v) => (!contrastCovered || v.id !== "color-contrast") && ["serious", "critical"].includes(v.impact))
                .map((v) => v.id),
        )
        base.accessibility -= Math.min(35, other.size * 7)
    }
    const seen = new Set()
    const penalties = issues.map((issue) => {
        if (measured && seen.has(issue.rule)) return {}
        seen.add(issue.rule)
        return penalty(issue, measured)
    })
    return { base, penalties }
}

function calculate({ base, penalties }) {
    const points = { ...base }
    for (const item of penalties)
        for (const [key, cost] of Object.entries(item)) points[key] = Math.max(0, points[key] - cost)
    return {
        categoryScores: points,
        overallScore: Math.round(Object.values(points).reduce((a, b) => a + b, 0) / categories.length),
    }
}

function score(design, issues) {
    const measured = design.captureElements?.some((e) => e.metrics?.font > 0)
    return {
        scoreMethod: measured ? "measured-v1" : "visual-v1",
        ...calculate(rubric(design, measured ? checks(design.captureElements) : issues, measured)),
    }
}

// Reconstruct the saved rubric only if it reproduces every original score.
function simulator(report) {
    if (!["measured-v1", "visual-v1"].includes(report.scoreMethod)) return null
    const basis = rubric(report.design, report.issues, report.scoreMethod === "measured-v1")
    const actual = calculate(basis)
    if (
        actual.overallScore !== report.overallScore ||
        categories.some((k) => actual.categoryScores[k] !== report.categoryScores?.[k])
    ) {
        if (report.scoreMethod !== "measured-v1") return null
        // Preserve the simulator for reports saved before the audit fallback.
        const legacy = rubric(report.design, report.issues, true, true)
        const original = calculate(legacy)
        if (original.overallScore !== report.overallScore ||
            categories.some(k => original.categoryScores[k] !== report.categoryScores?.[k])) return null
        return legacy
    }
    return basis
}

module.exports = { score, feedbackKey, simulator }
