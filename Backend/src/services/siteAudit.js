require("../config/browser")
const { failure } = require("../config/log")
const { chromium } = require("playwright")
const { existsSync } = require("node:fs")

// Lighthouse launches a second Chromium process. Keep the primary capture
// and in-page accessibility audit available on small Render instances.
function useLighthouse(env = process.env) {
    return env.ENABLE_LIGHTHOUSE === undefined ? env.RENDER !== "true" : env.ENABLE_LIGHTHOUSE === "true"
}

let engine
function warmUp() {
    if (!useLighthouse()) return null
    engine ??= import("lighthouse").catch(() => null)
    return engine
}
const categories = ["performance", "accessibility", "seo", "best-practices"]
function summarize(lhr) {
    if (!lhr || lhr.runtimeError) throw new Error("Lighthouse did not finish")
    const scores = {}
    const findings = []
    for (const key of categories) {
        const category = lhr.categories[key]
        if (!Number.isFinite(category?.score)) continue
        scores[key] = Math.round(category.score * 100)
        const failed = category.auditRefs
            .map((ref) => lhr.audits[ref.id])
            .filter((a) => Number.isFinite(a?.score) && a.score < 0.9)
            .sort((a, b) => a.score - b.score)
            .slice(0, 3)
        for (const item of failed) {
            findings.push({
                category: key,
                title: item.title,
                description: item.description.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").slice(0, 300),
            })
        }
    }
    if (!Object.keys(scores).length) throw new Error("No Lighthouse scores")
    const metrics = {}
    for (const key of [
        "first-contentful-paint",
        "largest-contentful-paint",
        "total-blocking-time",
        "cumulative-layout-shift",
    ]) {
        const value = lhr.audits[key]?.numericValue
        if (Number.isFinite(value))
            metrics[key] = key === "cumulative-layout-shift" ? +value.toFixed(3) : Math.round(value)
    }
    return { scores, findings, metrics }
}

async function accessibility(page) {
    // Run the bundled rules in a separate JS world. Never persist DOM, HTML or selectors.
    const session = await page.context().newCDPSession(page)
    try {
        const { frameTree } = await session.send("Page.getFrameTree")
        const { executionContextId: contextId } = await session.send("Page.createIsolatedWorld", {
            frameId: frameTree.frame.id,
            worldName: "DesignLens review",
        })
        const { result, exceptionDetails } = await session.send("Runtime.evaluate", {
            contextId,
            awaitPromise: true,
            returnByValue: true,
            expression:
                require("axe-core").source +
                "\n;axe.run(document,{iframes:false,resultTypes:['violations'],runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}}).then(r=>({passed:r.passes.length,review:r.incomplete.length,violations:r.violations.map(v=>({id:v.id,title:v.help,impact:v.impact,count:v.nodes.length,description:v.description}))}))",
        })
        if (exceptionDetails || !result.value)
            throw new Error(exceptionDetails?.exception?.description || "Accessibility scan unavailable")
        return result.value
    } finally {
        await session.detach().catch(() => {})
    }
}

// Lighthouse receives only the bounded responses already fetched by the capture service.
// Its isolated browser uses a pipe and a dead proxy, including for loopback requests.
async function replay(url, resources, viewport, mobile, signal) {
    const puppeteer = require("puppeteer-core")
    const { default: lighthouse } = await warmUp()
    const installed =
        process.env.CAPTURE_BROWSER ||
        (!existsSync(chromium.executablePath()) && process.platform === "win32" ? "chrome" : "")
    const executablePath =
        installed === "msedge"
            ? [process.env["ProgramFiles(x86)"], process.env.ProgramFiles]
                  .map((dir) => dir + "/Microsoft/Edge/Application/msedge.exe")
                  .find(existsSync)
            : chromium.executablePath()
    signal.throwIfAborted()
    const browser = await puppeteer.launch({
        ...(installed === "chrome" ? { channel: "chrome" } : { executablePath }),
        pipe: true,
        headless: true,
        timeout: 10000,
        defaultViewport: { ...viewport, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1 },
        args: [
            "--proxy-server=http://127.0.0.1:1",
            "--proxy-bypass-list=<-loopback>",
            "--disable-quic",
            "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
            "--disable-background-networking",
        ],
    })
    const close = () => browser.close().catch(() => {})
    signal.addEventListener("abort", close, { once: true })
    try {
        signal.throwIfAborted()
        const [page] = await browser.pages()
        await page.setBypassServiceWorker(true)
        await page.setRequestInterception(true)
        page.on("request", (request) => {
            const response = request.method() === "GET" && resources.get(request.url())
            const action = response ? request.respond(response) : request.abort()
            action.catch(() => {})
        })
        const result = await lighthouse(
            url,
            {
                logLevel: "silent",
                output: "json",
                onlyCategories: categories,
                formFactor: mobile ? "mobile" : "desktop",
                screenEmulation: { disabled: true },
                disableStorageReset: true,
                throttlingMethod: "provided",
                maxWaitForLoad: 12000,
                maxWaitForFcp: 9000,
                skipAudits: ["bf-cache", "uses-http2", "redirects", "server-response-time"],
            },
            undefined,
            page,
        )
        return summarize(result?.lhr)
    } finally {
        signal.removeEventListener("abort", close)
        await close()
    }
}

async function optional(name, task, timeout) {
    const controller = new AbortController()
    let timer
    try {
        return await Promise.race([
            task(controller.signal),
            new Promise((_, reject) => {
                timer = setTimeout(() => {
                    controller.abort()
                    reject(new Error("Audit timeout"))
                }, timeout)
            }),
        ])
    } catch (error) {
        failure(name, error)
        return null
    } finally {
        clearTimeout(timer)
    }
}

async function auditPage(page, url, resources, viewport, mobile) {
    const responsive = await page
        .evaluate(() => ({
            viewport: !!document.querySelector('meta[name="viewport" i]'),
            overflow: Math.max(
                0,
                document.documentElement.scrollWidth - document.documentElement.clientWidth,
            ),
            layoutWidth: document.documentElement.clientWidth,
        }))
        .catch(() => null)
    if (!useLighthouse()) {
        const axe = await optional("axe_unavailable", () => accessibility(page), 12000)
        return { axe, lab: null, labSkipped: true, responsive }
    }
    const [axe, lab] = await Promise.all([
        optional("axe_unavailable", () => accessibility(page), 20000),
        optional(
            "lighthouse_unavailable",
            (signal) => replay(url, resources, viewport, mobile, signal),
            50000,
        ),
    ])
    return { axe, lab, responsive }
}
module.exports = { useLighthouse, warmUp, auditPage, summarize, replay, accessibility }
