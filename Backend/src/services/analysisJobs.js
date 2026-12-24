const { randomUUID } = require("node:crypto")
const { Types } = require("mongoose")
const designs = require("../models/designModel")
const reports = require("../models/analysisModel")
const { analyzeDesign } = require("./ai.service")
const { score, feedbackKey } = require("./scoring")
const { failure } = require("../config/log")

const delays = [60, 300, 900]
const clear = { analysisJob: 1, runId: 1, retryAt: 1, retryCount: 1 }
const projection = "+captureElements +runId +retryCount +imageDigest"
let unavailableUntil = 0
const pending = new Map()

// Serialize identical inputs until the first report is durable, including concurrent uploads.
async function saveReport(design, image, mimeType, background) {
    const key = design.user && feedbackKey(design, image)
    while (key && pending.has(key)) await pending.get(key)
    let release
    if (key)
        pending.set(
            key,
            new Promise((resolve) => {
                release = resolve
            }),
        )
    try {
        const previous = key && (await reports.findOne({ feedbackKey: key }, "issues summary strengths"))
        if (!previous && unavailableUntil > Date.now()) return null
        const data =
            previous ||
            (await analyzeDesign(image, mimeType, design.captureElements, design.device, background))
        if (!previous) unavailableUntil = 0
        const analysis = await reports.create({
            _id: design.runId,
            design: design._id,
            feedbackKey: key,
            reusedFeedback: Boolean(previous),
            ...score(design, data.issues),
            summary: data.summary,
            strengths: data.strengths,
            issues: data.issues,
        })
        const result = analysis.toObject ? analysis.toObject() : analysis
        delete result.feedbackKey
        return result
    } finally {
        if (key) {
            pending.delete(key)
            release()
        }
    }
}

async function claim(owner) {
    const job = { ...owner, status: "analyzing", analysisJob: randomUUID() }
    const design = await designs.findOneAndUpdate(
        {
            ...owner,
            status: { $nin: ["deleting", "queued"] },
            runId: { $exists: false },
            ...designs.available(),
        },
        {
            $set: {
                status: job.status,
                analysisJob: job.analysisJob,
                runId: new Types.ObjectId(),
                retryCount: 0,
            },
        },
        { returnDocument: "after", projection },
    )
    return design && respondWhileRunning(execute(design, job, false))
}

// The claim is durable at this point. Let History poll the original job
// before the hosted proxy can close a long-running analysis request.
async function respondWhileRunning(work, waitMs = 30000) {
    if (process.env.VERCEL === "1") require("@vercel/functions").waitUntil(work.catch(() => {}))
    let timer
    try {
        return await Promise.race([
            work,
            new Promise(resolve => {
                timer = setTimeout(() => {
                    work.catch(error => failure("continued_analysis_failed", error))
                    resolve({ queued: true, processing: true })
                }, waitMs)
            }),
        ])
    } finally {
        clearTimeout(timer)
    }
}

async function complete(job, analysis) {
    const result = await designs.updateOne(job, { $set: { status: "completed" }, $unset: clear })
    return result.matchedCount ? { analysis } : { superseded: true }
}

async function execute(design, job, background) {
    const count = design.retryCount || 0
    try {
        // A restart between report creation and job completion must not run Gemini twice.
        if (background) {
            const existing = await reports.findOne({ _id: design.runId, design: design._id })
            if (existing) return await complete(job, existing)
        }
        let image = require("./imageHandoff").take(design)
        let mimeType = "image/jpeg"
        if (!image) {
            const response = await fetch(design.screenshotUrl, { signal: AbortSignal.timeout(30000) })
            if (!response.ok) throw new Error("Failed to download screenshot")
            image = Buffer.from(await response.arrayBuffer())
            mimeType = response.headers.get("content-type")
        }
        const result = await saveReport(design, image, mimeType, background)
        if (!result) return await queue(job, count, new Date(unavailableUntil))
        return await complete(job, result)
    } catch (error) {
        if (error.code === "AI_TEMPORARILY_UNAVAILABLE") {
            const retrySeconds = Math.max(60, error.retryAfter || 0)
            unavailableUntil = Math.max(unavailableUntil, Date.now() + retrySeconds * 1000)
            if (count < delays.length) {
                return queue(
                    job,
                    count + 1,
                    new Date(Math.max(unavailableUntil, Date.now() + delays[count] * 1000)),
                )
            }
        }
        // Keep the durable run ID if persistence was interrupted. The stale-job
        // recovery pass can finish the same report after the database reconnects.
        if (error.code !== 11000 && !error.name?.startsWith("Mongo")) {
            await designs.updateOne(job, { $set: { status: "failed" }, $unset: clear })
        }
        throw error
    }
}

async function queue(job, retryCount, retryAt) {
    const result = await designs.updateOne(job, {
        $set: { status: "queued", retryAt, retryCount },
        $unset: { analysisJob: 1 },
    })
    return result.matchedCount ? { queued: true, retryAt } : { superseded: true }
}

async function runDue(owner) {
    if (Date.now() < unavailableUntil) return
    const analysisJob = randomUUID()
    const design = await designs.findOneAndUpdate(
        {
            ...(owner ? { user: owner } : {}),
            runId: { $exists: true },
            $or: [
                { status: "queued", retryAt: { $lte: new Date() } },
                { status: "analyzing", updatedAt: { $lt: new Date(Date.now() - 600000) } },
            ],
        },
        { $set: { status: "analyzing", analysisJob }, $unset: { retryAt: 1 } },
        { sort: { retryAt: 1 }, returnDocument: "after", projection },
    )
    if (!design) return
    return execute(design, { _id: design._id, user: design.user, status: "analyzing", analysisJob }, true)
}

async function cancel(owner) {
    const result = await designs.updateOne(
        { ...owner, status: "queued" },
        {
            $set: { status: "pending" },
            $unset: clear,
        },
    )
    return result.matchedCount > 0
}

function startWorker() {
    let current
    const tick = () => {
        if (current) return
        current = runDue()
            .catch((error) => failure("analysis_recovery_failed", error))
            .finally(() => {
                current = null
            })
    }
    const timer = setInterval(tick, 15000)
    timer.unref()
    tick()
    return () => {
        clearInterval(timer)
        return current
    }
}

module.exports = { respondWhileRunning, claim, runDue, cancel, startWorker }
