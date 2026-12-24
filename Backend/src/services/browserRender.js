const {identities}=require("./verification")
const {sampleStyles,extract}=require("./designSystem")
const {renderFixes}=require("./fixStudio")
const { auditPage, warmUp, useLighthouse } = require("./siteAudit")
const { chromium } = require("playwright")
const { existsSync } = require("node:fs")
const { createReader, publicURL, CaptureError } = require("./publicPage")
const { failure, log } = require("../config/log")
const { motionControl, settlePage, checkContent, pageState } = require("./rendering")

const { cleanMetrics, checkBackgrounds } = require("./cssAudit")
const sharp = require("sharp")
const mobileAgent =
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 DesignLens/1.0"
const viewports = {
    desktop: { width: 1440, height: 900 },
    mobile: { width: 390, height: 844 },
}
const maxHeight = 7200
// Only the dedicated worker calls render. Retain Chromium, never a user's context.
let warmBrowser
let uses = 0
async function closeBrowser() {
    const browser = warmBrowser
    warmBrowser = undefined
    uses = 0
    await browser?.close().catch(() => {})
}

// Runs in the page. Store only short, visible labels and normalized rectangles.
function measure({ width, height, keepNodes=false }) {
    const elements = []
    const groups = new Map()
    function metrics(node, style) {
        // Only text painted directly by this element can use its computed color.
        const text =
            node.childElementCount === 0 &&
            Boolean(node.textContent.trim()) &&
            !node.matches("input,textarea,select,script,style")
        const box = node.getBoundingClientRect()
        // Verify one-line control text against the control and clipping ancestors.
        // An AI guess about truncated text should not override painted geometry.
        let labelFits = false
        if (node.matches("button,a,[role=button]") && node.textContent.trim() &&
            node.scrollWidth <= node.clientWidth + 1 && node.scrollHeight <= node.clientHeight + 1) {
            const range = document.createRange()
            range.selectNodeContents(node)
            const ink = range.getBoundingClientRect()
            const line = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.25
            labelFits = ink.width > 0 && ink.height > 0 && ink.height <= line * 1.25 &&
                ink.left >= box.left - 1 && ink.right <= box.right + 1 &&
                ink.top >= box.top - 1 && ink.bottom <= box.bottom + 1
            for (let el = node.parentElement; labelFits && el; el = el.parentElement) {
                const css = getComputedStyle(el)
                const rect = el.getBoundingClientRect()
                if (css.overflowX !== "visible" && (ink.left < rect.left - 1 || ink.right > rect.right + 1))
                    labelFits = false
                if (css.overflowY !== "visible" && (ink.top < rect.top - 1 || ink.bottom > rect.bottom + 1))
                    labelFits = false
            }
        }
        const row = node.parentElement
        const horizontal =
            row &&
            getComputedStyle(row).display.includes("flex") &&
            getComputedStyle(row).flexDirection === "row"
        if (horizontal && !groups.has(row)) groups.set(row, groups.size + 1)
        const result = {
            labelFits,
            font: text ? parseFloat(style.fontSize) : 0,
            weight: Number(style.fontWeight),
            line: parseFloat(style.lineHeight) || 0,
            color: style.color,
            group: horizontal ? groups.get(row) : 0,
            left: box.left,
            top: box.top,
            width: box.width,
            height: box.height,
        }
        if (
            !text ||
            style.textShadow !== "none" ||
            style.webkitTextFillColor !== style.color ||
            node.matches(":disabled,[aria-disabled=true]")
        )
            return result
        let background
        for (let el = node; el; el = el.parentElement) {
            const css = getComputedStyle(el)
            if (
                css.opacity !== "1" ||
                css.filter !== "none" ||
                css.mixBlendMode !== "normal" ||
                css.transform !== "none"
            )
                return result
            if (!background) {
                if (css.backgroundImage !== "none") return result
                if (css.backgroundColor !== "rgba(0, 0, 0, 0)") background = css.backgroundColor
            }
        }
        result.background = background
        return result
    }
    const selector =
        "h1,h2,h3,h4,p,button,a,input,select,textarea,img,label,nav,footer,[role=button],li,pre,small,time,blockquote,dialog,[role=dialog]"
    const nodes = new Set(document.querySelectorAll(selector))
    const overlays = new Set()
    const icons = new Map()
    // Icon-only docks often use a pointer wrapper instead of a native button.
    for (const svg of document.querySelectorAll("svg")) {
        let control = svg.closest("button,a,[role=button]")
        if (!control) {
            control = svg.parentElement
            if (!control || getComputedStyle(control).cursor !== "pointer") continue
            while (control.parentElement && getComputedStyle(control.parentElement).cursor === "pointer")
                control = control.parentElement
        }
        const rect = control.getBoundingClientRect()
        if (rect.width > 144 || rect.height > 144 || rect.width < 12 || rect.height < 12) continue
        const hint = control.getAttribute("aria-label") || control.getAttribute("title") ||
            svg.getAttribute("aria-label") || svg.querySelector("title")?.textContent ||
            control.querySelector("p,[role=tooltip]")?.textContent
        icons.set(control, hint?.trim().slice(0, 64) || "Icon")
        nodes.add(control)
    }
    // Floating panels may live in custom elements with their own shadow tree.
    for (const node of document.querySelectorAll("body *")) {
        if (node.shadowRoot) {
            for (const child of node.shadowRoot.querySelectorAll(selector + ",div,section")) {
                if (child.matches(selector)) nodes.add(child)
                if (getComputedStyle(child).position === "fixed") overlays.add(child)
            }
        }
        if (getComputedStyle(node).position === "fixed" || node.matches("dialog,[role=dialog]")) {
            overlays.add(node)
        }
    }
    for (const node of new Set([...overlays, ...nodes])) {
        if (elements.length >= 2400) break
        if (node.matches("li") && node.querySelector("a,button")) continue
        if (!node.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue
        let r = node.getBoundingClientRect()
        let textRange
        const style = getComputedStyle(node)
        let clipped
        if (icons.has(node) && r.right > 0 && r.left < width && (r.left < -1 || r.right > width + 1)) {
            clipped = r.left < 0 ? "left" : "right"
            const left = Math.max(0, r.left), right = Math.min(width, r.right)
            r = { top: r.top, bottom: r.bottom, height: r.height, left, right, width: right - left }
        }
        if (
            r.width < 8 ||
            r.height < 8 ||
            r.top < 0 ||
            r.bottom > height ||
            r.left < 0 ||
            r.right > width ||
            style.visibility !== "visible" ||
            style.opacity === "0"
        )
            continue
        // A full-width text link can paint just a few words at the far edge.
        // Measure the text run for plain labels, but keep the box for styled buttons.
        if (
            node.matches("a,small,time,label,p,h1,h2,h3,h4") &&
            !overlays.has(node) &&
            (node.childElementCount === 0 || node.matches("a")) &&
            node.textContent.trim() &&
            style.backgroundColor === "rgba(0, 0, 0, 0)" &&
            style.backgroundImage === "none" &&
            !parseFloat(style.borderTopWidth) &&
            !parseFloat(style.paddingLeft) &&
            !node.matches("[role=button]")
        ) {
            const range = document.createRange()
            range.selectNodeContents(node)
            // A stretched navigation link may wrap its label in a span and
            // include a trailing SVG. Anchor to the painted label, not the row.
            if (node.childElementCount) {
                const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
                const runs = []
                for (let run = walker.nextNode(); run; run = walker.nextNode()) {
                    if (!run.textContent.trim() || run.parentElement.closest("svg,[hidden]")) continue
                    const part = document.createRange()
                    part.selectNodeContents(run)
                    const rect = part.getBoundingClientRect()
                    if (rect.width > 1 && rect.height > 1 && rect.left >= r.left - 1 && rect.right <= r.right + 1)
                        runs.push(run)
                }
                if (runs.length) {
                    range.setStart(runs[0], 0)
                    range.setEnd(runs.at(-1), runs.at(-1).length)
                }
            }
            const textRect = range.getBoundingClientRect()
            if (
                textRect.width >= 8 &&
                textRect.height >= 8 &&
                textRect.width < r.width * 0.85 &&
                textRect.left >= 0 &&
                textRect.right <= width &&
                textRect.top >= 0 &&
                textRect.bottom <= height
            ) {
                textRange = range
                r = textRect
            }
        }
        const x = r.left + r.width / 2
        const y = r.top + r.height / 2
        const overlay = overlays.has(node) && r.width >= 150 && r.height >= 55 && r.height < 880
        if (!overlay && !nodes.has(node)) continue
        if (y < innerHeight) {
            const hit = document.elementFromPoint(x, y)
            const host = node.getRootNode().host
            if (hit && !node.contains(hit) && hit !== host && !hit.contains(node)) continue
        }
        // Some forms place a plain text caption immediately before the field.
        let caption = ""
        if (node.matches("input,textarea,select")) {
            const previous = node.previousSibling
            if (previous?.nodeType === Node.TEXT_NODE && /:\s*$/.test(previous.textContent)) {
                const range = document.createRange()
                range.selectNodeContents(previous)
                const box = range.getBoundingClientRect()
                const beside =
                    box.right <= r.left + 2 &&
                    r.left - box.right < 40 &&
                    box.bottom >= r.top &&
                    box.top <= r.bottom
                const above =
                    box.bottom <= r.top + 3 &&
                    r.top - box.bottom < 32 &&
                    box.right >= r.left &&
                    box.left <= r.right
                if (box.width > 0 && box.height > 0 && (beside || above)) {
                    caption = previous.textContent.trim().slice(-64)
                }
            }
        }
        // biome-ignore lint/performance/useDomNodeTextContent: measure rendered text only.
        const visibleText = node.innerText
        const label = (
            (icons.has(node) && !node.matches("button,a,[role=button]") ? icons.get(node) : visibleText) ||
            caption ||
            // biome-ignore lint/performance/useDomNodeTextContent: measure rendered text only.
            node.shadowRoot?.querySelector("p,button,h2")?.innerText ||
            node.getAttribute("alt") ||
            node.getAttribute("aria-label") ||
            node.getAttribute("placeholder") ||
            icons.get(node) ||
            ""
        )
            .trim()
            .replace(/\s+/g, " ")
            .slice(0, 72)
        if (!overlay && !label && !node.matches("img,input,textarea,select")) continue
        elements.push({
            ...(keepNodes?{node,textRange,identity:node.id||node.getAttribute("href")||""}:{}),
            tag: overlay ? "overlay" : icons.has(node) && node.localName === "div" ? "icon" : node.localName,
            label,
            ...(clipped ? { clipped } : {}),
            hasCaption: Boolean(caption),
            metrics: {
                ...metrics(node, style),
                labelAtLeft: Boolean(textRange && Math.abs(r.left - node.getBoundingClientRect().left) <= 2),
            },
            x: (x / width) * 100,
            y: (y / height) * 100,
            w: (r.width / width) * 100,
            h: (r.height / height) * 100,
        })
    }
    return elements
}

function spreadElements(elements) {
    if (elements.length <= 180) return elements
    // Retain controls and structural landmarks, sample repeated links across the whole page.
    const primary = elements.filter((e) => !["a", "li", "time", "small"].includes(e.tag))
    const secondary = elements.filter((e) => ["a", "li", "time", "small"].includes(e.tag))
    const sample = (list, count) =>
        Array.from(
            { length: count },
            (_, i) => list[Math.round((i * (list.length - 1)) / Math.max(1, count - 1))],
        )
    const keep = Math.min(primary.length, Math.max(120, 180 - secondary.length))
    return [...sample(primary, keep), ...sample(secondary, 180 - keep)]
}

function cleanElements(raw, includeIndex=false) {
    if (!Array.isArray(raw)) return []
    return spreadElements(
        raw.filter(
            (e) =>
                e &&
                typeof e.label === "string" &&
                typeof e.tag === "string" &&
                [e.x, e.y, e.w, e.h].every((n) => Number.isFinite(n) && n >= 0 && n <= 100),
        ),
    ).map(({ tag, label, hasCaption, metrics, x, y, w, h,index,clipped }, i) => ({
        ...(includeIndex ? {index}:{}),
        id: i + 1,
        ...(clipped === "left" || clipped === "right" ? { clipped } : {}),
        tag: tag.slice(0, 16),
        label: label.slice(0, 72),
        ...(metrics ? { metrics: cleanMetrics(metrics) } : {}),
        ...(hasCaption === true ? { hasCaption: true } : {}),
        x: +x.toFixed(2),
        y: +y.toFixed(2),
        w: +w.toFixed(2),
        h: +h.toFixed(2),
    }))
}

async function render(input, signal, device, verifyOnly, progress, lightweight, onScreenshot) {
    progress(lightweight ? "retry" : "loading")
    if(!verifyOnly)warmUp()
    const mobile = device === "mobile"
    const viewport = viewports[device]
    const read = createReader(signal, mobile ? mobileAgent : undefined)
    signal.throwIfAborted()
    // Start the checked HTML request during browser startup. Never navigate
    // outside the intercepted context, even on a cold start.
    const documentRequest = read(input, "text/html,application/xhtml+xml").catch(error => ({ error }))
    const launch = () => chromium.launch({
        headless: true,
        chromiumSandbox: true,
        timeout: 20000,
        channel:
            process.env.CAPTURE_BROWSER ||
            (process.platform === "win32" && !existsSync(chromium.executablePath()) ? "chrome" : undefined),
        proxy: { server: "http://127.0.0.1:1" },
        args: [
            ...(process.env.RENDER === "true" ? [
                "--num-raster-threads=1",
                "--disable-accelerated-2d-canvas",
                "--disable-smooth-scrolling",
            ] : []),
            "--disable-quic",
            "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
            "--disable-background-networking",
        ],
    })
    if (!warmBrowser?.isConnected() || uses >= 12) await closeBrowser()
    const browser = warmBrowser || await launch().catch(error => {
        if (signal.aborted || !/timeout|timed out|browser has been closed|EAGAIN/i.test(error.message))
            throw error
        progress("retry")
        return launch()
    }).catch(error => {
        const reason = /executable doesn't exist|executable.*not found/i.test(error.message)
            ? "missing_browser"
            : /no usable sandbox|failed to move to new namespace|sandboxing failed/i.test(error.message)
              ? "sandbox_unavailable"
              : /shared libraries|missing dependencies/i.test(error.message)
                ? "missing_dependencies"
                : "launch_failed"
        failure("capture_" + reason, error)
        const message = {
            missing_browser: "The DesignLens capture browser is not installed.",
            sandbox_unavailable: "The server could not isolate the capture browser.",
            missing_dependencies: "The server is missing required browser components.",
            launch_failed: "DesignLens could not start its capture browser.",
        }[reason]
        throw new CaptureError(message + " Try again later or upload a screenshot.", 503)
    })
    warmBrowser = browser
    uses++
    let context
    signal.addEventListener("abort", closeBrowser, { once: true })
    try {
        signal.throwIfAborted()
        const { url, response, error } = await documentRequest
        if (error) {
            if (error instanceof CaptureError || signal.aborted) throw error
            failure("capture_connection_failed", error)
            throw new CaptureError("Could not connect to this website. Try again or upload a screenshot.", 422)
        }
        if (response.status !== 200 ||
            !/^(text\/html|application\/xhtml\+xml)\b/i.test(response.headers["content-type"])) {
            throw new CaptureError("The website did not return a public HTML page. Try a screenshot instead.", 422)
        }
        context = await browser.newContext({
            viewport,
            ...(mobile ? { isMobile: true, hasTouch: true, userAgent: mobileAgent } : {}),
            serviceWorkers: "block",
            acceptDownloads: false,
            reducedMotion: "reduce",
            deviceScaleFactor: 1,
        })
        await context.addInitScript(motionControl, lightweight)
        const page = await context.newPage()
        context.on("page", (popup) => {
            if (popup !== page) popup.close().catch(() => {})
        })
        await context.routeWebSocket(/.*/, (socket) => socket.close())
        // Only Lighthouse replays asset bodies. Release them after fulfillment on small hosts.
        const replay = !verifyOnly && useLighthouse()
        const resources = new Map()
        if (replay) resources.set(url.href.split("#")[0], response)
        let initial = true
        await context.route("**/*", async (route) => {
            const request = route.request()
            try {
                if (initial && request.isNavigationRequest()) {
                    initial = false
                    return await route.fulfill(response)
                }
                if (
                    request.method() !== "GET" ||
                    request.isNavigationRequest() ||
                    !["stylesheet", "image", "font", "script", "fetch", "xhr"].includes(
                        request.resourceType(),
                    )
                ) {
                    return await route.abort()
                }
                const asset = await read(request.url(), request.headers().accept)
                if (replay) resources.set(request.url(), asset.response)
                await route.fulfill(asset.response)
            } catch {
                await route.abort().catch(() => {})
            }
        })
        progress(lightweight ? "retry" : "rendering")
        await page.goto(url.href, { waitUntil: "domcontentloaded", timeout: 18000 })
        await settlePage(page, maxHeight, lightweight)
        progress("measuring")
        // A mobile browser can zoom out for pages without a viewport meta tag.
        // Use that same CSS rectangle for both measurement and image clipping.
        const { full, visibleWidth, visibleHeight } = await page.evaluate(() => ({
            full: document.documentElement.scrollHeight,
            visibleWidth: window.visualViewport.width,
            visibleHeight: window.visualViewport.height,
        }))
        const width = mobile ? Math.max(1, Math.min(1440, Math.round(visibleWidth))) : viewport.width
        const height = Math.min(
            maxHeight,
            Math.ceil(Math.max(mobile ? visibleHeight : viewport.height, full)),
        )
        const entries=await page.evaluateHandle(measure,{width,height,keepNodes:true})
        const raw=await entries.evaluate(items=>items.map(({node:_node,textRange:_range,...item},index)=>({...item,index})))
        const elements=cleanElements(raw,true)
        const targetKeys=identities(raw,elements)
        const finalAddress=page.url()
        const system=verifyOnly?null:await page.evaluate(sampleStyles,{width,height}).then(extract).catch(()=>null)
        progress("screenshot")
        const state = await page.evaluate(pageState)
        let buffer = await page.screenshot({
            type: "jpeg",
            quality: 86,
            animations: "allow",
            fullPage: true,
            clip: { x: 0, y: 0, width, height },
            timeout: lightweight ? 15000 : 10000,
        })
        if (mobile && (await sharp(buffer).metadata()).width !== viewport.width) {
            buffer = await sharp(buffer).resize({ width: viewport.width }).jpeg({ quality: 90 }).toBuffer()
        }
        if (buffer.length > 10 * 1024 * 1024) throw new CaptureError("Screenshot exceeds 10 MB.", 422)
        await checkContent(buffer, state)
        await checkBackgrounds(buffer, elements)
        if(verifyOnly)return {elements,targetKeys,finalAddress,truncated:full>height}
        onScreenshot?.(buffer)
        progress("previews")
        const studio=await renderFixes(page,entries,elements,{x:0,y:0,width,height},buffer,viewport.width).catch(error=>{
            failure("fix_studio_unavailable",error)
            return {}
        })
        await entries.dispose()
        for(const element of elements)delete element.index
        progress("audit")
        const audit = await auditPage(page,url.href,resources,viewport,mobile)
        return { buffer, elements, targetKeys,finalAddress, audit, system,...studio, sourceHost: url.hostname, truncated: full > height }
    } finally {
        signal.removeEventListener("abort", closeBrowser)
        if (context) await context.close().catch(closeBrowser)
    }
}

async function captureWebsite(input, device = "desktop",verifyOnly=false, onProgress = () => {}, onScreenshot) {
    if (device !== "desktop" && device !== "mobile") throw new CaptureError("Choose desktop or mobile.")
    publicURL(input)
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 100000)
    try {
        let stage, at = Date.now()
        const progress = next => {
            if (stage) log("capture_stage", { stage, device, durationMs: Date.now() - at })
            stage = next
            at = Date.now()
            onProgress(stage)
        }
        for (const lightweight of [false, true]) {
            try {
                const snapshot = await render(input, controller.signal, device,verifyOnly, progress, lightweight, onScreenshot)
                progress("saving")
                if (lightweight && snapshot.audit) snapshot.audit.lightweight = true
                return snapshot
            } catch (error) {
                log("capture_stage_failed", { stage, device, lightweight, durationMs: Date.now() - at }, "error")
                const disconnected = warmBrowser && !warmBrowser.isConnected()
                if (lightweight || controller.signal.aborted || !(disconnected || error.incomplete || error.name === "TimeoutError")) throw error
            }
        }
    } catch (error) {
        if (error instanceof CaptureError) throw error
        failure("capture_failed", error)
        throw new CaptureError(
            controller.signal.aborted
                ? "Capture timed out. Try a screenshot."
                : error.name === "TimeoutError"
                  ? "The page took too long to render. Try again or upload a screenshot."
                  : "This page could not be rendered. Try uploading a screenshot.",
            422,
        )
    } finally {
        clearTimeout(timer)
        controller.abort()
    }
}

module.exports = { captureWebsite, cleanElements, measure, closeBrowser }
