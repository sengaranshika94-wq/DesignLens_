const mongoose = require("mongoose")

const designSchema = new mongoose.Schema(
    {
        user: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "users",
            required: true,
        },
        title: {
            type: String,
            required: true,
            trim: true,
        },
        sourceHost: String,
        pageKey: {type:String,select:false},
        finalKey: {type:String,select:false},
        targetKeys: {type:[String],default:undefined,select:false},
        system: mongoose.Schema.Types.Mixed,
        fixStudio: mongoose.Schema.Types.Mixed,
        fixImages: {type:mongoose.Schema.Types.Mixed,select:false},
        audit: mongoose.Schema.Types.Mixed,
        device: { type: String, enum: ["desktop", "mobile"] },
        captureGroup: { type: String, select: false },
        truncated: Boolean,
        captureElements: { type: [Object], select: false, default: undefined },
        retryAt: Date,
        retryCount: { type: Number, select: false },
        runId: { type: mongoose.Schema.Types.ObjectId, select: false },
        analysisJob: { type: String, select: false },
        imagekitFileId: { type: String, select: false },
        imageDigest: { type: String, select: false },
        screenshotUrl: {
            type: String,
            default: "",
        },
        status: {
            type: String,
            enum: ["pending", "queued", "analyzing", "completed", "failed", "deleting"],
            default: "pending",
        },
    },
    { timestamps: true },
)

// Abandoned jobs can be reclaimed after ten minutes.
designSchema.statics.available = () => {
    return { $or: [{ status: { $ne: "analyzing" } }, { updatedAt: { $lt: new Date(Date.now() - 600000) } }] }
}

designSchema.index({user:1,pageKey:1,device:1})
designSchema.index({ status: 1, retryAt: 1 })
designSchema.index({ status: 1, updatedAt: 1 })
designSchema.index({ user: 1, createdAt: -1, _id: -1 })

const designModel = mongoose.model("designs", designSchema)

module.exports = designModel
