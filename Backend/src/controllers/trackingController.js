const reports = require("../models/analysisModel")
const designs = require("../models/designModel")
const { captureWebsite } = require("../services/capture")
const { publicURL, CaptureError } = require("../services/publicPage")
const { pageKey, supported, evaluate } = require("../services/verification")

const states = new Set(["open", "in_progress", "ready", "ignored", "resolved"])
const fields = "design issues +tracking +trackingVersion"
function versionFilter(report) {
    return {
        _id: report._id,
        design: report.design,
        trackingVersion: report.trackingVersion ?? { $exists: false },
    }
}
async function commit(report, changes) {
    const result = await reports.updateOne(
        versionFilter(report),
        {
            $set: Object.fromEntries(Object.entries(changes).map(([i, state]) => ["tracking." + i, state])),
            $inc: { trackingVersion: 1 },
        },
        { timestamps: false },
    )
    if (!result.matchedCount) return null
    return {
        tracking: { ...report.tracking, ...changes },
        trackingVersion: (report.trackingVersion || 0) + 1,
    }
}

async function load(req, full = false) {
    const report = await reports.findById(req.params.id).select(fields).lean()
    if (!report) return null
    const design = await designs
        .findOne({ _id: report.design, user: req.user.id, status: { $ne: "deleting" } })
        .select(full ? "device +pageKey +finalKey +targetKeys +captureElements" : "_id")
        .lean()
    return design && { report, design }
}
const missing = (res) => res.status(404).json({ message: "Report unavailable." })
const conflict = (res) =>
    res
        .status(409)
        .json({ message: "Tracking changed elsewhere. Refresh the report to see the latest status." })

async function updateStatus(req, res) {
    const { index, status, version } = req.body || {}
    if (
        !Number.isSafeInteger(index) ||
        index < 0 ||
        !states.has(status) ||
        !Number.isSafeInteger(version) ||
        version < 0
    )
        return res.status(400).json({ message: "Invalid tracking update." })
    const data = await load(req)
    if (!data) return missing(res)
    const { report } = data
    if (!report.issues[index]) return res.status(400).json({ message: "Unknown finding." })
    if ((report.trackingVersion || 0) !== version) return conflict(res)
    const entry = { status, updatedAt: new Date() }
    const previous = report.tracking?.[index]?.verification
    if (previous) entry.verification = previous
    const result = await commit(report, { [index]: entry })
    return result ? res.json(result) : conflict(res)
}

async function prepareVerification(req, res, next) {
    const data = await load(req, true)
    if (!data) return missing(res)
    const { report, design } = data
    if (!design.pageKey) return res.status(400).json({ message: "This report has no saved page identity." })
    if ((report.trackingVersion || 0) !== req.body?.version) return conflict(res)
    if (
        !Object.entries(report.tracking || {}).some(
            ([i, item]) =>
                ["verified", "ready"].includes(item.status) && supported.has(report.issues[i]?.rule),
        )
    ) {
        return res.status(400).json({ message: "Mark a measured finding ready for verification first." })
    }
    try {
        const address = publicURL(req.body?.url).href
        if (pageKey(req.user.id, address) !== design.pageKey)
            return res
                .status(422)
                .json({ message: "Enter the exact original URL, including its path and query." })
        res.locals.verification = { address, report, design }
        return next()
    } catch (error) {
        if (error instanceof CaptureError) return res.status(error.status).json({ message: error.message })
        throw error
    }
}

async function verifyNow(req, res) {
    const { address, report, design } = res.locals.verification
    try {
        const snapshot = await captureWebsite(address, design.device, true)
        if (pageKey(req.user.id, snapshot.finalAddress) !== design.finalKey)
            return res
                .status(422)
                .json({ message: "This URL now redirects to a different page. Verification was skipped." })
        const result = await commit(report, evaluate(report, design, snapshot))
        return result ? res.json(result) : conflict(res)
    } catch (error) {
        if (error instanceof CaptureError) return res.status(error.status).json({ message: error.message })
        throw error
    }
}

async function autoVerify(user, identity, device, snapshot, started) {
    const summary = { passed: 0, failed: 0, uncertain: 0 }
    const matching = designs
        .find({ user, ...identity, device, status: { $ne: "deleting" } })
        .select("_id +captureElements +targetKeys")
        .lean()
    for await (const original of matching.cursor()) {
        const candidates = reports
            .find({ design: original._id, tracking: { $exists: true } })
            .select(fields)
            .lean()
        for await (const report of candidates.cursor()) {
            const changes = evaluate(report, original, snapshot)
            for (const i of Object.keys(changes))
                if (report.tracking[i].updatedAt > started) delete changes[i]
            if (!Object.keys(changes).length) continue
            if (!(await commit(report, changes))) {
                summary.unavailable = true
                continue
            }
            for (const entry of Object.values(changes)) summary[entry.verification.outcome]++
        }
    }
    return summary
}
module.exports = { updateStatus, prepareVerification, verifyNow, autoVerify }
