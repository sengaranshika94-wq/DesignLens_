const sharp = require("sharp")
const { checks } = require("./cssAudit")
const { failure } = require("../config/log")

function plan(elements) {
    const actions = []
    for (const issue of checks(elements)) {
        if (issue.rule === "clipped") continue
        const e = elements.find(
            (item) =>
                item.x === issue.position.x &&
                item.y === issue.position.y &&
                item.tag === issue.element.tag &&
                item.label === issue.element.label,
        )
        if (!e) continue
        actions.push({
            index: e.index,
            rule: issue.rule,
            title: issue.title,
            label: e.label,
            position: issue.position,
            measurement: issue.measurement,
            css: issue.cssFix,
            tip: issue.recommendation,
        })
    }
    // Sites with no failed checks can still explore a type change without inventing an issue.
    if (!actions.length) {
        const e = elements
            .filter((e) => e.metrics?.font >= 12 && e.metrics.font < 18 && e.label.length >= 4)
            .sort((a, b) => a.metrics.font - b.metrics.font)[0]
        if (e)
            actions.push({
                index: e.index,
                rule: "explore",
                title: "Try larger text",
                label: e.label,
                position: { x: e.x, y: e.y },
                measurement: e.metrics.font + " px",
                css: "font-size: " + Math.ceil(e.metrics.font + 2) + "px; line-height: 1.4;",
                tip: "Optional typography experiment. This is not a failed check.",
            })
    }
    return actions
}

// Operate on the original element handles. Only server-defined declarations are applied.
function applyChanges(entries, { actions, mask, width, height }) {
    const changed = []
    if (actions.some(({ index }) => !entries[index]?.node?.isConnected)) return null
    const positions = []
    for (const [i, action] of actions.entries()) {
        if (!(mask & (1 << i))) continue
        const node = entries[action.index]?.node
        if (!node?.isConnected) return { changed }
        const target = ["gap", "alignment"].includes(action.rule) ? node.parentElement : node
        if (!target) return { changed }
        if (!changed.some((item) => item.target === target))
            changed.push({ target, style: target.getAttribute("style") })
        // Read final geometry immediately, even on sites with transition: all.
        target.style.setProperty("transition", "none", "important")
        for (const declaration of action.css.split(";")) {
            const [key, value] = declaration.split(":")
            if (value) target.style.setProperty(key.trim(), value.trim(), "important")
        }
    }
    for (const action of actions) {
        const node = entries[action.index]?.node
        if (!node?.isConnected) return { changed }
        const r = (entries[action.index].textRange || node).getBoundingClientRect()
        positions.push({
            x: ((r.left + r.width / 2) * 100) / width,
            y: ((r.top + r.height / 2) * 100) / height,
        })
    }
    return { changed, positions }
}

async function renderFixes(page, entries, elements, clip, original, outputWidth) {
    const actions = plan(elements)
    if (!actions.length) return {}
    const variants = {},
        images = {}
    const all = (1 << actions.length) - 1
    const masks = [
        ...new Set([all, ...actions.map((_, i) => 1 << i), ...Array.from({ length: all }, (_, i) => i + 1)]),
    ]
    const start = Date.now()
    let bytes = 0
    for (const mask of masks) {
        if (Date.now() - start > 12000) break
        const handle = await entries.evaluateHandle(applyChanges, { actions, mask, ...clip })
        try {
            const positions = await handle.evaluate((result) => result?.positions)
            if (
                !Array.isArray(positions) ||
                positions.length !== actions.length ||
                !positions.every(
                    (p) =>
                        Number.isFinite(p?.x) &&
                        Number.isFinite(p?.y) &&
                        p.x >= 0 &&
                        p.x <= 100 &&
                        p.y >= 0 &&
                        p.y <= 100,
                )
            )
                break
            let image = await page.screenshot({
                type: "jpeg",
                quality: 86,
                animations: "allow",
                fullPage: true,
                clip,
                timeout: Math.max(1000, 12000 - (Date.now() - start)),
            })
            // A compositor can still return the original frame after a layout change.
            if (image.equals(original) && Date.now() - start < 10500) {
                await page.waitForTimeout(100)
                image = await page.screenshot({
                    type: "jpeg", quality: 86, fullPage: true, clip,
                    timeout: Math.max(1000, 12000 - (Date.now() - start)),
                })
            }
            if (outputWidth !== clip.width)
                image = await sharp(image).resize({ width: outputWidth }).jpeg({ quality: 90 }).toBuffer()
            if (image.equals(original) || image.length + bytes > 6000000) continue
            bytes += image.length
            variants[mask] = positions
            images[mask] = image
        } catch (error) {
            failure("fix_preview_failed", error)
            break
        } finally {
            await handle.evaluate((result) => {
                for (const { target, style } of result?.changed || []) {
                    if (style === null) target.removeAttribute("style")
                    else target.setAttribute("style", style)
                }
            })
            await handle.dispose()
        }
    }
    if (!bytes) return {}
    return {
        fixStudio: { actions: actions.map(({ index: _index, ...action }) => action), variants },
        fixImages: images,
    }
}

async function readFix(req, res) {
    const mask = req.params.mask
    if (!/^([1-9]|1[0-5])$/.test(mask)) return res.sendStatus(404)
    const report = await require("../models/analysisModel").findById(req.params.id).select("design")
    const field = "fixImages." + mask
    const design =
        report &&
        (await require("../models/designModel").collection.findOne(
            {
                _id: report.design,
                user: new (require("mongoose").Types.ObjectId)(req.user.id),
                status: { $ne: "deleting" },
            },
            { projection: { [field]: 1 } },
        ))
    const data = design?.fixImages?.[mask]
    if (!data) return res.sendStatus(404)
    res.set("Cache-Control", "private, no-store").type("image/jpeg")
    const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data.buffer)
    if (process.env.VERCEL === "1" && bytes.length > 4000000) {
        res.write(bytes)
        return res.end()
    }
    return res.send(bytes)
}
module.exports = { plan, renderFixes, readFix }
