const mongoose = require("mongoose")

const score = { type: Number, required: true, min: 0, max: 100 }
const feedback = {
    category: { type: String, required: true },
    title: { type: String, required: true },
    description: { type: String, required: true },
}
const issue = {
    ...feedback,
    severity: { type: String, lowercase: true, enum: ["high", "medium", "low"], required: true },
    whyItMatters: String,
    recommendation: String,
    element: { tag: String, label: String, w: Number, h: Number },
    source: { type: String, enum: ["verified", "review", "ai"] },
    confidence: { type: Number, min: 1, max: 3 },
    rule: String,
    measurement: String,
    cssFix: String,
    pageWide: Boolean,
    position: {
        type: new mongoose.Schema({ x: score, y: score }, { _id: false }),
        required() {
            return !this.pageWide
        },
    },
}

const analysisSchema = new mongoose.Schema(
    {
        feedbackKey: {type:String,select:false,index:true,sparse:true},
        tracking: {type:mongoose.Schema.Types.Mixed,select:false},
        trackingVersion: {type:Number,select:false},
        scoreMethod: String,
        reusedFeedback: Boolean,
        preview: { type: mongoose.Schema.Types.Mixed, select: false },
        previewStarted: {type: Date, select:false},
        previewStyle: String,
        shareToken: { type: String, select: false, unique: true, sparse: true },
        design: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "designs",
            required: true,
        },

        overallScore: score,
        summary: { type: String, default: "" },
        categoryScores: {
            visualDesign: score,
            ux: score,
            accessibility: score,
            typography: score,
            layout: score,
            consistency: score,
        },
        strengths: [new mongoose.Schema(feedback, { _id: false })],
        issues: [new mongoose.Schema(issue, { _id: false })],
    },
    {
        timestamps: true,
    },
)

analysisSchema.index({ design: 1, createdAt: -1, _id: -1 })

const analysisModel = mongoose.model("analyses", analysisSchema)

module.exports = analysisModel
