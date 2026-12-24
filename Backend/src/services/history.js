const { Types } = require("mongoose")
const designs = require("../models/designModel")
const analyses = require("../models/analysisModel")

function pagination(req, res, next) {
    const { page = "1", limit = "12", q = "", category = "All" } = req.query
    const valid = (value) => typeof value === "string" && /^[1-9]\d{0,6}$/.test(value)
    if (
        !valid(page) ||
        !valid(limit) ||
        Number(limit) > 50 ||
        typeof q !== "string" ||
        q.length > 80 ||
        !["All", "Visual Design", "UX", "Accessibility", "Typography", "Layout", "Consistency"].includes(
            category,
        )
    ) {
        return res.status(400).json({ message: "Invalid page, limit, search or category." })
    }
    req.paging = { page: Number(page), limit: Number(limit), skip: (page - 1) * limit, q: q.trim(), category }
    next()
}

function pipeline(user, { q, category, skip, limit }, dashboard) {
    const owner = { user: new Types.ObjectId(user), status: { $ne: "deleting" } }
    if (q) owner.title = { $regex: q.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&"), $options: "i" }
    const design = {
        _id: "$_id",
        title: "$title",
        device: "$device",
        sourceHost: "$sourceHost",
        screenshotUrl: "$screenshotUrl",
        status: "$status",
        retryAt: "$retryAt",
    }
    const fields = { createdAt: 1, overallScore: 1, issueCount: { $size: { $ifNull: ["$issues", []] } } }
    if (!dashboard) {
        fields["issues.category"] = 1
        fields.trackingStatuses={$map:{input:{$objectToArray:{$ifNull:["$tracking",{}]}},as:"entry",in:"$$entry.v.status"}}
    }
    const stages = [
        { $match: owner },
        {
            $lookup: {
                from: analyses.collection.name,
                let: { designId: "$_id" },
                pipeline: [{ $match: { $expr: { $eq: ["$design", "$$designId"] } } }, { $project: fields }],
                as: "report",
            },
        },
        { $unwind: "$report" },
        { $replaceRoot: { newRoot: { $mergeObjects: ["$report", { design }] } } },
    ]
    if (category !== "All") {
        const pattern = category === "Visual Design" ? "visual[ _-]*design" : category
        stages.push({ $match: { "issues.category": { $regex: "^" + pattern + "$", $options: "i" } } })
    } else if (!dashboard) {
        // Keep failed re-runs alongside earlier completed reports.
        stages.push({
            $unionWith: {
                coll: designs.collection.name,
                pipeline: [
                    { $match: { ...owner, status: { $ne: "completed" } } },
                    { $project: { design, createdAt: "$updatedAt", unfinished: { $literal: true } } },
                ],
            },
        })
    }
    stages.push(
        { $sort: { createdAt: -1, _id: -1 } },
        {
            $facet: {
                entries: [{ $skip: skip }, { $limit: limit }],
                totals: dashboard
                    ? [
                          {
                              $group: {
                                  _id: null,
                                  total: { $sum: 1 },
                                  averageScore: { $avg: "$overallScore" },
                                  totalIssues: { $sum: "$issueCount" },
                              },
                          },
                      ]
                    : [{ $count: "total" }],
            },
        },
    )
    return stages
}

async function getHistory(req, res) {
    if (process.env.VERCEL === "1") {
        // A history refresh can recover a due retry even when the rendering host sleeps.
        const { failure } = require("../config/log")
        require("@vercel/functions").waitUntil(require("./analysisJobs").runDue(req.user.id)
            .catch(error => failure("retry_failed", error)))
    }
    const dashboard = req.route.path === "/dashboard"
    const paging = dashboard ? { page: 1, skip: 0, limit: 7, category: "All" } : req.paging
    const [result] = await designs.aggregate(pipeline(req.user.id, paging, dashboard)).allowDiskUse(true)
    const { total = 0, averageScore = 0, totalIssues = 0 } = result.totals[0] || {}
    const { page, limit } = paging
    const reports = result.entries.filter((entry) => !entry.unfinished)
    const unfinished = result.entries
        .filter((entry) => entry.unfinished)
        .map((entry) => ({ ...entry.design, updatedAt: entry.createdAt }))
    res.json({
        analyses: reports,
        unfinished,
        total,
        page,
        limit,
        ...(dashboard && { averageScore: Math.round(averageScore), totalIssues }),
    })
}

module.exports = { pagination, getHistory }
