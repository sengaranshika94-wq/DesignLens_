const { randomUUID } = require("node:crypto")
const { CaptureError } = require("./publicPage")
const { failure } = require("../config/log")

// Short-lived progress only. Captured designs are durable in normal History.
// Never put input URLs, screenshots, or provider errors in this map.
const jobs = new Map()
let shared
if (process.env.VERCEL === "1") {
    const { sharedJobs, record } = require("./sharedJobs")
    shared = sharedJobs(record, require("@vercel/functions").waitUntil)
}

async function outcome(work, progress) {
    try {
        const { design, verification } = await work(progress)
        return { result: { design: { _id: design._id }, verification } }
    } catch (error) {
        if (!(error instanceof CaptureError)) failure("capture_job_failed", error)
        return {
            error:
                error instanceof CaptureError
                    ? { status: error.status, message: error.message }
                    : { status: 500, message: "Capture failed. Check History before trying again." },
        }
    }
}

function start(owner, work) {
    if (shared) return shared.start(owner, (progress) => outcome(work, progress))
    const id = randomUUID()
    const job = { owner: String(owner), stage: "loading", started: Date.now() }
    jobs.set(id, job)
    job.done = outcome(work, (stage, position, waitMs) => {
        job.stage = stage
        job.position = position || undefined
        if (waitMs !== undefined) job.waitMs = waitMs
    })
        .then((result) => Object.assign(job, result))
        .finally(() => {
            const timer = setTimeout(() => jobs.delete(id), 120000)
            timer.unref()
        })
    return id
}

function status(req, res) {
    if (shared) return shared.read(req.params.job, req.user.id).then((job) => respond(job, req, res))
    return respond(jobs.get(req.params.job), req, res)
}
function respond(job, req, res) {
    res.set("Cache-Control", "no-store")
    if (!job || job.owner !== String(req.user.id))
        return res
            .status(404)
            .json({ message: "Capture session expired. Check History for the saved design." })
    if (job.error) return res.status(job.error.status).json({ message: job.error.message })
    if (job.result) return res.status(200).json({ ...job.result, waitMs: job.waitMs })
    return res
        .status(202)
        .json({
            stage: job.stage,
            position: job.position,
            waitMs: job.waitMs,
            elapsedMs: Date.now() - job.started,
        })
}

function drain() {
    return Promise.allSettled(Array.from(jobs.values(), (job) => job.done))
}

module.exports = { start, status, drain }
