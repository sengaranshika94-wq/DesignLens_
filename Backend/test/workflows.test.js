const { test, before, after } = require("node:test")
const assert = require("node:assert/strict")
const { once } = require("node:events")
const jwt = require("jsonwebtoken")
const sharp = require("sharp")
process.env.MONGO_URI = "mongodb://127.0.0.1/test"
process.env.LOG_LEVEL = "silent"
process.env.IMAGEKIT_PVT_KEY = process.env.GEMINI_API_KEY = process.env.JWT_SECRET = "local-test"
const app = require("../src/app")
const designs = require("../src/models/designModel")
const analyses = require("../src/models/analysisModel")
const kit = require("../src/config/imagekit")
const ai = require("../src/config/gemini")
const user = "a".repeat(24)
const id = "b".repeat(24)
const users = require("../src/models/userModel")
const cookie = "token=" + jwt.sign({ id: user }, process.env.JWT_SECRET, { jwtid: "fixture", expiresIn: "1h" })
let server, base, png
const request = fetch
before(async () => {
    users.exists = async filter => filter._id === user && filter["revokedSessions.id"]?.$ne === "fixture"
    server = app.listen(0, "127.0.0.1")
    await once(server, "listening")
    base = "http://127.0.0.1:" + server.address().port + "/api"
    png = await sharp({ create: { width: 3, height: 3, channels: 3, background: "red" } })
        .png()
        .toBuffer()
})
after(() => server.close())

function send(path, body, method = "POST") {
    const headers = { cookie }
    if (body && !(body instanceof FormData)) {
        headers["Content-Type"] = "application/json"
        body = JSON.stringify(body)
    }
    return request(base + path, { method, body, headers })
}

function upload(bytes, title = "Design") {
    const data = new FormData()
    data.append("title", title)
    if (bytes) data.append("screenshot", new Blob([bytes], { type: "image/png" }), "pic.png")
    return send("/designs", data)
}

test("rejects invalid registration data and malformed IDs", async () => {
    for (const password of ["Ab1", "abcdefgh", "Ab1" + "x".repeat(70), {}]) {
        assert.equal(
            (await send("/auth/register", { username: "test", password })).status,
            400,
        )
    }
    assert.equal((await send("/analysis/invalid")).status, 400)
})

test("registration stores only the account name and hashed password", async (t) => {
    let saved
    t.mock.method(users, "findOne", async () => saved)
    t.mock.method(users, "create", async (data) => {
        saved = data
        return { ...data, _id: user }
    })
    const credentials = { username: "  tester  ", password: "Testing123" }
    const result = await send("/auth/register", credentials)
    assert.equal(result.status, 201)
    assert.deepEqual((await result.json()).user, { id: user, username: "tester" })
    assert.deepEqual(Object.keys(saved).sort(), ["password", "username"])
    assert.ok(await require("bcryptjs").compare(credentials.password, saved.password))
    assert.equal((await send("/auth/register", credentials)).status, 409)
})

test("login requests are limited per IP", async () => {
    for (let i = 0; i < 20; i++) assert.equal((await send("/auth/login", {})).status, 400)
    assert.equal((await send("/auth/login", {})).status, 429)
})

test("rejects missing, oversized and invalid images before storage", async (t) => {
    const spy = t.mock.method(kit.files, "upload", async () => {})
    assert.equal((await upload(null)).status, 400)
    assert.equal((await upload(png, "  ")).status, 400)
    assert.equal((await upload(png, "x".repeat(81))).status, 400)
    assert.equal((await upload("fake")).status, 400)
    assert.equal((await upload(Buffer.alloc(10485761))).status, 413)
    assert.equal(spy.mock.callCount(), 0)
})

test("stores the file ID and removes the upload on database failure", async (t) => {
    t.mock.method(kit.files, "upload", async () => ({ url: "https://example.org/image", fileId: "file" }))
    const remove = t.mock.method(kit.files, "delete", async () => {})
    let stored
    t.mock.method(designs, "create", async (data) => {
        if (stored) throw Error("simulated write failure")
        stored = data
        return new designs(data)
    })
    const response = await upload(png)
    assert.equal(response.status, 201)
    assert.equal(stored.imagekitFileId, "file")
    assert.equal((await response.json()).design.imagekitFileId, undefined)
    assert.equal((await upload(png)).status, 500)
    assert.deepEqual(remove.mock.calls[0].arguments, ["file"])
})

test("only the owner can claim a job and busy designs reject analysis and deletion", async (t) => {
    const claim = t.mock.method(designs, "findOneAndUpdate", () =>
        Object.assign(Promise.resolve(null), { select: async () => null }),
    )
    t.mock.method(designs, "exists", async () => true)
    assert.equal((await send("/analysis/" + id)).status, 409)
    assert.equal((await send("/designs/" + id, undefined, "DELETE")).status, 409)
    for (const call of claim.mock.calls) {
        const filter = call.arguments[0]
        assert.equal(filter.user, user)
        assert.equal(filter._id, id)
        assert.equal(filter.$or[0].status.$ne, "analyzing")
        assert.ok(filter.$or[1].updatedAt.$lt instanceof Date)
    }
})

test("slow analysis continues once while History receives a processing response", async t => {
    const jobs = require("../src/services/analysisJobs")
    let finish
    const work = new Promise(resolve => { finish = resolve })
    const claim = t.mock.method(jobs, "claim", () => jobs.respondWhileRunning(work, 5))
    const response = await send("/analysis/" + id)
    assert.equal(response.status, 202)
    assert.equal(response.headers.get("retry-after"), "15")
    const state = await response.json()
    assert.equal(state.processing, true)
    assert.equal(state.queued, true)
    finish("done")
    assert.equal(await work, "done")
    assert.equal(claim.mock.callCount(), 1)
    assert.equal(await jobs.respondWhileRunning(Promise.resolve("fast")), "fast")
    await assert.rejects(jobs.respondWhileRunning(Promise.reject(new Error("failed"))), /failed/)
})

test("simultaneous identical uploads share visual feedback but get distinct private reports", async t => {
    const jobs = require("../src/services/analysisJobs")
    const saved = new Map()
    t.mock.method(designs,"findOneAndUpdate",async (filter, update)=>({
        user, _id:filter._id, screenshotUrl:"mock",runId:update.$set.runId
    }))
    t.mock.method(designs,"updateOne", async ()=>({matchedCount:1}))
    t.mock.method(global,"fetch",async ()=>new Response(png,{headers:{"content-type":"image/png"}}))
    t.mock.method(analyses,"findOne",async ({feedbackKey})=>saved.get(feedbackKey))
    t.mock.method(analyses,"create",async data=>{
        saved.set(data.feedbackKey,{...data})
        return data
    })
    const model=t.mock.method(ai.models,"generateContent",async ()=>({
        text:JSON.stringify({overallScore:5,issues:[],strengths:[],summary:"Clean"})
    }))
    const results = await Promise.all([id,"c".repeat(24)].map(_id=>jobs.claim({_id,user})))
    assert.equal(model.mock.calls.length,1)
    const [a,b]=results.map(result=>result.analysis)
    assert.notEqual(String(a._id),String(b._id))
    assert.equal(a.overallScore,100)
    assert.equal(a.overallScore,b.overallScore)
    assert.notEqual(a.reusedFeedback,b.reusedFeedback)
    assert.equal(a.feedbackKey,undefined)
    assert.equal(b.feedbackKey,undefined)
})

test("failed analysis can retry the same design with a fresh job ID", async (t) => {
    const claim = t.mock.method(designs, "findOneAndUpdate", async () => ({ _id: id, screenshotUrl: "mock" }))
    const updates = t.mock.method(designs, "updateOne", async () => ({ matchedCount: 1 }))
    let attempt = 0
    t.mock.method(global, "fetch", async () => new Response(png, { status: ++attempt === 1 ? 503 : 200 }))
    t.mock.method(ai.models, "generateContent", async () => ({ text: '{"overallScore":85,"issues":[],"strengths":[]}' }))
    t.mock.method(analyses, "create", async (data) => data)
    assert.equal((await send("/analysis/" + id)).status, 500)
    assert.equal((await send("/analysis/" + id)).status, 201)
    assert.deepEqual(
        updates.mock.calls.map((c) => c.arguments[1].$set.status),
        ["failed", "completed"],
    )
    const jobs = updates.mock.calls.map((c) => c.arguments[0].analysisJob)
    assert.notEqual(jobs[0], jobs[1])
    assert.deepEqual(
        jobs,
        claim.mock.calls.map((c) => c.arguments[1].$set.analysisJob),
    )
})

test("deletion keeps retry information on provider failure and tolerates a missing file", async (t) => {
    const calls = []
    t.mock.method(designs, "findOneAndUpdate", () => ({
        select: async () => ({ _id: id, imagekitFileId: "file" }),
    }))
    t.mock.method(kit.files, "delete", async (file) => {
        calls.push(file)
        throw Object.assign(Error("simulated provider error"), { status: calls.length === 1 ? 503 : 404 })
    })
    t.mock.method(analyses, "deleteMany", async (filter) => calls.push(filter.design))
    t.mock.method(designs, "deleteOne", async (filter) => calls.push(filter.user))
    assert.equal((await send("/designs/" + id, undefined, "DELETE")).status, 503)
    assert.deepEqual(calls, ["file"])
    assert.equal((await send("/designs/" + id, undefined, "DELETE")).status, 200)
    assert.deepEqual(calls, ["file", "file", id, user])
})

test("legacy cleanup only deletes an exact match for the stored screenshot URL", async (t) => {
    const url = "https://example.org/old.png"
    t.mock.method(designs, "findOneAndUpdate", () => ({
        select: async () => ({ _id: id, screenshotUrl: url }),
    }))
    const files = [{ url: "https://example.org/other/old.png", fileId: "other" }]
    t.mock.method(kit.assets, "list", async () => files)
    const save = t.mock.method(designs, "updateOne", async () => ({}))
    const remove = t.mock.method(kit.files, "delete", async () => {})
    t.mock.method(analyses, "deleteMany", async () => {})
    t.mock.method(designs, "deleteOne", async () => {})
    assert.equal((await send("/designs/" + id, undefined, "DELETE")).status, 503)
    assert.equal(remove.mock.callCount(), 0)
    files.push({ url, fileId: "original" })
    assert.equal((await send("/designs/" + id, undefined, "DELETE")).status, 200)
    assert.equal(save.mock.calls[0].arguments[1].$set.imagekitFileId, "original")
    assert.deepEqual(remove.mock.calls[0].arguments, ["original"])
})

test("server only listens after a successful database connection", async (t) => {
    const listen = t.mock.method(app, "listen", () => new (require("node:events").EventEmitter)())
    const mongoose = require("mongoose")
    t.mock.method(require("dotenv"), "config", () => ({}))
    const originalCode = process.exitCode
    const entry = require.resolve("../server")
    try {
        let rejectConnection
        const connection = t.mock.method(
            mongoose,
            "connect",
            () =>
                new Promise((_resolve, reject) => {
                    rejectConnection = reject
                }),
        )
        require(entry)
        assert.equal(listen.mock.callCount(), 0)
        rejectConnection(Error("simulated failure"))
        await new Promise((resolve) => setImmediate(resolve))
        assert.equal(process.exitCode, 1)
        assert.equal(listen.mock.callCount(), 0)
        connection.mock.mockImplementation(async () => {})
        delete require.cache[entry]
        require(entry)
        await new Promise((resolve) => setImmediate(resolve))
        assert.equal(listen.mock.callCount(), 1)
    } finally {
        process.exitCode = originalCode
        delete require.cache[entry]
    }
})

test("the owner can share and revoke a report, anonymous readers only see report fields", async (t) => {
    const path = "/analysis/" + id + "/share"
    let token
    let owner = false
    t.mock.method(analyses, "findById", () => ({ select: async () => ({ _id: id, design: id }) }))
    t.mock.method(designs, "exists", async (filter) => owner && filter.user === user)
    t.mock.method(analyses, "updateOne", async (_, update) => {
        token = update.$set?.shareToken
        return { matchedCount: 1 }
    })
    t.mock.method(analyses, "findOne", (filter) => ({
        select(fields) {
            assert.equal(fields.includes("shareToken"), false)
            return {
                populate: async (options) => {
                    assert.equal(options.select, "title screenshotUrl sourceHost device truncated audit -_id")
                    assert.equal(options.match.status.$ne, "deleting")
                    return filter.shareToken === token ? { design: { title: "Audit" } } : null
                },
            }
        },
    }))
    assert.equal((await request(base + path, { method: "POST" })).status, 401)
    assert.equal((await send(path)).status, 404)
    assert.equal((await send(path, undefined, "DELETE")).status, 404)
    owner = true
    const result = await send(path)
    assert.equal(result.status, 200)
    const url = base + "/analysis/shared/" + (await result.json()).shareToken
    const shared = await request(url)
    assert.equal(shared.status, 200)
    assert.equal(shared.headers.get("cache-control"), "no-store")
    assert.equal((await shared.json()).analysis.design.title, "Audit")
    assert.equal((await send(path, undefined, "DELETE")).status, 200)
    assert.equal((await request(url)).status, 404)
})

test("history filters before paging and dashboard covers all completed audits", async (t) => {
    const { aggregate } = require("mingo")
    const { Types } = require("mongoose")
    const owned = new Types.ObjectId(user)
    const records = [
        { _id: 1, status: "failed", user: owned, title: "Home [1]", updatedAt: 55 },
        { _id: 2, status: "completed", user: owned, title: "Other" },
        { _id: 3, status: "deleting", user: owned, title: "Removed", updatedAt: 54 },
        { _id: 4, status: "failed", user: new Types.ObjectId(), title: "Private", updatedAt: 57 },
    ]
    const reports = Array.from({ length: 12 }, (_, i) => ({
        _id: i + 10,
        design: i < 9 ? 1 : i - 7,
        createdAt: i,
        overallScore: i * 10,
        issues: [{ category: i % 2 ? "ux" : "visualDesign", title: "omit" }],
        shareToken: "omit",
    }))
    t.mock.method(designs, "aggregate", (stages) => ({
        allowDiskUse: () =>
            aggregate(records, stages, {
                collectionResolver: (name) => (name === "designs" ? records : reports),
            }),
    }))
    const get = async (path) => {
        const response = await send("/analysis/" + path, undefined, "GET")
        assert.equal(response.status, 200)
        return response.json()
    }
    const first = await get("history?limit=3")
    assert.equal(first.total, 12)
    assert.deepEqual(
        first.unfinished.map((entry) => entry._id),
        [1, 3],
    )
    assert.deepEqual(
        first.analyses.map((entry) => entry._id),
        [19],
    )
    assert.ok(!JSON.stringify(first).includes("omit"))
    const next = await get("history?limit=3&page=2")
    assert.deepEqual(
        next.analyses.map((entry) => entry._id),
        [18, 17, 16],
    )
    const filtered = await get("history?q=%5B1%5D&category=Visual%20Design&page=2&limit=2")
    assert.equal(filtered.total, 5)
    assert.deepEqual(
        filtered.analyses.map((entry) => entry._id),
        [14, 12],
    )
    const stats = await get("dashboard")
    assert.equal(stats.total, 10)
    assert.equal(stats.totalIssues, 10)
    assert.equal(stats.averageScore, 45)
    assert.equal(stats.analyses.length, 7)
    assert.equal(stats.analyses[0].issueCount, 1)
    assert.equal((await get("history?q=missing")).total, 0)
    for (const query of ["limit=51", "page=0", "category=unknown", "q=a&q=b"]) {
        assert.equal((await send("/analysis/history?" + query, undefined, "GET")).status, 400)
    }
})

test("readiness, origin policy and request IDs", async () => {
    const health = await request(base + "/health")
    assert.equal(health.status, 200)
    assert.ok(health.headers.get("x-request-id"))
    assert.equal((await request(base + "/ready")).status, 503)
    assert.equal(
        (await request(base + "/auth/getUser", { headers: { origin: "https://untrusted.invalid" } })).status,
        403,
    )
})

test("configuration checks only identify missing keys", () => {
    const { validateEnvironment } = require("../src/config/runtime")
    assert.throws(() => validateEnvironment({}), /MONGO_URI/)
    assert.throws(() => validateEnvironment({ ...process.env, PORT: "invalid" }), /PORT/)
    assert.throws(() => validateEnvironment({ ...process.env, CORS_ORIGINS: "*" }), /CORS_ORIGINS/)
})

test("logout clears the cookie only on POST and unknown endpoints return JSON", async (t) => {
    t.mock.method(users, "updateOne", async () => ({ matchedCount: 1 }))
    const missing = await request(base + "/auth/logout")
    assert.equal(missing.status, 404)
    assert.equal((await missing.json()).message, "Endpoint not found.")
    const response = await send("/auth/logout")
    assert.equal(response.status, 200)
    assert.match(response.headers.get("set-cookie"), /token=;.*Expires=.*1970/i)
})

test("analysis schema validates score ranges and typed feedback", async () => {
    const categoryScores = {
        visualDesign: 90,
        ux: 80,
        typography: 80,
        consistency: 88,
        accessibility: 80,
        layout: 80,
    }
    const report = new analyses({
        design: id,
        overallScore: 90,
        categoryScores,
        issues: [
            {
                title: "Spacing",
                category: "layout",
                description: "Tight",
                severity: "High",
                position: { x: 0, y: 100 },
            },
        ],
    })
    await report.validate()
    assert.equal(report.issues[0].severity, "high")
    report.overallScore = 101
    report.categoryScores.ux = -1
    report.issues[0].position.x = 112
    report.issues[0].severity = "missing"
    await assert.rejects(report.validate(), error => Object.keys(error.errors).length === 4)
})

test("HTTP logs exclude share tokens, search text and cookie values", async (t) => {
    const log = t.mock.method(console, "info", () => {})
    process.env.LOG_LEVEL = "info"
    try {
        const response = await send("/analysis/shared/private-value?q=private-search", undefined, "GET")
        const entry = JSON.parse(log.mock.calls.at(-1).arguments[0])
        assert.equal(entry.status, 404)
        assert.equal(entry.requestId, response.headers.get("x-request-id"))
        assert.equal(entry.route, "/api/analysis/shared/:token")
        assert.ok(!JSON.stringify(entry).includes("private-"))
        assert.ok(!JSON.stringify(entry).includes(cookie.slice(6)))
    } finally {
        process.env.LOG_LEVEL = "silent"
    }
})

test("URL capture requires authentication and rejects non-public addresses before launch", async () => {
    const path = "/designs/capture"
    const { captureWebsite } = require("../src/services/capture")
    for (const device of ["tablet", null, ["desktop"], 1]) {
        await assert.rejects(captureWebsite("example.com", device), { status: 400 })
    }
    assert.equal((await send(path, { url: "example.com", captureGroup: "invalid" })).status, 400)
    const response = await request(base + path, { method: "POST" })
    assert.equal(response.status, 401)
    for (const url of ["file:///tmp/a", "http://localhost", "http://127.0.0.1", "https://example.com:8443", {}]) {
        assert.equal((await send(path, { url })).status, 400)
    }
})

test("public page validation handles mixed DNS, local aliases and unusual addresses", async () => {
    const { publicURL, resolveHost, publicAddress } = require("../src/services/publicPage")
    assert.equal(publicURL("example.com/path").href, "https://example.com/path")
    for (const url of ["http://0x7f000001", "http://[::1]", "ftp://example.com", "https://a:b@example.com", "http://a.local."]) {
        assert.throws(() => publicURL(url))
    }
    for (const ip of ["::1", "::ffff:10.0.0.1", "100.64.0.1", "169.254.169.254", "192.168.0.7", "172.16.0.1", "fc00::2", "168.63.129.16"]) {
        assert.equal(publicAddress(ip), false)
    }
    const mixed = { resolve4: async () => ["93.184.216.34"], resolve6: async () => ["::1"] }
    await assert.rejects(resolveHost("example.com", mixed))
    assert.equal(await resolveHost("example.com", { ...mixed, resolve6: async () => [] }), "93.184.216.34")
})

test("measured elements override guessed positions and unmatched markers use validated coordinates", () => {
    const { positionIssue } = require("../src/services/ai.service")
    const { cleanElements } = require("../src/services/browserRender")
    const elements = cleanElements([{ tag: "button", label: "Explore", x: 45, y: 20, w: 12, h: 7 },
        { tag: "p", label: "Bad", x: -1, y: 5, w: 4, h: 5 }])
    assert.equal(elements.length, 1)
    const guess = { position: { x: 10, y: 10 }, element: { label: "unverified" } }
    const matched = positionIssue({ ...guess, elementId: 1 }, elements)
    assert.deepEqual(matched.position, { x: 45, y: 20 })
    assert.equal(matched.element.label, "Explore")
    assert.deepEqual(positionIssue(guess, []), {position: guess.position})
    assert.equal(positionIssue({ position: { x: null, y: 55 } }, elements), null)
})

test("capture pins DNS and rejects a redirect to loopback before connecting", async (t) => {
    const { createReader } = require("../src/services/publicPage")
    const dns = require("node:dns").promises
    t.mock.method(dns, "resolve4", async () => ["93.184.216.34"])
    t.mock.method(dns, "resolve6", async () => [])
    const get = t.mock.method(require("node:https"), "get", (url, options, respond) => {
        options.lookup(url.hostname, options, (err, address) => {
            assert.ifError(err)
            assert.equal(address, "93.184.216.34")
        })
        const request = new (require("node:events").EventEmitter)()
        request.setTimeout = () => {}
        queueMicrotask(() => respond({
            statusCode: 302,
            headers: { location: "https://127.0.0.1/" },
            destroy() {},
        }))
        return request
    })
    const read = createReader(new AbortController().signal)
    await assert.rejects(read("https://example.com"), /public website/)
    assert.equal(get.mock.callCount(), 1)
})

test("a timed out model falls back to the next configured model", async (t) => {
    const { analyzeDesign } = require("../src/services/ai.service")
    const previous = process.env.GEMINI_MODELS
    t.after(() => {
        if (previous === undefined) delete process.env.GEMINI_MODELS
        else process.env.GEMINI_MODELS = previous
    })
    process.env.GEMINI_MODELS = "first,second"
    const calls = []
    t.mock.method(ai.models, "generateContent", async ({ model }) => {
        calls.push(model)
        if (model === "first") throw new DOMException("Timed out", "AbortError")
        return { text: '{"issues":[],"strengths":[]}' }
    })
    await analyzeDesign(Buffer.from("fixture"), "image/jpeg")
    assert.deepEqual(calls, ["first", "second"])
})

test("a floating dialog finding targets the obstruction instead of the logo", () => {
    const { positionIssue } = require("../src/services/ai.service")
    const logo = { id: 1, tag: "img", label: "Python", x: 19.51, y: 3.67 }
    const overlay = { id: 2, tag: "overlay", label: "Minimize", x: 50, y: 26.77 }
    const issue = {
        title: "Overlapping banner and navigation",
        description: "The floating dialog overlaps content.",
        elementId: 1,
        position: { x: 50, y: 27 },
    }
    const matched = positionIssue(issue, [logo, overlay])
    assert.equal(matched.element.tag, "overlay")
    assert.deepEqual(matched.position, { x: 50, y: 26.77 })
    assert.equal(positionIssue(issue, [logo]).element, undefined)
})

test("quoted text corrects mismatched IDs and ambiguous matches remain approximate", () => {
    const { positionIssue } = require("../src/services/ai.service")
    const link = { id: 2, tag: "a", label: "Domain Names", x: 15, y: 76 }
    const items = [{ id: 1, tag: "a", label: "Home", x: 10, y: 10 }, link]
    const issue = { elementId: 1, targetText: "domain  NAMES", position: { x: 16, y: 77 } }
    assert.deepEqual(positionIssue(issue, items).position, { x: 15, y: 76 })
    assert.deepEqual(positionIssue(issue, [...items, { ...link, id: 3 }]), { position: issue.position })
})

test("dense pages keep measurements from the top through the footer", () => {
    const { cleanElements } = require("../src/services/browserRender")
    const links = Array.from({ length: 300 }, (_, i) => ({
        tag: "a", label: String(i), x: 50, y: i / 3, w: 12, h: 0.2,
    }))
    const result = cleanElements(links)
    assert.equal(result.length, 180)
    assert.equal(result[0].label, "0")
    assert.equal(result.at(-1).label, "299")
})

test("visible field captions contradict missing-label claims", () => {
    const { positionIssue } = require("../src/services/ai.service")
    const input = { id: 1, label: "Search:", tag: "input", hasCaption: true, x: 52, y: 97 }
    assert.equal(positionIssue({ title: "Unlabeled search input", elementId: 1 }, [input]), null)
    assert.equal(positionIssue({ title: "Search Input Lacks Visible Label", elementId: 1 }, [input]), null)
    assert.equal(positionIssue({ title: "Faint border", elementId: 1 }, [input]).element.tag, "input")
})

test("page-wide feedback saves without a misleading pin and local feedback requires coordinates", async () => {
    const { positionIssue } = require("../src/services/ai.service")
    const logo = { id: 1, tag: "a", label: "Hacker News", x: 13, y: 2 }
    const issue = positionIssue({
        title: "Unutilized screen space on desktop displays",
        description: "Empty margins on both sides",
        category: "layout", severity: "low", elementId: 1, position: { x: 13, y: 2 },
    }, [logo])
    assert.equal(issue.pageWide, true)
    assert.equal(issue.position, undefined)
    assert.equal(issue.element, undefined)
    const report = new analyses({ design: "0123456789abcdef01234567", overallScore: 75, issues: [issue] })
    await report.issues[0].validate()
    report.issues[0].pageWide = false
    await assert.rejects(report.issues[0].validate(), /position/)
})

test("quoted timestamps select the measured time in the correct card", () => {
    const { positionIssue } = require("../src/services/ai.service")
    const issue = { title: "Low contrast timestamp", description: "The '1 year ago' text is pale.", elementId: 2 }
    const elements = [
        { id: 1, tag: "time", label: "1 year ago", x: 45.6, y: 41.5 },
        { id: 2, tag: "h3", label: "Guide", x: 63.09, y: 42.72 },
        { id: 3, tag: "time", label: "1 year ago", x: 72.82, y: 41.5 },
    ]
    const result = positionIssue(issue, elements)
    assert.equal(result.element.tag, "time")
    assert.deepEqual(result.position, { x: 72.82, y: 41.5 })
})

test("temporary outage queues the saved image, then a single worker resumes it", async (t) => {
    const jobs = require("../src/services/analysisJobs")
    let time = Date.now()
    t.mock.method(Date, "now", () => time)
    const saved = { _id: id, user, screenshotUrl: "mock", device: "mobile" }
    t.mock.method(designs, "findOneAndUpdate", async (filter, update) => {
        if (!filter._id) {
            assert.equal(filter.$or[0].status, "queued")
            if (saved.status !== "queued") return null
        }
        Object.assign(saved, update.$set)
        return { ...saved }
    })
    t.mock.method(designs, "updateOne", async (filter, update) => {
        assert.equal(filter.analysisJob, saved.analysisJob)
        Object.assign(saved, update.$set)
        for (const key in update.$unset) delete saved[key]
        return { matchedCount: 1 }
    })
    t.mock.method(global, "fetch", async () => new Response(png, { headers: { "content-type": "image/png" } }))
    let calls = 0
    t.mock.method(ai.models, "generateContent", async () => {
        if (++calls <= 3) throw { status: 503, headers: { "retry-after": "300" } }
        return { text: '{"overallScore":71,"issues":[],"strengths":[]}' }
    })
    t.mock.method(analyses, "findOne", async () => null)
    const create = t.mock.method(analyses, "create", async data => data)
    const response = await send("/analysis/" + id)
    assert.equal(response.status, 202)
    assert.equal((await response.json()).queued, true)
    assert.equal(saved.status, "queued")
    assert.equal(saved.retryAt.getTime(), time + 300000)
    assert.equal(create.mock.callCount(), 0)
    const run = saved.runId
    await jobs.runDue()
    assert.equal(calls, 3)
    time += 301000
    await Promise.all([jobs.runDue(), jobs.runDue()])
    assert.equal(calls, 4)
    assert.equal(create.mock.callCount(), 1)
    assert.equal(create.mock.calls[0].arguments[0]._id, run)
    assert.equal(saved.status, "completed")
    assert.equal(saved.retryAt, undefined)
    assert.equal(saved.runId, undefined)
})

test("recovery after an interrupted completion reuses the saved report", async (t) => {
    const jobs = require("../src/services/analysisJobs")
    t.mock.method(designs, "findOneAndUpdate", async (filter) => {
        assert.equal(filter.$or[1].status, "analyzing")
        return { _id: id, user, runId: "original" }
    })
    t.mock.method(analyses, "findOne", async (filter) => {
        assert.deepEqual(filter, { _id: "original", design: id })
        return { _id: "original" }
    })
    const create = t.mock.method(analyses, "create", async () => {})
    t.mock.method(designs, "updateOne", async () => ({ matchedCount: 1 }))
    assert.equal((await jobs.runDue()).analysis._id, "original")
    assert.equal(create.mock.callCount(), 0)
})

test("cancellation targets only the owner's queued job and retains the screenshot", async (t) => {
    const path = "/analysis/" + id + "/retry"
    assert.equal((await request(base + path, { method: "DELETE" })).status, 401)
    let matchedCount = 1
    t.mock.method(designs, "updateOne", async (filter, update) => {
        assert.deepEqual(filter, { user, _id: id, status: "queued" })
        assert.equal(update.$set.status, "pending")
        assert.equal(update.$unset.runId, 1)
        assert.equal(update.$unset.screenshotUrl, undefined)
        return { matchedCount }
    })
    assert.equal((await send(path, undefined, "DELETE")).status, 200)
    matchedCount = 0
    assert.equal((await send(path, undefined, "DELETE")).status, 409)
})

test("persistent outages end in a manual retry state after the scheduled attempts", async (t) => {
    const jobs = require("../src/services/analysisJobs")
    let time = Date.now() + 3600000
    t.mock.method(Date, "now", () => time)
    let count = 1
    const states = []
    t.mock.method(designs, "findOneAndUpdate", async () => ({
        _id: id, user, retryCount: count, screenshotUrl: "mock", runId: id,
    }))
    t.mock.method(designs, "updateOne", async (_, update) => {
        states.push(update.$set)
        return { matchedCount: 1 }
    })
    t.mock.method(analyses, "findOne", async () => null)
    t.mock.method(global, "fetch", async () => new Response(png))
    t.mock.method(ai.models, "generateContent", async () => {
        throw { status: 503, headers: { "retry-after": "160" } }
    })
    for (const seconds of [300, 900]) {
        const result = await jobs.runDue()
        assert.equal(result.retryAt.getTime(), time + seconds * 1000)
        time += seconds * 1000
        count++
    }
    await assert.rejects(jobs.runDue(), { code: "AI_TEMPORARILY_UNAVAILABLE" })
    assert.deepEqual(states.map(s => s.status), ["queued", "queued", "failed"])
})

test("Lighthouse summaries retain zero metrics and omit unsupported scores and raw data", () => {
    const { summarize } = require("../src/services/siteAudit")
    const lab = summarize({
        categories: { seo: { score: 0.83, auditRefs: [{ id: "title" }] }, performance: { score: null } },
        audits: {
            title: { score: 0, title: "Missing title", description: "Add a title", details: { raw: "private" } },
            "total-blocking-time": { numericValue: 0 },
        },
    })
    assert.deepEqual(lab.scores, { seo: 83 })
    assert.deepEqual(lab.metrics, { "total-blocking-time": 0 })
    assert.equal(lab.findings.length, 1)
    assert.equal(JSON.stringify(lab).includes("private"), false)
    assert.throws(() => summarize({ runtimeError: { code: "NO_FCP" } }))
})

test("redesign generation is owner-only, validates styles and reuses a saved concept", async (t) => {
    const path = "/analysis/" + id + "/preview"
    assert.equal((await request(base + path, {method:"POST"})).status,401)
    assert.equal((await send(path,{style:"constructor"})).status,400)
    let owned = false
    t.mock.method(analyses, "findById", () => ({
        select: () => ({populate: async opts => {
            assert.equal(opts.match.user, user)
            return { design: owned ? {screenshotUrl:"mock"} : null, preview: {style:"balanced",image:"test"} }
        }}),
    }))
    assert.equal((await send(path,{})).status,404)
    owned = true
    const response = await send(path,{})
    assert.equal(response.status,200)
    assert.equal((await response.json()).preview.image,"test")
    assert.equal(response.headers.get("cache-control"),"no-store")
    t.mock.method(analyses,"updateOne",async()=>({matchedCount:0}))
    assert.equal((await send(path,{style:"bold"})).status,409)
})

test("redesign handles image output and recovers from an exhausted image quota with a typed layout",async t=>{
    const {generatePreview}=require("../src/services/redesign")
    let calls=0
    t.mock.method(ai.models,"generateContent",async()=>{
        if(++calls===1)return {candidates:[{content:{parts:[{inlineData:{mimeType:"image/png",data:png.toString("base64")}}]}}]}
        if(calls===2)throw Object.assign(new Error("quota"),{status:429})
        return {text:JSON.stringify({headline:"Example",format:"unsafe",html:"<script>",items:["Docs"]})}
    })
    const photo=await generatePreview(png,[],"mobile","bold")
    assert.equal((await sharp(Buffer.from(photo.image,"base64")).metadata()).format,"jpeg")
    assert.match(photo.css,/--accent/)
    const concept=await generatePreview(png,[],"desktop","editorial")
    assert.equal(Object.hasOwn(concept,"image"),false)
    assert.equal(Object.hasOwn(photo,"layout"),false)
    assert.equal(concept.layout.format,"hero")
    assert.equal(concept.layout.html,undefined)
    assert.equal(concept.layout.headline,"Example")
})

test("protected routes reject expired, incomplete, revoked and invalid sessions", async () => {
    const tokens = [
        "invalid",
        jwt.sign({id:user},process.env.JWT_SECRET,{jwtid:"fixture",expiresIn:-1}),
        jwt.sign({id:user},process.env.JWT_SECRET,{expiresIn:300}),
        jwt.sign({id:user},process.env.JWT_SECRET,{jwtid:"revoked",expiresIn:300}),
        jwt.sign({id:"c".repeat(24)},process.env.JWT_SECRET,{jwtid:"fixture",expiresIn:300}),
    ]
    for(const token of tokens){
        const res=await request(base+"/analysis/history",{headers:{cookie:"token="+token}})
        assert.equal(res.status,401)
        assert.equal(res.headers.get("cache-control"),"no-store")
    }
})

test("preview images require the report owner and a valid combination", async t => {
    t.mock.method(analyses, "findById", () => ({ select: async () => ({ design: id }) }))
    const lookup = t.mock.method(designs.collection, "findOne", async (filter,options) => {
        assert.equal(String(filter.user), user)
        assert.equal(filter._id,id)
        assert.deepEqual(options.projection,{"fixImages.1":1})
        return null
    })
    const path="/analysis/"+id+"/fixes/"
    assert.equal((await send(path+"0",undefined,"GET")).status,404)
    assert.equal((await send(path+"16",undefined,"GET")).status,404)
    assert.equal((await send(path+"1",undefined,"GET")).status,404)
    assert.equal(lookup.mock.calls.length,1)
})

test("code generator requires an owned report and saved targets", async t=>{
    const path="/analysis/"+id+"/code"
    const model=t.mock.method(ai.models,"generateContent",async()=>{throw Error("unexpected model request")})
    let owned=false
    t.mock.method(analyses,"findById",()=>({select:()=>({populate:async ({match})=>{
        assert.equal(match.user,user)
        return {design:owned?{}:null,issues:[]}
    }})}))
    assert.equal((await request(base+path,{method:"POST"})).status,401)
    assert.equal((await send(path,{targets:["issue:0"]})).status,404)
    owned=true
    for(const targets of [[],["issue:0","issue:0"],["action:0"],["issue:-1"],["issue:0"],[{}]]){
        assert.equal((await send(path,{targets})).status,400)
    }
    assert.equal(model.mock.calls.length,0)
})

test("model output cannot override preview CSS or introduce arbitrary declarations", async t=>{
    const {generate,resolveTarget}=require("../src/services/codeGenerator")
    const report={design:{fixStudio:{actions:[{rule:"font",title:"Small",css:"font-size: 14px; line-height: 1.4;"}]}},issues:[{title:"Spacing"}]}
    const targets=["action:0","issue:0"].map(key=>resolveTarget(report,key))
    const declarations=[{property:"color",value:"red; display:none"},{property:"gap",value:"12px"},{property:"background-image",value:"url(bad)"},{property:"__proto__",value:"12px"}]
    t.mock.method(ai.models,"generateContent",async()=>({text:JSON.stringify({fixes:targets.map(({key})=>({key,name:"<div>",declarations}))})}))
    const [fixed,aiFix]=await generate(targets,"desktop")
    assert.deepEqual(fixed.styles,{"font-size":"14px","line-height":"1.4"})
    assert.equal(fixed.name,"fix")
    assert.deepEqual(aiFix.styles,{gap:"12px"})
})

test("code generation retries a dropped socket and an incomplete model response", async t => {
    const { generate } = require("../src/services/codeGenerator")
    let calls = 0
    t.mock.method(ai.models, "generateContent", async () => {
        calls++
        if (calls === 1) throw new Error("fetch failed", { cause: { code: "ECONNRESET" } })
        if (calls === 2) return { text: '{"fixes":[]}' }
        return { text: '{"fixes":[{"key":"action:0","name":"caption"}]}' }
    })
    const fixed = { "font-size": "14px" }
    const [result] = await generate([{ key: "action:0", fixed }], "desktop")
    assert.deepEqual(result.styles, fixed)
    assert.equal(calls, 3)
})

test("code generation recovers from a 503 followed by a timeout",async t=>{
    const {generate}=require("../src/services/codeGenerator")
    let count=0
    const model=t.mock.method(ai.models,"generateContent",async ()=>{
        const n=count++
        if (n < 2) throw Object.assign(new Error("temporary"),{status:n===0?503:504})
        return {text:JSON.stringify({fixes:[{key:"issue:0",name:"menu",declarations:[{property:"gap",value:"8px"}]}]})}
    })
    const [result]=await generate([{key:"issue:0",fixed:{}}],"desktop")
    assert.equal(model.mock.calls.length,3)
    assert.deepEqual(result.styles,{gap:"8px"})
})

test("tracking and rescan reject signed-out requests and reports owned by another account",async t=>{
    // Use a second account so URL validation requests in other tests do not consume its capture allowance.
    const other="d".repeat(24)
    const token=jwt.sign({id:other},process.env.JWT_SECRET,{jwtid:"tracking",expiresIn:"1h"})
    t.mock.method(users,"exists",async filter=>filter._id===other)
    t.mock.method(analyses,"findById",()=>({select:()=>({lean:async()=>({design:id,issues:[{}]})})}))
    t.mock.method(designs,"findOne",filter=>{
        assert.equal(filter.user,other)
        assert.equal(filter._id,id)
        return {select:()=>({lean:async()=>null})}
    })
    for(const [verb,route] of [["PATCH","tracking"],["POST","verify"]]){
        const path="/analysis/"+id+"/"+route
        assert.equal((await request(base+path,{method:verb})).status,401)
        assert.equal((await request(base+path,{method:verb,headers:{cookie:"token="+token,"Content-Type":"application/json"},body:JSON.stringify({index:0,status:"ready",version:0})})).status,404)
    }
})

test("screenshot parts use upload IDs, enforce owner and order, then validate the assembled file", async t => {
    const uploads = require("mongoose").model("UploadParts")
    let upload
    t.mock.method(uploads, "create", async data => { upload = data })
    t.mock.method(uploads, "findOneAndDelete", async filter => {
        assert.equal(filter.owner, user)
        assert.equal(filter._id, upload._id)
        assert.equal(filter.next, 1)
        assert.equal(filter.mime, upload.mime)
        return upload
    })
    t.mock.method(kit.files, "upload", async ({file}) => {
        assert.deepEqual(Buffer.from(file, "base64"), png)
        return {url: "https://example.org/image", fileId: "file"}
    })
    t.mock.method(designs, "create", async data => new designs(data))
    const part = (route, body) => request(base + "/designs/parts/" + route, {
        method: "POST", body, headers: { cookie, "Content-Type": "image/png", "X-Design-Name": "QA%20image" },
    })
    const first = await part("new/0", png.subarray(0, 20))
    assert.equal(first.status, 202)
    const { id } = await first.json()
    const last = await part(id + "/1?final=1", png.subarray(20))
    assert.equal(last.status, 201)
    assert.equal((await last.json()).design.title, "QA image")
})

test("separate API invocations share capture progress and isolate owners", async () => {
    const { sharedJobs } = require("../src/services/sharedJobs")
    let entry, pending, finish
    const collection = {
        async create(job) { entry = { ...job } },
        async updateOne(filter, update) {
            assert.equal(filter._id, entry._id)
            Object.assign(entry, update.$set)
        },
        findOne(filter) {
            return { lean: async () => filter.owner === entry.owner && filter._id === entry._id ? entry : null }
        },
    }
    const producer = sharedJobs(collection, promise => { pending = promise })
    const reader = sharedJobs(collection)
    const job = await producer.start(user, progress => {
        progress("queued", 1)
        progress("rendering", 0, 310)
        return new Promise(resolve => { finish = resolve })
    })
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(await reader.read(job, "other"), null)
    assert.equal((await reader.read(job, user)).stage, "rendering")
    finish({ result: { design: { _id: id } } })
    await pending
    assert.equal((await reader.read(job, user)).result.design._id, id)
    assert.equal(entry.waitMs, 310)
})
