const mongoose = require("mongoose")
const { randomUUID } = require("node:crypto")
const { validate } = require("./uploadMiddleware")

const maxBytes = 10 * 1024 * 1024
const uploads = mongoose.model(
    "UploadParts",
    new mongoose.Schema({
        _id: String,
        owner: String,
        expires: { type: Date, expires: 0 },
        parts: [Buffer],
        size: Number,
        next: Number,
        mime: String,
    }),
)

// Keep each HTTP request below the Hobby function payload cap. Assemble only
// the requesting owner's ordered parts, then use the normal image validation.
async function receivePart(req, res, next) {
    const { uploadId: id, index } = req.params
    const owner = req.user.id
    const bytes = req.body
    const mime = req.get("Content-Type")
    if (
        !Buffer.isBuffer(bytes) ||
        !bytes.length ||
        !/^image\/(jpeg|png|webp)$/.test(mime) ||
        !/^[0-3]$/.test(index)
    )
        return res.sendStatus(400)
    if (id === "new" && index === "0") {
        const key = randomUUID()
        await uploads.create({
            _id: key,
            owner,
            expires: new Date(Date.now() + 600000),
            mime,
            size: bytes.length,
            parts: [bytes],
            next: 1,
        })
        return res.status(202).json({ id: key })
    }
    const query = {
        _id: id,
        owner,
        next: Number(index),
        mime,
        expires: { $gt: new Date() },
        size: { $lte: maxBytes - bytes.length },
    }
    if (req.query.final !== "1") {
        if (index === "3") return res.sendStatus(413)
        const write = await uploads.updateOne(query, {
            $push: { parts: bytes },
            $inc: { size: bytes.length, next: 1 },
        })
        if (!write.matchedCount) return res.sendStatus(409)
        return res.status(202).json({ id })
    }
    const upload = await uploads.findOneAndDelete(query)
    if (!upload)
        return res.status(409).json({ message: "Incomplete upload. Please select the screenshot again." })
    const buffer = Buffer.concat([...upload.parts, bytes])
    req.file = { buffer, size: buffer.length, mimetype: mime }
    try {
        req.body = { title: decodeURIComponent(req.get("X-Design-Name") || "") }
    } catch {
        return res.sendStatus(400)
    }
    return validate(req, res, next)
}
module.exports = receivePart
