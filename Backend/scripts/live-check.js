// Explicitly opt in. This uses real ImageKit and Gemini quota and a temporary account.
const assert = require("node:assert/strict")
const { randomUUID } = require("node:crypto")
const sharp = require("sharp")
const mongoose = require("mongoose")
require("dotenv").config({ quiet: true })
const users = require("../src/models/userModel")
const designs = require("../src/models/designModel")
const analyses = require("../src/models/analysisModel")
const connect = require("../src/config/database")
const concurrent = process.argv.includes("--concurrent")
const origin = concurrent && process.argv.includes("--hosted")
    ? "https://design-lens-three.vercel.app" : "http://localhost:5173"
const base = origin + "/api"
let cookie, owner, designId
const username = "qa" + randomUUID().replaceAll("-", "").slice(0, 12)
const password = "Qa9" + randomUUID()

async function call(path, method = "GET", body, status = 200, anon = false) {
    const headers = { origin }
    if (cookie && !anon) headers.cookie = cookie
    if (body && !(body instanceof FormData)) {
        headers["content-type"] = "application/json"
        body = JSON.stringify(body)
    }
    const response = await fetch(base + path, { method, body, headers, signal: AbortSignal.timeout(320000) })
    const data = await response.json()
    const route = path.split("?")[0].replace(/\/[a-f0-9-]{24,}/g, "/:id")
    console.log(method, route, response.status)
    if (![status].flat().includes(response.status))
        throw Error(route + " " + response.status + " " + data.message)
    if (response.headers.has("set-cookie")) cookie = response.headers.get("set-cookie").split(";")[0]
    return data
}

async function awaitReports(expected) {
    const deadline = Date.now() + 40 * 60000
    while (Date.now() < deadline) {
        const { analyses: items, unfinished } = await call("/analysis/history")
        if (items.length === expected && !unfinished.length) return items
        if (unfinished.some((item) => item.status === "failed")) throw Error("Automatic retries exhausted")
        await new Promise((resolve) => setTimeout(resolve, 15000))
    }
    throw Error("Timed out waiting for queued analyses")
}

async function run() {
    if (!process.argv.includes("--live")) throw Error("Pass --live to run live tests.")
    await call("/ready")
    await connect()
    await call("/auth/getUser", "GET", undefined, 401)
    owner = (await call("/auth/register", "POST", { username, password }, 201)).user.id
    await call("/auth/register", "POST", { username, password }, 409)
    await call("/auth/login", "POST", { identifier: username, password })
    assert.equal((await call("/auth/getUser")).user._id, owner)
    await call("/auth/profile", "PATCH", { username: username + "b" })
    assert.equal((await call("/auth/getUser")).user.username, username + "b")
    assert.equal((await call("/analysis/dashboard")).total, 0)
    if (concurrent) return checkConcurrent()
    if (process.argv.includes("--tracking")) return checkTracking()
    if (process.argv.includes("--studio")) return checkStudio()
    if (process.argv.includes("--consistency")) return checkConsistency()
    if (process.argv.includes("--compare")) return checkComparison()
    if (process.argv.includes("--devices")) {
        return checkDevices()
    }
    const hackerNews = process.argv.includes("--hacker-news")
    if (process.argv.includes("--url") || hackerNews) {
        const host = hackerNews ? "news.ycombinator.com" : "example.com"
        const data = await call(
            "/designs/capture",
            "POST",
            { url: "https://" + host, title: "QA Birdwatch" },
            201,
        )
        designId = data.design._id
        assert.equal(data.design.captureElements, undefined)
        assert.equal(data.design.sourceHost, host)
        const captured = await designs.findById(designId).select("+captureElements")
        assert.ok(captured.captureElements.length)
    } else {
        const form = new FormData()
        const image = await sharp(
            Buffer.from(
                '<svg xmlns="http://www.w3.org/2000/svg" width="1100" height="720"><rect width="1100" height="720" fill="#e8efff"/><rect width="1100" height="94" fill="white"/><g fill="#13214c" font-family="Arial"><text x="58" y="59" font-size="30">Birdwatch</text><text x="701" y="55" font-size="18">Home     Routes     About     Sign in</text><text x="60" y="283" font-size="64">Find your next walk.</text><text x="60" y="345" font-size="19" fill="#abb2c6">Browse local routes and keep a record of every bird you see.</text><rect x="60" y="406" width="210" height="58" rx="9" fill="#3241ba"/><text x="86" y="443" fill="white" font-size="20">Browse routes</text><circle cx="870" cy="360" r="152" fill="#99afcf"/></g></svg>',
            ),
        )
            .png()
            .toBuffer()
        form.append("title", "QA Birdwatch")
        form.append("screenshot", new Blob([image], { type: "image/png" }), "birdwatch.png")
        designId = (await call("/designs", "POST", form, 201)).design._id
    }
    assert.equal((await call("/designs")).designs.length, 1)
    assert.equal((await call("/analysis/history")).unfinished.length, 1)
    const submitted = await call("/analysis/" + designId, "POST", undefined, [201, 202])
    const report = submitted.queued
        ? (await call("/analysis/" + (await awaitReports(1))[0]._id)).analysis
        : submitted.analysis
    assert.ok(report.overallScore >= 0 && report.overallScore <= 100)
    console.log("Report score and issues", report.overallScore, report.issues.length)
    console.log("Measured element matches", report.issues.filter((issue) => issue.element?.tag).length)
    if (hackerNews) {
        const snapshot = await designs.findById(designId).select("+captureElements")
        for (const issue of report.issues) {
            if (issue.pageWide) {
                assert.equal(issue.position, undefined)
                continue
            }
            if (!issue.element?.tag) continue
            const match = snapshot.captureElements.some(
                (e) =>
                    e.x === issue.position.x &&
                    e.y === issue.position.y &&
                    e.tag === issue.element.tag &&
                    e.label === issue.element.label &&
                    e.w === issue.element.w &&
                    e.h === issue.element.h,
            )
            assert.ok(match, "Marker must match the saved capture")
            console.log(issue.title, issue.element.label, issue.position)
        }
    }
    const path = "/analysis/" + report._id
    assert.equal((await call(path)).analysis.design._id, designId)
    assert.equal((await call("/analysis/dashboard")).total, 1)
    assert.equal((await call("/analysis/history?q=bird&limit=1")).total, 1)
    assert.equal((await call("/analysis/design/" + designId)).analyses.length, 1)
    if (process.argv.includes("--code")) await checkVisualCode(path)
    if (process.argv.includes("--preview")) {
        const previewPath = path + "/preview"
        const preview = (await call(previewPath, "POST", { style: "balanced" })).preview
        assert.ok(preview.image || preview.layout)
        console.log("Preview mode", preview.image ? "image" : "layout")
        assert.deepEqual((await call(previewPath, "POST", { style: "balanced" })).preview, preview)
        assert.equal((await call(path)).analysis.preview, undefined)
    }
    const token = (await call(path + "/share", "POST")).shareToken
    const shared = "/analysis/shared/" + token
    const publicReport = (await call(shared, "GET", undefined, 200, true)).analysis
    assert.equal(publicReport.design.user, undefined)
    assert.equal(publicReport.shareToken, undefined)
    assert.equal(publicReport.preview, undefined)
    assert.equal(publicReport.previewStyle, undefined)
    assert.equal(publicReport.simulator, undefined)
    if (hackerNews) {
        assert.ok(publicReport.design.audit?.lab?.scores)
        assert.ok(publicReport.design.audit?.axe)
    }
    await call(path + "/share", "DELETE")
    await call(shared, "GET", undefined, 404, true)
    await call("/designs/" + designId, "DELETE")
    assert.equal(await analyses.countDocuments({ design: designId }), 0)
    assert.equal((await call("/analysis/history")).total, 0)
    await call("/auth/logout", "POST")
    await call("/auth/getUser", "GET", undefined, 401)
    console.log("Live workflow passed")
}

async function checkTracking() {
    const { chromium } = require("playwright")
    const browser = await chromium.launch({
        channel: process.env.CAPTURE_BROWSER || (process.platform === "win32" ? "chrome" : undefined),
        chromiumSandbox: true,
    })
    try {
        const capture = async (url, device = "desktop") => {
            const data = await call("/designs/capture", "POST", { url, device }, 201)
            for (const key of ["targetKeys", "pageKey", "finalKey"]) assert.equal(data.design[key], undefined)
            return data
        }
        const fixture = async (design, illustrateFix = false) => {
            const snapshot = await designs
                .findOne({ _id: design._id, user: owner })
                .select("+captureElements +targetKeys")
            let elements = snapshot.captureElements
            if (illustrateFix) {
                // The live page is untouched. Model an earlier small-text finding on a real unique target.
                const e = elements.find(
                    (item, i) => snapshot.targetKeys[i] && item.metrics?.font >= 12 && item.label.length >= 5,
                )
                assert.ok(e)
                elements = [{ ...e, metrics: { ...e.metrics, font: 10 } }]
            }
            const issues = require("../src/services/cssAudit").checks(elements)
            assert.ok(issues.length)
            const scores = require("../src/services/scoring").score(
                { ...snapshot.toObject(), captureElements: elements },
                issues,
            )
            const report = await analyses.create({ design: snapshot._id, issues, ...scores })
            await designs.updateOne({ _id: snapshot._id, user: owner }, { $set: { status: "completed" } })
            return "/analysis/" + report._id
        }
        const url = "https://news.ycombinator.com/"
        const path = await fixture((await capture(url)).design)
        const original = (await call(path)).analysis
        assert.ok(original.canRescan)
        assert.equal(original.design.pageKey, undefined)
        const update = (index, status, version, expected = 200) =>
            call(path + "/tracking", "PATCH", { index, status, version }, expected)
        await update(0, "verified", 0, 400)
        await update(0, "in_progress", 0)
        await update(0, "ignored", 0, 409)
        await update(0, "ready", 1)
        await update(1, "ignored", 2)
        await call(path + "/verify", "POST", { url: url + "newest", version: 3 }, 422)
        const mobile = await capture(url, "mobile")
        assert.equal(mobile.verification.failed, 0)
        assert.equal((await call(path)).analysis.trackingVersion, 3)
        const mobilePath = await fixture(mobile.design)
        await call(mobilePath + "/tracking", "PATCH", { index: 0, status: "ready", version: 0 })
        const fresh = await capture(url)
        assert.equal(fresh.verification.failed, 1)
        const after = (await call(path)).analysis
        assert.equal(after.tracking[0].status, "in_progress")
        assert.equal(after.tracking[1].status, "ignored")
        assert.equal(after.overallScore, original.overallScore)
        assert.equal((await call(mobilePath)).analysis.tracking[0].status, "ready")
        const mobileCheck = await call(mobilePath + "/verify", "POST", { url, version: 1 })
        assert.equal(mobileCheck.tracking[0].verification.outcome, "failed")
        const token = (await call(path + "/share", "POST")).shareToken
        const pub = (await call("/analysis/shared/" + token, "GET", undefined, 200, true)).analysis
        assert.equal(pub.tracking, undefined)
        assert.equal(pub.trackingVersion, undefined)
        assert.equal(pub.design.targetKeys, undefined)
        await call(path + "/share", "DELETE")
        console.log(
            "Hacker News automatic failure, mobile isolation, on-demand verification and privacy passed",
        )
        const wiki = "https://www.wikipedia.org/"
        const wikiPath = await fixture((await capture(wiki)).design, true)
        const baseline = (await call(wikiPath)).analysis
        const index = baseline.issues.findIndex((i) => i.rule === "font")
        assert.ok(index >= 0)
        const page = await browser.newPage()
        const errors = []
        page.on("pageerror", (e) => errors.push(e.message))
        await page
            .context()
            .addCookies([
                { name: "token", value: cookie.slice(cookie.indexOf("=") + 1), url: "http://localhost:5173" },
            ])
        await page.goto("http://localhost:5173/results/" + baseline._id)
        const panel = page.getByRole("region", { name: "Fix tracker" })
        await panel.waitFor({ timeout: 90000 })
        const choice = panel.locator("select").nth(index)
        await choice.selectOption("ready")
        await panel.getByRole("button", { name: "Verify now" }).waitFor()
        await panel.getByRole("textbox").fill(wiki)
        const scan = page.waitForResponse((r) => r.url().endsWith("/verify"), { timeout: 110000 })
        await panel.getByRole("button", { name: "Verify now" }).click()
        assert.equal((await scan).status(), 200)
        await panel.getByText(/meets the 12 px minimum/).waitFor({ timeout: 105000 })
        await page.reload()
        await panel.getByText(/meets the 12 px minimum/).waitFor()
        assert.equal(await choice.inputValue(), "verified")
        for (const width of [390, 1360]) {
            await page.setViewportSize({ width, height: 900 })
            await page.waitForTimeout(350)
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        }
        const history = (await call("/analysis/history")).analyses.find((item) => item._id === baseline._id)
        assert.ok(history.trackingStatuses.includes("verified"))
        const unchanged = (await call(wikiPath)).analysis
        assert.equal(unchanged.overallScore, baseline.overallScore)
        assert.deepEqual(errors, [])
        console.log(
            "Controlled Wikipedia font baseline passed against live measurement",
            unchanged.tracking[index].verification.message,
        )
    } finally {
        await browser.close()
        for (const design of await designs.find({ user: owner }))
            await call("/designs/" + design._id, "DELETE")
    }
}

async function checkVisualCode(path) {
    const { chromium } = require("playwright")
    const browser = await chromium.launch({
        channel: process.env.CAPTURE_BROWSER || (process.platform === "win32" ? "chrome" : undefined),
        chromiumSandbox: true,
    })
    try {
        const { analysis } = await call(path)
        assert.equal(analysis.scoreMethod, "visual-v1")
        assert.ok(analysis.issues.length)
        const page = await browser.newPage({ viewport: { width: 390, height: 900 } })
        await page
            .context()
            .addCookies([
                { name: "token", value: cookie.slice(cookie.indexOf("=") + 1), url: "http://localhost:5173" },
            ])
        await page.goto("http://localhost:5173/results/" + analysis._id)
        const sim = page.getByRole("region", { name: "Improvement simulator" })
        await sim.waitFor()
        assert.equal(
            Number(await sim.getByLabel("Projected score", { exact: true }).textContent()),
            analysis.overallScore,
        )
        for (const box of await sim.getByRole("checkbox").all()) await box.check()
        assert.equal(Number(await sim.getByLabel("Projected score", { exact: true }).textContent()), 100)
        const generate = sim.getByRole("button", { name: "Generate AI code" })
        await page.route(
            "**/code",
            (route) => route.fulfill({ status: 503, json: { message: "Test temporary outage" } }),
            { times: 1 },
        )
        await generate.click()
        await sim.getByText("Test temporary outage").waitFor()
        await generate.click()
        await sim.getByRole("button", { name: "Regenerate AI code" }).waitFor({ timeout: 155000 })
        await sim.locator("pre").waitFor()
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        console.log(
            "Visual projection, temporary error and real generation retry passed",
            analysis.overallScore,
            100,
        )
    } finally {
        await browser.close()
    }
}

async function checkCode(page, report) {
    const sim = page.getByRole("region", { name: "Improvement simulator" })
    const generator = sim.getByRole("region", { name: "Code generator" })
    const current = sim.getByLabel("Current score", { exact: true })
    const projected = sim.getByLabel("Projected score", { exact: true })
    assert.equal(Number(await current.textContent()), report.overallScore)
    const expected = Math.round(Object.values(report.simulator.base).reduce((a, b) => a + b) / 6)
    assert.equal(Number(await projected.textContent()), expected)
    console.log("Simulation", report.design.sourceHost, report.design.device, report.overallScore, expected)
    const extra = sim.getByRole("checkbox")
    if (await extra.count()) await extra.first().check()
    assert.equal(Number(await projected.textContent()), expected)
    for (const action of report.design.fixStudio.actions) {
        assert.ok((await generator.locator("pre").innerText()).includes(action.css.split(";")[0]))
    }
    const response = page.waitForResponse((r) => r.url().endsWith("/" + report._id + "/code"), {
        timeout: 155000,
    })
    await generator.getByRole("button", { name: "Generate AI code" }).click()
    const res = await response
    console.log("AI code", res.status())
    if (res.status() === 200) {
        const { fixes } = await res.json()
        assert.equal(
            fixes.length,
            report.design.fixStudio.actions.length + Number(Boolean(await extra.count())),
        )
        await generator.getByRole("button", { name: "Regenerate AI code" }).waitFor()
        console.log(
            "Generated properties",
            fixes.map((f) => Object.keys(f.styles)),
        )
    } else {
        assert.equal(res.status(), 503)
        await generator.getByRole("alert").waitFor()
        if (process.argv.includes("--desktop-only")) throw Error("Desktop AI retry failed")
    }
    // Isolate the clipboard so live checks never overwrite the developer's clipboard.
    await page.evaluate(() => {
        let value = ""
        Object.defineProperty(navigator, "clipboard", {
            configurable: true,
            value: {
                writeText: async (text) => {
                    value = text
                },
                readText: async () => value,
            },
        })
    })
    for (const format of ["HTML + CSS", "React", "Tailwind CSS", "Next.js"]) {
        await generator.getByRole("button", { name: format, exact: true }).click()
        const code = await generator.locator("pre").textContent()
        assert.ok(code.includes("dl-") || code.includes("export const") || code.includes("class="))
        await generator.getByRole("button", { name: "Copy code" }).click()
        await generator.getByText("Copied", { exact: true }).waitFor()
        assert.equal((await page.evaluate(() => navigator.clipboard.readText())).replaceAll("\r", ""), code)
        const [download] = await Promise.all([
            page.waitForEvent("download"),
            generator.getByRole("button", { name: "Download code" }).click(),
        ])
        assert.equal(require("node:fs").readFileSync(await download.path(), "utf8"), code)
    }
    const saved = (await call("/analysis/" + report._id)).analysis
    assert.equal(saved.overallScore, report.overallScore)
    await page
        .getByRole("region", { name: "Interactive fix preview" })
        .getByRole("button", { name: "Reset" })
        .click()
    assert.equal(Number(await projected.textContent()), report.overallScore)
    console.log("Code export, clipboard, reset and saved score passed")
}

async function checkStudio() {
    const { chromium } = require("playwright")
    const browser = await chromium.launch({
        channel: process.env.CAPTURE_BROWSER || (process.platform === "win32" ? "chrome" : undefined),
        chromiumSandbox: true,
    })
    try {
        const page = await browser.newPage()
        const errors = []
        page.on("pageerror", (e) => errors.push(e.message))
        await page
            .context()
            .addCookies([
                { name: "token", value: cookie.slice(cookie.indexOf("=") + 1), url: "http://localhost:5173" },
            ])
        const saved = []
        for (const [host, device] of process.argv.includes("--desktop-only")
            ? [["news.ycombinator.com", "desktop"]]
            : [
                  ["news.ycombinator.com", "desktop"],
                  ["www.wikipedia.org", "desktop"],
                  ["news.ycombinator.com", "mobile"],
              ]) {
            const { design } = await call("/designs/capture", "POST", { url: "https://" + host, device }, 201)
            console.log(
                host,
                device,
                "sample",
                design.system?.sampled,
                "colors",
                design.system?.tokens.colors.length,
                "actions",
                design.fixStudio?.actions.map((i) => i.rule),
                "variants",
                Object.keys(design.fixStudio?.variants || {}),
            )
            assert.ok(design.system?.tokens.fontSize.length)
            assert.ok(design.system.tokens.colors.length)
            assert.equal(design.fixImages, undefined)
            assert.ok(design.fixStudio)
            const result = await call("/analysis/" + design._id, "POST", undefined, [201, 202])
            const id = result.queued
                ? (await awaitReports(saved.length + 1)).find((i) => i.design._id === design._id)._id
                : result.analysis._id
            const { analysis } = await call("/analysis/" + id)
            assert.equal(analysis.design.fixImages, undefined)
            const original = Buffer.from(await (await fetch(design.screenshotUrl)).arrayBuffer())
            const meta = await sharp(original).metadata()
            for (const mask of Object.keys(design.fixStudio.variants)) {
                const url = base + "/analysis/" + id + "/fixes/" + mask
                assert.equal((await fetch(url)).status, 401)
                const res = await fetch(url, { headers: { cookie } })
                assert.equal(res.status, 200)
                const img = Buffer.from(await res.arrayBuffer())
                const size = await sharp(img).metadata()
                assert.equal(size.width, meta.width)
                assert.equal(size.height, meta.height)
                assert.ok(!img.equals(original))
                if ((Number(mask) & (Number(mask) - 1)) === 0) {
                    const action = design.fixStudio.actions[Math.log2(Number(mask))]
                    const x = Math.round((meta.width * action.position.x) / 100)
                    const y = Math.round((meta.height * action.position.y) / 100)
                    const left = Math.max(0, x - 32),
                        top = Math.max(0, y - 16)
                    const rect = {
                        left,
                        top,
                        width: Math.min(64, meta.width - left),
                        height: Math.min(32, meta.height - top),
                    }
                    const pixels = (buffer) => sharp(buffer).extract(rect).raw().toBuffer()
                    const before = await pixels(original)
                    const after = await pixels(img)
                    assert.ok(
                        before.some((v, i) => Math.abs(v - after[i]) > 8),
                        "No change at " + action.rule + " target",
                    )
                }
            }
            console.log("Browser renders checked", meta.width, meta.height)
            saved.push(analysis)
        }
        if (process.argv.includes("--capture-only")) return
        for (const report of saved) {
            await page.goto("http://localhost:5173/results/" + report._id)
            const studio = page.getByRole("region", { name: "Interactive fix preview" })
            await studio.waitFor({ timeout: 90000 })
            if (report.issues.some((i) => i.rule))
                await page.getByRole("button", { name: "Preview this fix" }).click()
            else await studio.getByRole("checkbox").first().check()
            const image = studio.locator("img")
            await page.waitForFunction(() =>
                document.querySelector('[aria-label="Interactive fix preview"] img')?.src.startsWith("blob:"),
            )
            await image.evaluate((el) => el.decode())
            for (const checkbox of await studio.getByRole("checkbox").all()) await checkbox.check()
            await studio.getByRole("button", { name: "Original", exact: true }).click()
            assert.equal(await image.getAttribute("src"), report.design.screenshotUrl)
            await studio.getByRole("button", { name: "Preview", exact: true }).click()
            await page.waitForFunction(() =>
                document.querySelector('[aria-label="Interactive fix preview"] img')?.src.startsWith("blob:"),
            )
            await image.evaluate((el) => el.decode())
            if (process.argv.includes("--code")) await checkCode(page, report)
            const system = page.getByRole("region", { name: "Design system" })
            await studio.getByRole("button", { name: "Reset" }).click()
            await studio.getByRole("checkbox").first().check()
            await image.evaluate((el) => el.decode())
            assert.match(await image.getAttribute("src"), /^blob:/)
            await studio.getByRole("button", { name: "Actual size" }).click()
            await system.getByRole("button", { name: /Explore all styles/ }).click()
            for (const label of ["CSS variables", "Tailwind config", "Design tokens"]) {
                const [download] = await Promise.all([
                    page.waitForEvent("download"),
                    system.getByRole("button", { name: label, exact: true }).click(),
                ])
                const file = require("node:fs").readFileSync(await download.path(), "utf8")
                assert.ok(file.includes("color"))
                if (label === "Design tokens") JSON.parse(file)
            }
            for (const width of [390, 1360]) {
                await page.setViewportSize({ width, height: 900 })
                await page.waitForTimeout(350)
                assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
            }
            console.log(
                "Preview toggles and three exports passed",
                report.design.sourceHost,
                report.design.device,
            )
        }
        assert.deepEqual(errors, [])
    } finally {
        await browser.close()
        for (const design of await designs.find({ user: owner }))
            await call("/designs/" + design._id, "DELETE")
    }
}

async function checkConsistency() {
    let count = 0
    const differences = []
    try {
        const device = process.argv.includes("--mobile") ? "mobile" : "desktop"
        for (const host of ["news.ycombinator.com", "www.wikipedia.org"]) {
            let first
            for (let n = 1; n <= 3; n++) {
                console.log(host, device, n)
                const { design } = await call(
                    "/designs/capture",
                    "POST",
                    { url: "https://" + host, device },
                    201,
                )
                const result = await call("/analysis/" + design._id, "POST", undefined, [201, 202])
                count++
                const id = result.queued
                    ? (await awaitReports(count)).find((item) => item.design._id === design._id)._id
                    : result.analysis._id
                const { analysis } = await call("/analysis/" + id)
                assert.equal(analysis.feedbackKey, undefined)
                const signature = ({ overallScore, categoryScores, issues }) => ({
                    overallScore,
                    categoryScores,
                    issues,
                })
                const rules = analysis.issues
                    .filter((i) => i.rule)
                    .map((i) => [i.rule, i.severity, i.measurement])
                const scores = Object.values(analysis.categoryScores)
                console.log(
                    "Score",
                    analysis.overallScore,
                    scores,
                    "reused",
                    analysis.reusedFeedback,
                    "rules",
                    rules,
                    "suggestions",
                    analysis.issues.filter((i) => !i.rule).map((i) => i.title),
                )
                if (!first) first = analysis
                else {
                    console.log(
                        "Exact findings match",
                        JSON.stringify(first.issues) === JSON.stringify(analysis.issues),
                    )
                    if (
                        JSON.stringify(first.categoryScores) !== JSON.stringify(analysis.categoryScores) ||
                        JSON.stringify(
                            first.issues
                                .filter((i) => i.rule)
                                .map((i) => [i.rule, i.severity, i.measurement]),
                        ) !== JSON.stringify(rules)
                    )
                        differences.push(host + " run " + n)
                }
                const repeated = await call("/analysis/" + design._id, "POST", undefined, 201)
                count++
                assert.equal(repeated.analysis.feedbackKey, undefined)
                assert.equal(repeated.analysis.reusedFeedback, true)
                assert.deepEqual(signature(repeated.analysis), signature(analysis))
                console.log("Identical input passed")
            }
        }
        assert.deepEqual(differences, [])
    } finally {
        for (const design of await designs.find({ user: owner }))
            await call("/designs/" + design._id, "DELETE")
    }
}

async function checkComparison() {
    const { chromium } = require("playwright")
    const reports = []
    const browser = await chromium.launch({
        channel: process.env.CAPTURE_BROWSER || (process.platform === "win32" ? "chrome" : undefined),
        chromiumSandbox: true,
    })
    try {
        const page = await browser.newPage()
        const errors = []
        page.on("pageerror", (error) => errors.push(error.message))
        await page
            .context()
            .addCookies([
                { name: "token", value: cookie.slice(cookie.indexOf("=") + 1), url: "http://localhost:5173" },
            ])
        const compare = async (first, second, note) => {
            await page.goto("http://localhost:5173/history")
            for (const report of [first, second]) {
                await page.getByRole("checkbox", { name: new RegExp(report.design.title) }).check()
            }
            await page.getByRole("button", { name: "Compare reports" }).click()
            for (const [a, b, width] of [
                [first, second, 1360],
                [second, first, 390],
            ]) {
                await page.setViewportSize({ width, height: 900 })
                await page.waitForURL("**/compare/" + a._id + "/" + b._id)
                await page.getByText(note).waitFor()
                const images = page.locator('img[alt$=" screenshot"]')
                await images.nth(1).waitFor()
                for (const [i, item] of [a, b].entries()) {
                    const img = images.nth(i)
                    assert.equal(await img.getAttribute("src"), item.design.screenshotUrl)
                    assert.equal(
                        await img.evaluate(async (el) => {
                            await el.decode()
                            return el.naturalWidth
                        }),
                        item.design.device === "mobile" ? 390 : 1440,
                    )
                }
                const delta = b.overallScore - a.overallScore
                assert.deepEqual(await page.locator("tbody tr").first().locator("td").allTextContents(), [
                    String(a.overallScore),
                    String(b.overallScore),
                    (delta > 0 ? "+" : "") + delta,
                ])
                const mixed =
                    a.design.device !== b.design.device || a.design.sourceHost !== b.design.sourceHost
                await page
                    .getByRole("heading", { name: mixed ? /Similar findings/ : /Still detected/ })
                    .waitFor()
                const includeAI = page.getByRole("checkbox", { name: "Include AI suggestions" })
                if (await includeAI.isVisible()) await includeAI.check()
                const counts = await page.locator("h3 span").allTextContents()
                const [removed, common, added] = counts.map(Number)
                assert.equal(removed + common, a.issues.length)
                assert.equal(added + common, b.issues.length)
                assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
                console.log(a.design.title, b.design.title, "delta", delta, "findings", counts)
                if (width === 1360) await page.getByText("Swap order", { exact: true }).click()
            }
        }
        const repeat = process.argv.includes("--repeat")
        for (const host of repeat
            ? ["news.ycombinator.com"]
            : ["news.ycombinator.com", "www.wikipedia.org"]) {
            for (const [index, device] of (repeat
                ? ["desktop", "desktop"]
                : ["desktop", "mobile"]
            ).entries()) {
                console.log("Testing", host, device)
                const { design } = await call(
                    "/designs/capture",
                    "POST",
                    { url: "https://" + host, title: host + " " + device + " " + (index + 1), device },
                    201,
                )
                const result = await call("/analysis/" + design._id, "POST", undefined, [201, 202])
                const id = result.queued
                    ? (await awaitReports(reports.length + 1)).find((item) => item.design._id === design._id)
                          ._id
                    : result.analysis._id
                const { analysis } = await call("/analysis/" + id)
                reports.push(analysis)
                console.log(
                    "Report",
                    analysis.overallScore,
                    analysis.issues.length,
                    analysis.issues.map((i) => i.rule || i.title),
                )
            }
            await compare(reports.at(-2), reports.at(-1), repeat ? /same page/ : /different device layouts/)
        }
        if (!repeat) await compare(reports[0], reports[2], /different websites/)
        assert.deepEqual(errors, [])
        console.log("Website comparisons passed")
    } finally {
        await browser.close()
        for (const design of await designs.find({ user: owner }))
            await call("/designs/" + design._id, "DELETE")
    }
}

async function checkConcurrent() {
    const browser = await require("playwright").chromium.launch({
        channel: process.env.CAPTURE_BROWSER || (process.platform === "win32" ? "chrome" : undefined),
        chromiumSandbox: true,
    })
    try {
        const context = await browser.newContext()
        context.setDefaultTimeout(60000)
        await context.addCookies([{ name: "token", value: cookie.slice(cookie.indexOf("=") + 1), url: origin }])
        const hosts = ["huddle-chatroom.vercel.app", "news.ycombinator.com", "aayam-os.vercel.app"]
        const tabs = await Promise.all(hosts.map(async host => {
            const page = await context.newPage()
            await page.goto(origin + "/analyze", { waitUntil: "domcontentloaded" })
            await page.locator("#websiteUrl").fill("https://" + host)
            const mobile = host === "aayam-os.vercel.app"
            if (mobile) await page.getByText("Mobile", { exact: true }).click()
            return { page, host, mobile }
        }))
        const started = Date.now()
        const results = await Promise.allSettled(tabs.map(async ({ page, host, mobile }) => {
            let position, waitMs
            page.on("response", async response => {
                if (!response.url().includes("/capture/status/")) return
                const data = await response.json().catch(() => null)
                if (data?.position && data.position !== position) {
                    position = data.position
                    console.log(host, "queue position", position)
                }
                if (data?.waitMs !== undefined) waitMs = data.waitMs
            })
            await page.getByRole("button", { name: "Analyze website", exact: true }).click()
            const viewer = page.getByRole("region", { name: "Screenshot findings" })
            const alert = page.getByRole("alert").first()
            await viewer.or(alert).first().waitFor({ timeout: 350000 })
            if (await alert.isVisible()) throw Error(host + " " + await alert.innerText())
            const elapsedMs = Date.now() - started
            const id = page.url().split("/").at(-1)
            const { analysis } = await call("/analysis/" + id)
            assert.equal(analysis.design.sourceHost, host)
            assert.equal(analysis.design.device, mobile ? "mobile" : "desktop")
            const markers = viewer.locator('button[aria-label^="Finding "]')
            const count = analysis.issues.filter(issue => !issue.pageWide).length
            assert.equal(await markers.count(), count)
            await viewer.locator("img").evaluate(image => image.decode())
            if (count) await markers.first().click()
            console.log(host, { waitMs, elapsedMs, score: analysis.overallScore, markers: count })
            assert.ok(Number.isFinite(waitMs))
            return { id, position }
        }))
        for (const result of results) if (result.status === "rejected") throw result.reason
        assert.equal(new Set(results.map(item => item.value.id)).size, hosts.length)
        assert.ok(results.some(item => item.value.position))
        assert.equal((await call("/analysis/history")).total, hosts.length)
        console.log("Concurrent browser workflow passed")
    } finally {
        await browser.close()
        for (const design of await designs.find({ user: owner })) await call("/designs/" + design._id, "DELETE")
    }
}

async function checkDevices() {
    const { chromium } = require("playwright")
    const browser = await chromium.launch({
        channel: process.env.CAPTURE_BROWSER || (process.platform === "win32" ? "chrome" : undefined),
        chromiumSandbox: true,
    })
    try {
        const context = await browser.newContext()
        await context.addCookies([
            { name: "token", value: cookie.slice(cookie.indexOf("=") + 1), url: "http://localhost:5173" },
        ])
        const page = await context.newPage()
        page.on("pageerror", (error) => console.log(error.message.slice(0, 100)))
        page.on("response", (response) => {
            if (response.request().method() === "POST") console.log("Browser POST", response.status())
        })
        await page.goto("http://localhost:5173/analyze")
        await page.locator("#websiteUrl").fill("news.ycombinator.com")
        await page.getByText("Both", { exact: true }).click()
        await page.getByRole("button", { name: "Analyze both devices" }).click()
        const viewer = page.locator('section[aria-label="Screenshot findings"]')
        await viewer
            .or(page.getByRole("alert"))
            .or(page.getByText("Retry scheduled", { exact: true }))
            .first()
            .waitFor({ timeout: 550000 })
        if (await page.getByRole("alert").first().isVisible())
            throw Error(await page.getByRole("alert").first().innerText())
        if (!(await viewer.isVisible())) {
            const reports = await awaitReports(2)
            const mobile = reports.find((item) => item.design.device === "mobile")
            await page.goto("http://localhost:5173/results/" + mobile._id)
        }
        const saved = (await call("/designs")).designs
        assert.equal(saved.length, 2)
        const history = (await call("/analysis/history")).analyses
        assert.deepEqual(history.map((item) => item.design.device).sort(), ["desktop", "mobile"])
        for (const [device, width] of [
            ["mobile", 390],
            ["desktop", 1440],
        ]) {
            if (device === "desktop") await page.getByRole("button", { name: "Desktop", exact: true }).click()
            await viewer.getByText(new RegExp(width + " px wide")).waitFor()
            const img = viewer.locator("img")
            await img.evaluate((el) => el.decode())
            assert.equal(await img.evaluate((el) => el.naturalWidth), width)
            const id = page.url().split("/").at(-1)
            const path = "/analysis/" + id
            const report = (await call(path)).analysis
            assert.equal(report.design.device, device)
            assert.equal(report.design.captureGroup, undefined)
            assert.equal(report.companion.id, history.find((item) => item.design.device !== device)._id)
            const snapshot = await designs.findById(report.design._id).select("+captureElements")
            const search = snapshot.captureElements.find((e) => e.tag === "input" && e.label === "Search:")
            assert.ok(search?.hasCaption, "Search caption should be visible in both layouts")
            const local = report.issues.filter((item) => !item.pageWide)
            const markers = viewer.locator('button[aria-label^="Finding "]')
            assert.equal(await markers.count(), local.length)
            for (const [i, issue] of local.entries()) {
                await markers.nth(i).click()
                if (issue.element?.tag) {
                    assert.ok(
                        snapshot.captureElements.some(
                            (e) =>
                                e.x === issue.position.x &&
                                e.y === issue.position.y &&
                                e.label === issue.element.label &&
                                e.tag === issue.element.tag,
                        ),
                    )
                    const box = await img.boundingBox()
                    const rect = await viewer.locator("div.border-sky-500").boundingBox()
                    assert.ok(
                        Math.abs(rect.x + rect.width / 2 - box.x - (box.width * issue.position.x) / 100) <
                            1.1,
                    )
                    assert.ok(
                        Math.abs(rect.y + rect.height / 2 - box.y - (box.height * issue.position.y) / 100) <
                            1.1,
                    )
                }
                console.log(device, issue.title, issue.element?.label, issue.position)
            }
            const token = (await call(path + "/share", "POST")).shareToken
            const shared = (await call("/analysis/shared/" + token, "GET", undefined, 200, true)).analysis
            assert.equal(shared.design.device, device)
            assert.equal(shared.companion, undefined)
            assert.equal(shared.design.captureGroup, undefined)
            await call(path + "/share", "DELETE")
        }
        console.log("Device workflow passed")
    } finally {
        await browser.close()
        for (const design of await designs.find({ user: owner })) {
            await call("/designs/" + design._id, "DELETE")
        }
    }
}

async function cleanup() {
    if (!owner) return
    if (designId && (await designs.exists({ _id: designId, user: owner }))) {
        await call("/designs/" + designId, "DELETE")
    }
    assert.equal(await designs.countDocuments({ user: owner }), 0)
    assert.equal((await users.deleteOne({ _id: owner, username: { $in: [username, username+"b"] } })).deletedCount, 1)
    console.log("Test account removed")
}

run()
    .finally(cleanup)
    .catch((error) => {
        console.error(
            error.name,
            error.message.slice(0, 220),
            error.stack?.split("\n").find((line) => line.includes("live-check.js")),
        )
        process.exitCode = 1
    })
    .finally(() => mongoose.disconnect())
