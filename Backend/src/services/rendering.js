const sharp = require("sharp")
const { CaptureError } = require("./publicPage")

// Installed before site scripts. Let the application mount and animate until
// layout settles. Stop scheduling new animation frames only in the capture window.
function motionControl(lightweight) {
    const frame = window.requestAnimationFrame.bind(window)
    let frozen = false
    window.requestAnimationFrame = (callback) => frozen ? 0 : frame(callback)
    function settle() {
        for (const animation of document.getAnimations()) {
            try {
                if (animation.effect?.getTiming().iterations === Infinity) animation.pause()
                else animation.finish()
            } catch { /* Some scroll timelines cannot finish. */ }
        }
    }
    if (lightweight) {
        document.addEventListener("DOMContentLoaded", () => {
            const style = document.createElement("style")
            style.textContent = "*,*::before,*::after{backdrop-filter:none!important;filter:none!important;transition:none!important}"
            document.head.append(style)
        }, { once: true })
    }
    window.__designLensFreeze = () => {
        for (const video of document.querySelectorAll("video")) video.pause()
        settle()
        frozen = true
        return new Promise(resolve => {
            const done = () => { settle(); resolve() }
            const timer = setTimeout(done, 300)
            frame(() => frame(() => { clearTimeout(timer); done() }))
        })
    }
}

// Execute in Chromium. Let the site's observers reveal content naturally.
// Never force opacity on hidden controls, dialogs or inactive slides.
async function revealSections(cap) {
    const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
    const paint = () => Promise.race([
        new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
        pause(180),
    ])
    const full = () => Math.min(cap, document.documentElement.scrollHeight)
    const pending = () => {
        const nodes = document.querySelectorAll('h1,h2,h3,section,article,[style*="opacity"],[data-aos],img[loading="lazy"]')
        for (let i = 0; i < Math.min(nodes.length, 300); i++) {
            const node = nodes[i]
            const box = node.getBoundingClientRect()
            if (!box.width || !box.height || box.bottom <= 0 || box.top >= innerHeight ||
                box.left >= innerWidth || box.right <= 0) continue
            if (node.tagName === "IMG" && !node.complete) return true
            if (Number(getComputedStyle(node).opacity) < 0.98) return true
        }
        return false
    }
    const readyBy = performance.now() + 5000
    while (performance.now() < readyBy) {
        // biome-ignore lint/performance/useDomNodeTextContent: Only check rendered text.
        const text = document.body?.innerText.trim() || ""
        if (text && !/^(?:loading|please wait|just a moment|checking your browser)[.\s…!]*$/i.test(text)) break
        if (!text && document.querySelector("img,video,canvas")) break
        await pause(150)
    }
    const deadline = performance.now() + 10500
    const step = Math.max(240, Math.floor(innerHeight * 0.72))
    let animated = false
    for (let y = 0; y < cap; y += step) {
        window.scrollTo({ top: y, behavior: "instant" })
        await paint()
        animated ||= pending()
        // Keep visiting later sections even if an earlier carousel stays hidden.
        // Allow deferred observer callbacks and staggered entrances to run.
        if (animated && performance.now() < deadline) await pause(y ? 490 : 850)
        if (y + innerHeight >= full()) {
            if (animated) await pause(550)
            if (y + innerHeight >= full()) break
        }
    }
    // Revisit missed entrances near viewport edges, without overriding site styles.
    let retries = 0
    for (const heading of document.querySelectorAll("h1,h2,h3")) {
        if (retries >= 3 || performance.now() >= deadline) break
        const box = heading.getBoundingClientRect()
        const top = box.top + scrollY
        if (!box.width || !box.height || top < 0 || top >= cap ||
            box.right <= 0 || box.left >= innerWidth) continue
        let parent = heading
        while (parent && Number(getComputedStyle(parent).opacity) > 0.05) parent = parent.parentElement
        if (!parent) continue
        window.scrollTo({ top: Math.max(0, top - innerHeight / 3), behavior: "instant" })
        retries++
        await paint()
        await pause(450)
    }
    window.scrollTo({ top: 0, behavior: "instant" })
    await paint()
    await Promise.race([document.fonts.ready, pause(1000)])
    if (animated) await pause(850)
}

async function settlePage(page, maxHeight, lightweight) {
    await page.waitForLoadState("load", { timeout: lightweight ? 1500 : 2800 }).catch(() => {})
    // Wait for hydration before scrolling past components that have yet to mount.
    await page.waitForLoadState("networkidle", { timeout: 1400 }).catch(() => {})
    await page.evaluate(revealSections, maxHeight)
    await page.waitForLoadState("networkidle", { timeout: 900 }).catch(() => {})
    await page.evaluate(() => window.__designLensFreeze?.())
}

// Keep visual-only pages (e.g. a canvas). A solid background, empty shell
// or loading placeholder must never be graded as a finished design.
async function checkContent(buffer, state) {
    const { data, info } = await sharp(buffer).resize({ width: 320, withoutEnlargement: true })
        .greyscale().raw().toBuffer({ resolveWithObject: true })
    let edges = 0
    for (let i = info.width; i < data.length; i++) {
        if (Math.abs(data[i] - data[i - info.width]) > 14 ||
            (i % info.width && Math.abs(data[i] - data[i - 1]) > 14)) edges++
    }
    if (edges < 12 || state.loading || (!state.content && edges < 120)) {
        const error = new CaptureError("The page was blank or still loading. Try again or upload a screenshot.", 422)
        error.incomplete = true
        throw error
    }
}

function pageState() {
    // biome-ignore lint/performance/useDomNodeTextContent: Exclude non-rendered content.
    const text = document.body?.innerText.trim().slice(0, 100) || ""
    return {
        loading: /^(?:loading|please wait|just a moment|checking your browser)[.\s…!]*$/i.test(text),
        content: Boolean(text || document.querySelector("canvas,svg,img,video")),
    }
}

module.exports = { motionControl, settlePage, checkContent, pageState }
