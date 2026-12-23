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

async function settlePage(page, maxHeight, lightweight) {
    await page.waitForLoadState("load", { timeout: lightweight ? 1500 : 2800 }).catch(() => {})
    await page.evaluate(async cap => {
        const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
        const full = () => Math.min(cap, document.documentElement.scrollHeight)
        if (full() > innerHeight) {
            for (let y = 700; y < full(); y += 700) {
                window.scrollTo({ top: y, behavior: "instant" })
                await pause(65)
            }
            window.scrollTo({ top: 0, behavior: "instant" })
        }
        await Promise.race([document.fonts.ready, pause(1000)])
    }, maxHeight)
    await page.waitForLoadState("networkidle", { timeout: lightweight ? 650 : 1400 }).catch(() => {})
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
