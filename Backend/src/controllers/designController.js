const { failure } = require("../config/log")
const designModel = require("../models/designModel")
const imagekit = require("../config/imagekit")

const analysisModel = require("../models/analysisModel")
const { randomUUID, createHash } = require("node:crypto")

const { captureWebsite } = require("../services/capture")
const { pageKey }=require("../services/verification")
const { autoVerify }=require("./trackingController")
const { publicURL,CaptureError } = require("../services/publicPage")

async function captureDesign(req, res) {
    const { url, title = "", device = "desktop", captureGroup } = req.body || {}
    if (captureGroup !== undefined && (typeof captureGroup !== "string" ||
        !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(captureGroup))) {
        return res.status(400).json({ message: "Invalid capture group." })
    }
    if (typeof title !== "string" || title.trim().length > 80) {
        return res.status(400).json({ message: "Design name must be 80 characters or less." })
    }
    const run = async progress => {
        const started=new Date()
        // Upload the validated original while Chromium renders previews and runs axe.
        // Retain ownership until storeDesign takes over, including a lightweight retry.
        const uploads = new Map()
        const startUpload = buffer => {
            uploads.set(buffer, uploadImage(buffer, "jpeg").catch(error => ({ error })))
        }
        let snapshot
        try {
            snapshot = await captureWebsite(url,device,false,progress,startUpload)
        } finally {
            for (const [buffer, pending] of uploads) {
                if (buffer !== snapshot?.buffer) await rollback(await pending)
            }
        }
        const { buffer,elements,targetKeys,finalAddress,audit,sourceHost,truncated,system,fixStudio,fixImages }=snapshot
        const identity={pageKey:pageKey(req.user.id,publicURL(url).href), finalKey:pageKey(req.user.id,finalAddress)}
        const verification=await autoVerify(req.user.id,identity,device,snapshot,started).catch(error=>{
            failure("automatic_verification_failed",error)
            return {unavailable:true}
        })
        return storeDesign(req.user.id, buffer, "jpeg", title.trim() || sourceHost.slice(0, 80), {
            sourceHost,...identity,targetKeys,
            system,fixStudio,fixImages,
            audit,
            device,
            captureGroup,
            truncated,
            captureElements: elements,
        },verification,uploads.get(buffer))
    }
    if (req.body?.background === true) {
        const job = await require("../services/captureJobs").start(req.user.id, run)
        return res.status(202).json({ job, stage: "loading" })
    }
    try {
        return res.status(201).json(await run())
    } catch (err) {
        if (err instanceof CaptureError) return res.status(err.status).json({ message: err.message })
        throw err
    }
}

async function createDesign(req, res) {
    try {
        return res.status(201).json(await storeDesign(req.user.id, req.file.buffer, req.file.extension, req.body.title.trim()))
    } catch (error) {
        if (error instanceof CaptureError) return res.status(error.status).json({ message: error.message })
        throw error
    }
}

function uploadImage(buffer, extension) {
    return imagekit.files.upload({
        file: buffer.toString("base64"),
        fileName: randomUUID() + "." + extension,
    })
}

async function rollback(upload) {
    if (upload?.fileId) {
        await imagekit.files.delete(upload.fileId)
            .catch((error) => failure("upload_rollback_failed", error))
    }
}

async function storeDesign(owner, buffer, extension, title, capture = {},verification, pending) {
    let upload
    try {
        upload = await (pending || uploadImage(buffer, extension))
        if (upload.error) throw upload.error
        if (!upload.fileId || !upload.url) throw new Error("Incomplete ImageKit response")

        const design = await designModel.create({
            user: owner,
            title,
            ...capture,
            screenshotUrl: upload.url,
            imagekitFileId: upload.fileId,
            imageDigest: createHash("sha256").update(buffer).digest("hex"),
        })
        require("../services/imageHandoff").remember(design, buffer)
        const result = design.toObject()
        delete result.imagekitFileId
        delete result.imageDigest
        delete result.fixImages
        delete result.pageKey
        delete result.finalKey
        delete result.targetKeys
        delete result.captureElements
        delete result.captureGroup
        return { message: "Design created successfully", design: result, verification }
    } catch (err) {
        await rollback(upload)
        failure("upload_failed", err)
        throw new CaptureError("Failed to upload design", 500)
    }
}

async function getDesigns(req, res) {
    try {
        const designs = await designModel
            .find({
                user: req.user.id,
            })
            .sort({ createdAt: -1, _id: -1 })
            .skip(req.paging.skip)
            .limit(req.paging.limit)
        return res.status(200).json({
            message: "Designs fetched successfully",
            designs,
        })
    } catch (err) {
        failure("get_designs_error", err)
        return res.status(500).json({
            message: "Failed to fetch designs",
        })
    }
}

async function getDesign(req, res) {
    const id = req.params.id
    const design = await designModel.findOne({
        _id: id, //checks requested design id
        user: req.user.id, //checks logged-in user id
    })

    if (!design) {
        return res.status(404).json({
            message: "Design not found",
        })
    }

    return res.status(200).json({
        message: "Design fetched successfully",
        design,
    })
}

// Older designs only stored the original ImageKit URL.
async function legacyFileId(url) {
    if (!url) return null
    const name = decodeURIComponent(new URL(url).pathname.split("/").pop())
    const files = await imagekit.assets.list({ searchQuery: "name = " + JSON.stringify(name) })
    const match = files.find((file) => file.url === url)
    if (!match?.fileId) throw new Error("Cannot verify the original ImageKit file")
    return match.fileId
}

async function deleteDesign(req, res) {
    const owner = { _id: req.params.id, user: req.user.id }
    try {
        // Preserve the record and file ID until all cleanup steps succeed.
        const design = await designModel
            .findOneAndUpdate(
                { ...owner, ...designModel.available() },
                { $set: { status: "deleting" }, $unset: { analysisJob: 1 } },
                { returnDocument: "after" },
            )
            .select("+imagekitFileId")
        if (!design) {
            if (await designModel.exists(owner)) {
                return res.status(409).json({ message: "Wait for the analysis to finish." })
            }
            return res.status(404).json({ message: "Design not found" })
        }
        const fileId = design.imagekitFileId || (await legacyFileId(design.screenshotUrl))
        if (fileId) {
            if (!design.imagekitFileId) {
                await designModel.updateOne(owner, { $set: { imagekitFileId: fileId } })
            }
            try {
                await imagekit.files.delete(fileId)
            } catch (err) {
                if (err.status !== 404) throw err
            }
        }
        await analysisModel.deleteMany({ design: design._id })
        await designModel.deleteOne({ ...owner, status: "deleting" })
        return res.json({ message: "Design deleted successfully" })
    } catch (err) {
        failure("deletion_failed", err)
        return res.status(503).json({ message: "Deletion incomplete. Retry deleting this design." })
    }
}

module.exports = { captureDesign, createDesign, getDesigns, getDesign, deleteDesign }
