const { randomUUID } = require("node:crypto")
const { CaptureError } = require("./publicPage")
const { failure } = require("../config/log")

// Short-lived progress only. Captured designs are durable in normal History.
// Never put input URLs, screenshots, or provider errors in this map.
const jobs = new Map()
function start(owner, work) {
    const id = randomUUID()
    const job = { owner: String(owner), stage: "loading", started: Date.now() }
    jobs.set(id, job)
    job.done = Promise.resolve()
        .then(() => work((stage, position, waitMs) => {
            job.stage = stage
            job.position = position || undefined
            if (waitMs !== undefined) job.waitMs = waitMs
        }))
        .then(({ design, verification }) => {
            job.result = { design: { _id: design._id }, verification }
        })
        .catch(error => {
            if (!(error instanceof CaptureError)) failure("capture_job_failed", error)
            job.error = error instanceof CaptureError
                ? { status: error.status, message: error.message }
                : { status: 500, message: "Capture failed. Check History before trying again." }
        })
        .finally(() => {
            const timer = setTimeout(() => jobs.delete(id), 120000)
            timer.unref()
        })
    return id
}

function status(req, res) {
    const job = jobs.get(req.params.job)
    res.set("Cache-Control", "no-store")
    if (!job || job.owner !== String(req.user.id))
        return res.status(404).json({ message: "Capture session expired. Check History for the saved design." })
    if (job.error) return res.status(job.error.status).json({ message: job.error.message })
    if (job.result) return res.status(200).json({ ...job.result, waitMs: job.waitMs })
    return res.status(202).json({ stage: job.stage, position: job.position, waitMs: job.waitMs, elapsedMs: Date.now() - job.started })
}

function drain() {
    return Promise.allSettled(Array.from(jobs.values(), job => job.done))
}

module.exports = { start, status, drain }
