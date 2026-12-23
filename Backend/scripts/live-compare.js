// Uses temporary accounts and synthetic reports. No image or model API calls.
const assert = require("node:assert/strict")
const { randomUUID } = require("node:crypto")
const { chromium } = require("playwright")
const mongoose = require("mongoose")
require("dotenv").config({ quiet: true })
const users = require("../src/models/userModel")
const designs = require("../src/models/designModel")
const reports = require("../src/models/analysisModel")
const connect = require("../src/config/database")
const origin = "http://localhost:5173"
const password = "Qa9!" + randomUUID()
const username = "qa" + randomUUID().replaceAll("-", "").slice(0, 12)
const email = username + "@example.invalid"
const other = username + "other"
const bcrypt = require("bcryptjs")

async function run() {
    assert.ok(process.argv.includes("--live"))
    await connect()
    const browser = await chromium.launch({
        channel: process.env.CAPTURE_BROWSER || (process.platform === "win32" ? "chrome" : undefined),
        chromiumSandbox: true,
    })
    try {
        const context = await browser.newContext()
        const page = await context.newPage()
        page.setDefaultTimeout(14000)
        const errors = []
        page.on("pageerror", (error) => errors.push(error.message.slice(0, 110)))
        await page.goto(origin + "/register")
        for (const [field, value] of Object.entries({
            username,
            password,
        })) {
            await page.locator("#" + field).fill(value)
        }
        assert.equal(await page.locator('form input').count(),2)
        await page.locator('button[type="submit"]').click()
        await page.waitForURL("**/login")
        const owner = await users.findOne({ username })
        assert.ok(owner)
        assert.equal(owner.email,undefined)
        assert.equal(await page.locator("#identifier").inputValue(),username)
        const reportIds = []
        for (const score of [62, 89]) {
            const design = await designs.create({
                user: owner._id,
                title: "QA report " + score,
                device: "desktop",
                sourceHost: "example.com",
                screenshotUrl: "/favicon.svg",
                status: "completed",
            })
            const issue = {
                category: "UX",
                title: "Crowded menu",
                source: "ai",
                severity: "medium",
                description: "Small gaps",
                position: { x: 30, y: 15 },
            }
            const report = await reports.create({
                design: design._id,
                scoreMethod: "measured-v1",
                overallScore: score,
                categoryScores: {
                    visualDesign: score,
                    ux: score,
                    accessibility: score,
                    typography: score,
                    layout: score,
                    consistency: score,
                },
                issues:
                    score === 62
                        ? [issue, { ...issue, title: "Small type" }]
                        : [issue, { ...issue, title: "Low contrast", source: "verified", rule: "contrast" }],
            })
            reportIds.push(String(report._id))
        }
        const comparison = origin + "/compare/" + reportIds.join("/")
        await page.goto(comparison)
        await page.waitForURL("**/login")
        await page.locator("#identifier").fill(username)
        await page.locator("#password").fill(password)
        await page.locator('button[type="submit"]').click()
        await page.waitForURL(comparison)
        await page.getByText("+27", { exact: true }).first().waitFor()
        for (const [label, expected] of [
            ["Measured findings", ["0", "1", "+1"]],
            ["AI suggestions", ["2", "1", "-1"]],
        ]) {
            const row = page.getByRole("row").filter({ hasText: label })
            assert.deepEqual(await row.locator("td").allTextContents(), expected)
        }
        await page.waitForFunction(() => {
            const images = document.querySelectorAll('img[alt$=" screenshot"]')
            return images.length === 2 && Array.from(images).every((image) => image.naturalWidth > 0)
        })
        await page.reload()
        await page.getByText("Swap order", { exact: true }).click()
        await page.getByText("-27", { exact: true }).first().waitFor()
        await page.goto(origin + "/history")
        const choices = page.getByRole("checkbox", { name: /Compare .*QA report/ })
        await choices.first().check()
        await choices.nth(1).check()
        await page.getByRole("button", { name: "Compare reports" }).click()
        await page.waitForURL(comparison)
        await page.getByRole("heading", { name: /Still detected/ }).waitFor()
        await page.getByRole("heading", { name: "Measured changes" }).waitFor()
        assert.deepEqual(await page.locator("h3 span").allTextContents(), ["0", "0", "1"])
        await page.getByRole("checkbox", { name: "Include AI suggestions" }).check()
        assert.deepEqual(await page.locator("h3 span").allTextContents(), ["1", "1", "1"])
        for (const width of [390, 1360]) {
            await page.setViewportSize({ width, height: 900 })
            await page.waitForTimeout(350)
            assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        }
        console.log(
            "Registration, account name login, protected return path, reload, history, comparison and swap passed",
        )
        const manual = await context.newPage()
        await manual.goto(origin + "/results/" + reportIds[0])
        const tracker = manual.getByRole("region", { name: "Fix tracker" })
        const status = tracker.getByRole("combobox", { name: "Status for Crowded menu" })
        await status.selectOption("resolved")
        await tracker.getByText("Status saved.").waitFor()
        await manual.reload()
        assert.equal(await status.inputValue(), "resolved")
        assert.equal(await tracker.getByRole("button", { name: "Verify now" }).count(), 0)
        await manual.goto(origin + "/history")
        await manual.getByText("1 resolved manually", { exact: true }).waitFor()
        await manual.close()
        console.log("Manual tracking, reload and history passed")
        const second = await browser.newContext()
        const outsider = await browser.newContext()
        const login = async (ctx, identifier, secret) =>
            ctx.request.post(origin + "/api/auth/login", { data: { identifier, password: secret } })
        assert.equal((await login(second, username, "wrong")).status(), 401)
        assert.equal((await login(second, username, password)).status(), 200)
        assert.equal(
            (
                await outsider.request.post(origin + "/api/auth/register", {
                    data: { username: other, password },
                })
            ).status(),
            201,
        )
        assert.equal((await login(outsider, other, password)).status(), 200)
        const duplicate=await outsider.request.post(origin+"/api/auth/register",{data:{username,password}})
        assert.equal(duplicate.status(),409)
        const settings=await outsider.newPage()
        await settings.goto(origin+"/settings")
        await settings.locator("#settings-username").fill(other+"new")
        assert.equal(await settings.locator("#settings-email").count(),0)
        await settings.getByRole("button",{name:"Save Changes"}).click()
        await settings.getByText("Profile updated successfully.").waitFor()
        await settings.close()
        assert.equal((await login(outsider,other+"new",password)).status(),200)
        const renamed=await users.findOne({username:other+"new"})
        assert.equal(renamed.email,undefined)
        // Give the disposable second account a legacy address to verify compatibility.
        await users.updateOne({_id:renamed._id},{$set:{email}})
        assert.equal((await login(outsider,email.toUpperCase(),password)).status(),200)
        console.log("Two email-free accounts, duplicate rejection, rename, legacy login passed")
        for (const id of reportIds) {
            const url = origin + "/api/analysis/" + id
            assert.equal(
                (
                    await outsider.request.patch(url + "/tracking", {
                        data: { index: 0, status: "ignored", version: 0 },
                    })
                ).status(),
                404,
            )
            assert.equal(
                (
                    await outsider.request.post(url + "/verify", {
                        data: { url: "https://example.com/", version: 0 },
                    })
                ).status(),
                404,
            )
            const denied = await outsider.request.get(url)
            assert.ok([403, 404].includes(denied.status()))
            assert.equal((await denied.json()).analysis, undefined)
        }
        const privatePage = await outsider.newPage()
        await privatePage.goto(comparison)
        await privatePage.getByText(/Unable to open both reports/).waitFor()
        assert.equal(await privatePage.getByText("QA report 89").count(), 0)
        console.log("Wrong password rejected, username login and cross-account isolation passed")
        const sameSession = await context.newPage()
        await sameSession.goto(comparison)
        await sameSession.getByText("+27", { exact: true }).first().waitFor()
        const replay = await browser.newContext({ storageState: await context.storageState() })
        await page.locator('button[aria-haspopup="menu"]').first().click()
        await page.getByText("Logout", { exact: true }).click()
        await page.waitForURL(/\/(login)?$/)
        await sameSession.waitForURL("**/login")
        assert.deepEqual(errors, [])
        for (const ctx of [context, replay]) {
            assert.equal((await ctx.request.get(origin + "/api/auth/getUser")).status(), 401)
            assert.equal((await ctx.request.get(origin + "/api/analysis/history")).status(), 401)
        }
        const active = await second.request.get(origin + "/api/auth/getUser")
        assert.equal(active.status(), 200)
        const profile = (await active.json()).user
        assert.equal(profile.password, undefined)
        assert.equal(profile.revokedSessions, undefined)
        console.log("Logout revoked the original session and preserved independent sessions")
    } finally {
        await browser.close()
        const fixtures = await users.find({username:{$in:[username,other,other+"new"]}}).select("+password")
        for (const account of fixtures) {
            if(!await bcrypt.compare(password,account.password))continue
            const filter = { user: account._id, title: { $in: ["QA report 62", "QA report 89"] } }
            const ids = await designs.distinct("_id", filter)
            await reports.deleteMany({ design: { $in: ids } })
            await designs.deleteMany(filter)
            await users.deleteOne({ _id: account._id, username: account.username })
        }
        console.log("Disposable records removed", fixtures.length)
    }
}
run()
    .catch((error) => {
        console.error(
            error.name,
            error.message.slice(0, 320),
            error.stack.split("\n").find((line) => line.includes("live-compare.js")),
        )
        process.exitCode = 1
    })
    .finally(() => mongoose.disconnect())
