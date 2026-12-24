const mongoose = require("mongoose")
const { failure } = require("../config/log")

// Only progress and saved IDs cross invocations. Never store the submitted URL here.
const record = mongoose.model(
    "CaptureProgress",
    new mongoose.Schema({
        _id: String,
        owner: String,
        started: Number,
        stage: String,
        position: Number,
        waitMs: Number,
        error: Object,
        result: Object,
        expires: { type: Date, expires: 0 },
    }),
)

function sharedJobs(collection, retain) {
    async function start(owner, run) {
        const job = {
            _id: require("node:crypto").randomUUID(),
            owner: String(owner),
            started: Date.now(),
            stage: "loading",
            expires: new Date(Date.now() + 420000),
        }
        await collection.create(job)
        let pending = Promise.resolve()
        const progress = (stage, position, waitMs) => {
            const fields = { stage, position: position || null }
            if (waitMs !== undefined) fields.waitMs = waitMs
            pending = pending
                .then(() => collection.updateOne({ _id: job._id }, { $set: fields }))
                .catch((error) => failure("progress_update_failed", error))
        }
        retain(
            (async () => {
                const outcome = await run(progress)
                await pending
                await collection.updateOne(
                    { _id: job._id },
                    { $set: { ...outcome, expires: new Date(Date.now() + 120000) } },
                )
            })().catch((error) => failure("capture_completion_failed", error)),
        )
        return job._id
    }
    async function read(id, owner) {
        const job = await collection
            .findOne({ _id: id, owner: String(owner), expires: { $gt: new Date() } })
            .lean()
        if (job && !job.result && !job.error && Date.now() - job.started > 270000)
            job.error = { status: 504, message: "Capture interrupted. Check History before retrying." }
        return job
    }
    return { start, read }
}
module.exports = { record, sharedJobs }
