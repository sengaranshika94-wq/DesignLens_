const { createHash } = require("node:crypto")
const { checks, contrast } = require("./cssAudit")
const hash = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex")
const pageKey = (owner, url) => hash([String(owner), url])
const supported = new Set(["font", "contrast", "gap", "alignment"])

// Identify targets before sampling. A repeated label alone cannot prove identity.
function identities(raw, elements) {
    const keys = raw.map((e) => {
        if (!e?.label || typeof e.label !== "string" || e.label.length >= 72) return null
        return hash([e.tag, e.label, e.identity || ""])
    })
    const seen = new Set(),
        duplicates = new Set()
    for (const key of keys) {
        if (seen.has(key)) duplicates.add(key)
        seen.add(key)
    }
    return elements.map((e) => (duplicates.has(keys[e.index]) ? null : keys[e.index] || null))
}
function neighbor(elements, target) {
    if (!target.metrics?.group) return null
    const row = elements
        .filter((e) => e.metrics?.group === target.metrics.group && ["a", "button", "input"].includes(e.tag))
        .sort((a, b) => a.metrics.left - b.metrics.left)
    return row[row.indexOf(target) - 1]
}
function evidence(issue, original, current, failures = checks(current.elements)) {
    const uncertain = (message) => ({ outcome: "uncertain", message })
    const match = failures.find((item) => item.rule === issue.rule)
    if (match) return { outcome: "failed", message: "Still detected on this page. " + match.measurement }
    if (!supported.has(issue.rule) || current.truncated)
        return uncertain("This capture cannot establish a pass. Review the page manually.")
    const old = original.captureElements || [],
        fresh = current.elements
    const candidates = old.filter(
        (e) =>
            e.tag === issue.element?.tag &&
            e.label === issue.element?.label &&
            e.x === issue.position?.x &&
            e.y === issue.position?.y,
    )
    if (candidates.length !== 1) return uncertain("The original target could not be identified.")
    const prior = candidates[0]
    const find = (e) => {
        const key = original.targetKeys?.[old.indexOf(e)]
        if (!key || !current.targetKeys) return null
        const index = current.targetKeys.indexOf(key)
        return index !== -1 && index === current.targetKeys.lastIndexOf(key) ? fresh[index] : null
    }
    const now = find(prior)
    const m = now?.metrics
    if (!m) return uncertain("The original target is missing or ambiguous.")
    const pass = (message) => ({ outcome: "passed", message })
    if (issue.rule === "font" && m.font >= 12)
        return pass("Font size " + m.font + " px meets the 12 px minimum.")
    if (issue.rule === "contrast" && m.confirmed && m.color && m.background && m.font > 0) {
        const ratio = contrast(m.color, m.background)
        const minimum = m.font >= 24 || (m.weight >= 700 && m.font >= 56 / 3) ? 3 : 4.5
        if (ratio >= minimum)
            return pass("Contrast " + ratio.toFixed(2) + ":1 meets the " + minimum + ":1 target.")
    }
    if (["gap", "alignment"].includes(issue.rule)) {
        const previous = neighbor(old, prior)
        const left = neighbor(fresh, now)
        if (!previous || !left || find(previous) !== left)
            return uncertain("The original pair of controls could not be matched.")
        const a = left.metrics
        const gap = +(m.left - a.left - a.width).toFixed(1)
        const offset = +Math.abs(a.top + a.height / 2 - m.top - m.height / 2).toFixed(1)
        if (gap >= 0 && offset < Math.min(a.height, m.height) / 2) {
            if (issue.rule === "gap" && gap >= 8)
                return pass("Horizontal gap " + gap + " px meets the 8 px minimum.")
            if (issue.rule === "alignment" && offset < 4)
                return pass("Center offset " + offset + " px is below 4 px.")
        }
    }
    return uncertain("Fresh measurements were insufficient to verify the fix.")
}

function evaluate(report, original, current, at = new Date()) {
    const failures = checks(current.elements)
    const changes = {}
    for (const [index, entry] of Object.entries(report.tracking || {})) {
        if (!["ready", "verified"].includes(entry.status) || !supported.has(report.issues[index]?.rule))
            continue
        const result = evidence(report.issues[index], original, current, failures)
        const status = { passed: "verified", failed: "in_progress", uncertain: "ready" }[result.outcome]
        changes[index] = {
            status,
            updatedAt: at,
            verification: {
                ...result,
                checkedAt: at,
                regression: entry.status === "verified" && result.outcome === "failed",
            },
        }
    }
    return changes
}
module.exports = { identities, pageKey, supported, evidence, evaluate }
