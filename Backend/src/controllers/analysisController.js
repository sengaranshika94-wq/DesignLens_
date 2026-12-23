const { failure } = require("../config/log")
const { randomUUID } = require("node:crypto")
const designModel = require("../models/designModel")
const { simulator } = require("../services/scoring")
const jobs = require("../services/analysisJobs")
const analysisModel = require("../models/analysisModel")

async function analyzeDesignController(req, res) {
    const owner = { _id: req.params.designId, user: req.user.id }
    try {
        const result = await jobs.claim(owner)
        if (!result || result.superseded) {
            if (!(await designModel.exists(owner)))
                return res.status(404).json({ message: "Design not found" })
            return res
                .status(409)
                .json({ message: "Analysis is queued, running, or being deleted. Check History." })
        }
        if (result.processing) {
            res.set("Retry-After", "15")
            return res.status(202).json({ ...result, message: "Analysis is still running. Follow progress in History." })
        }
        if (result.queued) {
            res.set("Retry-After", String(Math.max(1, Math.ceil((result.retryAt - Date.now()) / 1000))))
            return res
                .status(202)
                .json({ ...result, message: "Screenshot saved. Automatic retry scheduled in History." })
        }
        return res.status(201).json({ message: "Design analyzed successfully", analysis: result.analysis })
    } catch (err) {
        failure("analysis_failed", err)
        return res
            .status(500)
            .json({ message: "We couldn't complete the analysis. Check History before retrying." })
    }
}

async function cancelRetry(req, res) {
    const cancelled = await jobs.cancel({ _id: req.params.designId, user: req.user.id })
    if (!cancelled) return res.status(409).json({ message: "No queued retry found. Refresh History." })
    return res.status(200).json({ message: "Automatic retry cancelled." })
}

// Fetches one saved analysis by its ID and makes sure it belongs to the logged-in user.
async function getAnalysis(req, res) {
    try {
        res.set("Cache-Control", "no-store")
        const analysis = await analysisModel
            .findById(req.params.id)
            .select("+shareToken +tracking +trackingVersion")
            .populate({ path: "design", select: "+captureGroup +pageKey" }) //Find this analysis and also fetch the Design document that this analysis belongs to

        if (!analysis?.design) {
            return res.status(404).json({
                message: "Analysis not found",
            })
        }

        // Make sure this analysis belongs to the logged-in user
        if (analysis.design.user.toString() !== req.user.id) {
            // Check whether that Design belongs to the currently logged-in user.
            return res.status(403).json({
                message: "Access denied",
            })
        }

        const result = analysis.toObject()
        result.canRescan=Boolean(result.design.pageKey)
        delete result.design.pageKey
        result.simulator=simulator(result)
        const group = result.design.captureGroup
        delete result.design.captureGroup
        if (group) {
            const peer = await designModel
                .findOne({
                    user: req.user.id,
                    captureGroup: group,
                    device: result.design.device === "mobile" ? "desktop" : "mobile",
                    status: { $ne: "deleting" },
                })
                .sort({ createdAt: -1 })
                .select("_id device")
            if (peer) {
                const other = await analysisModel
                    .findOne({ design: peer._id })
                    .sort({ createdAt: -1 })
                    .select("_id")
                if (other) result.companion = { device: peer.device, id: other._id }
            }
        }
        return res.status(200).json({
            message: "Analysis fetched successfully",
            analysis: result,
        })
    } catch (err) {
        failure("get_analysis_error", err)

        return res.status(500).json({
            message: "Failed to fetch analysis",
        })
    }
}

// Fetches all analyses belonging to a specific design, with the newest analysis first
async function getDesignAnalyses(req, res) {
    try {
        const design = await designModel.findOne({
            _id: req.params.designId,
            user: req.user.id,
        })

        if (!design) {
            return res.status(404).json({
                message: "Design not found",
            })
        }

        // Find all analyses that belong to this particular Design, and show the newest analysis first.
        const analyses = await analysisModel
            .find({
                design: design._id,
            })
            .sort({ createdAt: -1, _id: -1 })
            .skip(req.paging.skip)
            .limit(req.paging.limit)

        return res.status(200).json({
            message: "Analyses fetched successfully",
            analyses,
        })
    } catch (err) {
        failure("get_design_analyses_error", err)

        return res.status(500).json({
            message: "Failed to fetch analyses",
        })
    }
}

async function setSharing(req, res) {
    res.set("Cache-Control", "no-store")
    const analysis = await analysisModel.findById(req.params.id).select("design")
    if (
        !analysis ||
        !(await designModel.exists({
            _id: analysis.design,
            user: req.user.id,
            status: { $ne: "deleting" },
        }))
    ) {
        return res.status(404).json({ message: "Report not found." })
    }
    const shareToken = req.method === "POST" ? randomUUID() : null
    const result = await analysisModel.updateOne(
        { _id: analysis._id, design: analysis.design },
        shareToken ? { $set: { shareToken } } : { $unset: { shareToken: 1 } },
    )
    if (!result.matchedCount) return res.status(404).json({ message: "Report not found." })
    res.json({ shareToken })
}

async function readShared(req, res) {
    res.set({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" })
    const { token } = req.params
    const missing = { message: "This link is invalid or has been revoked." }
    if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(token)) {
        return res.status(404).json(missing)
    }
    const analysis = await analysisModel
        .findOne({ shareToken: token })
        .select("design createdAt overallScore scoreMethod categoryScores summary strengths issues -_id")
        .populate({
            path: "design",
            match: { status: { $ne: "deleting" } },
            select: "title screenshotUrl sourceHost device truncated audit -_id",
        })
    if (!analysis?.design) return res.status(404).json(missing)
    res.json({ analysis })
}

module.exports = {
    setSharing,
    readShared,
    analyzeDesignController,
    cancelRetry,
    getAnalysis,
    getDesignAnalyses,
}
