const sharp = require("sharp")

function rgb(value) {
    const parts = typeof value === "string" && /^rgb\((\d{1,3}), (\d{1,3}), (\d{1,3})\)$/.exec(value)
    if (!parts) return
    const channels = parts.slice(1).map(Number)
    return channels.every((n) => n <= 255) ? channels : undefined
}

function cleanMetrics(input) {
    const result = {}
    for (const key of ["font", "weight", "line", "group", "left", "top", "width", "height"]) {
        const n = input[key]
        result[key] = Number.isFinite(n) && n >= 0 && n <= 10000 ? +n.toFixed(2) : 0
    }
    if (input.labelAtLeft === true) result.labelAtLeft = true
    if (input.labelFits === true) result.labelFits = true
    result.color = rgb(input.color)
    result.background = rgb(input.background)
    return result
}

// Reject covered text or a background that disagrees with the screenshot.
// JPEG samples are only corroboration. Ratios use the original sRGB values.
async function checkBackgrounds(buffer, elements) {
    if (!elements.some((e) => e.metrics?.color && (e.metrics.font || e.tag === "p"))) return
    const {
        data,
        info: { width, height },
    } = await sharp(buffer).removeAlpha().toColourspace("srgb").raw().toBuffer({ resolveWithObject: true })
    for (const { tag, x, y, w, h, metrics: m } of elements) {
        // Inline links can split a paragraph into multiple text runs. Use
        // line height for warning review only, never as a measured font size.
        const inlineParagraph = tag === "p" && !m?.font && m?.line > 0 && !m.background
        if (!m?.color || (!m.font && !inlineParagraph)) continue
        // For gradients, only veto speculative AI text contrast warnings when
        // each strip has a strongly contrasting backdrop and visible ink.
        // Never report a verified ratio or award points from JPEG estimates.
        const left = Math.max(0, Math.ceil(((x - w / 2) * width) / 100))
        const span = Math.min(width - left, Math.ceil((w * width) / 100))
        const darkLimit = contrast(m.color, [85, 85, 85]) >= 7 ? 85 : 45
        const dark = contrast(m.color, [darkLimit, darkLimit, darkLimit]) >= 7
        const light = contrast(m.color, [220, 220, 220]) >= 7
        const strips = !m.background && (dark || light) && span >= 24 && h * height / 100 <= (inlineParagraph ? m.line + 1 : m.font * 2)
            ? Array.from({ length: Math.ceil(span / 24) }, () => ({ total: 0, strong: 0 }))
            : null
        if (!m.background && !strips) continue
        let matches = 0,
            ink = 0,
            samples = 0
        const stride = Math.max(1, Math.ceil(Math.sqrt((w * h * width * height) / 10000 / 20000)))
        for (
            let j = Math.max(0, Math.ceil(((y - h / 2) * height) / 100));
            j < Math.min(height, ((y + h / 2) * height) / 100);
            j += stride
        ) {
            for (
                let i = Math.max(0, Math.ceil(((x - w / 2) * width) / 100));
                i < Math.min(width, ((x + w / 2) * width) / 100);
                i += stride
            ) {
                const offset = (j * width + i) * 3
                const near = (color, tolerance) =>
                    color.every((v, k) => Math.abs(v - data[offset + k]) <= tolerance)
                if (strips) {
                    const strip = strips[Math.min(strips.length - 1, Math.floor((i - left) * strips.length / span))]
                    strip.total++
                    if (dark ? Math.max(data[offset], data[offset+1], data[offset+2]) <= darkLimit
                        : Math.min(data[offset], data[offset+1], data[offset+2]) >= 220) strip.strong++
                }
                if (m.background && near(m.background, 12)) matches++
                else if (near(m.color, 30)) ink++
                samples++
            }
        }
        if (strips && ink >= Math.max(8, samples * 0.01) &&
            strips.every(s => s.total >= 10 && s.strong >= s.total * 0.65)) m.strongBackdrop = true
        if (m.background) m.confirmed = matches > samples * 0.45 && ink >= 3
    }
}

function luminance(color) {
    const channels = color
        .map((n) => n / 255)
        .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
}
function contrast(a, b) {
    const x = luminance(a),
        y = luminance(b)
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}
function hex(color) {
    return (
        "#" +
        color
            .map((n) => n.toString(16).padStart(2, "0"))
            .join("")
            .toUpperCase()
    )
}
function corrected(color, background, target) {
    const end = contrast([0, 0, 0], background) > contrast([255, 255, 255], background) ? 0 : 255
    for (let i = 1; i <= 100; i++) {
        const candidate = color.map((n) => Math.round(n + ((end - n) * i) / 100))
        if (contrast(candidate, background) >= target) return candidate
    }
}

function checks(elements) {
    const best = new Map()
    function add(rule, e, priority, fields) {
        if (best.has(rule) && best.get(rule).priority >= priority) return
        const { tag, label, x, y, w, h } = e
        best.set(rule, {
            priority,
            issue: {
                rule,
                source: rule === "contrast" ? "verified" : "review",
                confidence: rule === "contrast" ? 3 : 2,
                position: { x, y },
                element: { tag, label, w, h },
                ...fields,
            },
        })
    }
    const rows = new Map()
    for (const e of elements) {
        const m = e.metrics
        if (!m) continue
        if (e.clipped) {
            add("clipped", e, 1, {
                category: "UX",
                severity: "medium",
                title: "Partially visible control",
                description: "Part of this control falls outside the captured viewport. Check if scrolling is intentional.",
                measurement: "Clipped at the " + e.clipped + " edge",
                recommendation: "Keep controls within the viewport or provide a clear way to scroll to them.",
            })
        }
        if (m.confirmed && m.color && m.background) {
            const ratio = contrast(m.color, m.background)
            const target = m.font >= 24 || (m.weight >= 700 && m.font >= 56 / 3) ? 3 : 4.5
            if (ratio < target) {
                const next = corrected(m.color, m.background, target)
                add("contrast", e, target - ratio, {
                    category: "Accessibility",
                    severity: ratio < 3 ? "high" : "medium",
                    title: "Low text contrast",
                    description:
                        "The measured text and background colors fall below the contrast target for this text size.",
                    measurement:
                        hex(m.color) +
                        " on " +
                        hex(m.background) +
                        " · " +
                        m.font +
                        " px · " +
                        (Math.floor(ratio * 100) / 100).toFixed(2) +
                        ":1 · Target " +
                        target +
                        ":1",
                    recommendation:
                        "Try " +
                        hex(next) +
                        " for a ratio of " +
                        (Math.floor(contrast(next, m.background) * 100) / 100).toFixed(2) +
                        ":1 on this background.",
                    cssFix: "color: " + hex(next) + ";",
                })
            }
        }
        if (m.font > 0 && m.font < 12 && e.label.length >= 5) {
            add("font", e, 12 - m.font, {
                category: "Typography",
                severity: "medium",
                title: "Small text",
                description: "This text may be difficult to read at the current size.",
                measurement:
                    "Font size " + m.font + " px" + (m.line ? " · Line height " + m.line + " px" : ""),
                recommendation: "Try 14 px and check wrapping at this viewport width.",
                cssFix: "font-size: 14px; line-height: 1.4;",
            })
        }
        if (m.group && ["a", "button", "input"].includes(e.tag)) {
            if (!rows.has(m.group)) rows.set(m.group, [])
            rows.get(m.group).push(e)
        }
    }
    for (const row of rows.values()) {
        row.sort((a, b) => a.metrics.left - b.metrics.left)
        for (let i = 1; i < row.length; i++) {
            const a = row[i - 1].metrics,
                b = row[i].metrics
            const gap = +(b.left - a.left - a.width).toFixed(1)
            const offset = +Math.abs(a.top + a.height / 2 - b.top - b.height / 2).toFixed(1)
            if (offset >= Math.min(a.height, b.height) / 2 || gap < 0) continue
            if (gap < 8 && Math.min(a.height, b.height) < 32) {
                add("gap", row[i], 8 - gap, {
                    category: "UX",
                    severity: "medium",
                    title: "Closely spaced controls",
                    description: "The two neighboring controls have little horizontal separation.",
                    measurement:
                        "Horizontal gap " + gap + " px · Heights " + a.height + " and " + b.height + " px",
                    recommendation: "Try a wider gap on the parent flex row and check for wrapping.",
                    cssFix: "column-gap: 8px;",
                })
            }
            if (
                gap < 64 &&
                offset >= 4 &&
                Math.abs(a.height - b.height) <= 2 &&
                row[i - 1].tag === row[i].tag
            ) {
                add("alignment", row[i], offset, {
                    category: "Layout",
                    severity: "low",
                    title: "Uneven control alignment",
                    description: "Adjacent controls of similar height have different vertical centers.",
                    measurement: "Center offset " + offset + " px",
                    recommendation:
                        "Check whether the offset is intentional. Try centering items on the parent flex row.",
                    cssFix: "align-items: center;",
                })
            }
        }
    }
    return [...best.values()]
        .map((item) => item.issue)
        .sort((a, b) => Number(b.source === "verified") - Number(a.source === "verified"))
}

function combine(issues, elements, measured = checks(elements)) {
    const visual = []
    const patterns = {
        font: /(?:small|tiny|undersized) (?:(?:body|footer|navigation|sub[- ]?caption|caption|label|metadata) )?(?:text|font|type)|(?:small|tiny|undersized) (?:sub[- ]?)?caption|font size/i,
        gap: /spacing|crowd|cramp|gap/i,
        alignment: /align|offset/i,
    }
    for (const issue of issues) {
        const {
            source: _source,
            confidence: _confidence,
            cssFix: _cssFix,
            measurement: _measurement,
            rule: _rule,
            ...feedback
        } = issue
        const e =
            issue.element &&
            elements.find(
                (el) =>
                    el.x === issue.position.x && el.y === issue.position.y && el.tag === issue.element.tag,
            )
        const title = issue.title || ""
        if (measured.some(m => m.rule === "clipped") && /clipp|cut off|off.screen|overflow|truncat/i.test(title) &&
            (e?.clipped || /dock|icon|navigation/i.test(title))) continue
        const textContrast =
            /contrast|faint text/i.test(title) &&
            !/border|outline|icon|image|illustration|focus ring/i.test(title)
        if (textContrast && (e?.metrics?.confirmed || e?.metrics?.strongBackdrop)) continue
        const duplicate = measured.some((m) => {
            if (!patterns[m.rule]?.test(title)) return false
            if (m.rule === "font" && e?.metrics?.font > 0 && e.metrics.font < 12) return true
            return m.position.x === issue.position?.x && m.position.y === issue.position?.y
        })
        if (duplicate) continue
        visual.push({ ...feedback, source: "ai", confidence: e ? 2 : 1 })
    }
    return [...measured, ...visual]
}
module.exports = { cleanMetrics, checkBackgrounds, contrast, checks, combine }
