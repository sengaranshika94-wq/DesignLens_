// Runs in the capture tab. Return computed styles only, never markup or form values.
function sampleStyles({ width, height }) {
    const rows = []
    const nodes = document.querySelectorAll("body,body *")
    for (let i = 0; i < Math.min(nodes.length, 8000) && rows.length < 1500; i++) {
        const node = nodes[i]
        const box = node.getBoundingClientRect()
        if (
            !box.width ||
            !box.height ||
            box.top >= height ||
            box.bottom <= 0 ||
            box.left >= width ||
            box.right <= 0
        )
            continue
        if (!node.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
        const s = getComputedStyle(node)
        const button = node.matches('button,[role="button"],input[type="button"],input[type="submit"]')
        const text =
            button ||
            node.matches("input,textarea,select") ||
            Array.from(node.childNodes).some((c) => c.nodeType === 3 && c.textContent.trim())
        rows.push({
            color: text ? s.color : null,
            background: s.backgroundColor,
            family: text ? s.fontFamily.slice(0, 100) : null,
            size: text ? s.fontSize : null,
            weight: text ? s.fontWeight : null,
            line: text ? s.lineHeight : null,
            space: [
                s.marginTop,
                s.marginRight,
                s.marginBottom,
                s.marginLeft,
                s.paddingTop,
                s.paddingRight,
                s.paddingBottom,
                s.paddingLeft,
                s.rowGap,
                s.columnGap,
            ],
            radius: s.borderTopLeftRadius,
            shadow: s.boxShadow.slice(0, 200),
            button,
            padding: button ? s.padding : null,
        })
    }
    return rows
}

const px = (v) =>
    typeof v === "string" && /^\d{1,4}(\.\d{1,4})?px$/.test(v) && parseFloat(v) > 0
        ? +parseFloat(v).toFixed(2) + "px"
        : null
function color(v) {
    const rgb =
        typeof v === "string" && /^rgba?\((\d{1,3}), (\d{1,3}), (\d{1,3})(?:, (0(?:\.\d+)?|1))?\)$/.exec(v)
    if (!rgb || rgb[4] === "0") return null
    const channels = rgb.slice(1, 4).map(Number)
    if (channels.some((n) => n > 255)) return null
    if (rgb[4] && rgb[4] !== "1") channels.push(Math.round(Number(rgb[4]) * 255))
    return (
        "#" +
        channels
            .map((n) => n.toString(16).padStart(2, "0"))
            .join("")
            .toUpperCase()
    )
}
function extract(rows) {
    if (!Array.isArray(rows)) return null
    const groups = Object.fromEntries(
        [
            "colors",
            "fontFamily",
            "fontSize",
            "fontWeight",
            "lineHeight",
            "spacing",
            "borderRadius",
            "boxShadow",
            "buttons",
        ].map((name) => [name, new Map()]),
    )
    const add = (group, value) => {
        if (!value) return
        const key = JSON.stringify(value)
        if (!group.has(key)) group.set(key, { value, count: 0 })
        group.get(key).count++
    }
    let sampled = 0
    for (const row of rows.slice(0, 1500)) {
        if (!row || typeof row !== "object") continue
        sampled++
        const ink = color(row.color),
            bg = color(row.background)
        add(groups.colors, ink)
        add(groups.colors, bg)
        const family =
            typeof row.family === "string" && /^[\p{L}\p{N} ,"'-]{1,100}$/u.test(row.family)
                ? row.family
                : null
        add(groups.fontFamily, family)
        add(groups.fontSize, px(row.size))
        add(
            groups.fontWeight,
            typeof row.weight === "string" && /^\d{1,4}$/.test(row.weight) ? row.weight : null,
        )
        add(groups.lineHeight, px(row.line))
        if (Array.isArray(row.space))
            for (const space of row.space.slice(0, 10)) add(groups.spacing, px(space))
        add(groups.borderRadius, px(row.radius))
        if (
            typeof row.shadow === "string" &&
            row.shadow.length < 200 &&
            /^(?:rgba?|[0-9])[\d.,() pxrgbainset%-]+$/.test(row.shadow)
        )
            add(groups.boxShadow, row.shadow)
        if (row.button === true && ink) {
            const padding =
                typeof row.padding === "string" && /^\d[\d. px]{1,60}$/.test(row.padding) ? row.padding : null
            add(groups.buttons, {
                color: ink,
                backgroundColor: bg || "transparent",
                fontSize: px(row.size),
                borderRadius: px(row.radius) || "0px",
                padding,
            })
        }
    }
    const tokens = {}
    for (const [key, group] of Object.entries(groups)) {
        tokens[key] = [...group.values()]
            .sort((a, b) => b.count - a.count)
            .slice(0, key === "colors" ? 24 : 12)
    }
    const notes = []
    for (const key of ["fontSize", "spacing", "borderRadius"]) {
        const values = tokens[key].map((item) => parseFloat(item.value)).sort((a, b) => a - b)
        const i = values.findIndex((v, i) => i > 0 && v - values[i - 1] <= 1)
        if (i > 0)
            notes.push(
                "Review similar " +
                    { fontSize: "font sizes", spacing: "spacing values", borderRadius: "corner radii" }[key] +
                    " (" +
                    values[i - 1] +
                    "px and " +
                    values[i] +
                    "px).",
            )
    }
    if (groups.fontFamily.size > 3)
        notes.push("Review the " + groups.fontFamily.size + " different font stacks for consistency.")
    if (groups.buttons.size > 3)
        notes.push("Check whether all " + groups.buttons.size + " button styles are intentional.")
    return { sampled, tokens, notes }
}
module.exports = { sampleStyles, extract }
