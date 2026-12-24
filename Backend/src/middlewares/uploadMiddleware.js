const multer = require("multer")
const sharp = require("sharp")

const receive = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 1, fieldSize: 1024 },
}).single("screenshot")

async function validate(req, res, next) {
    const title = req.body?.title
    if (typeof title !== "string" || !title.trim() || title.trim().length > 80) {
        return res.status(400).json({ message: "Enter a design name of 1 to 80 characters." })
    }
    if (!req.file?.size) {
        return res.status(400).json({ message: "Select a screenshot." })
    }
    try {
        const image = sharp(req.file.buffer, { limitInputPixels: 40000000 })
        const { format, pages } = await image.metadata()
        if (
            !["png", "jpeg", "webp"].includes(format) ||
            req.file.mimetype !== "image/" + format ||
            pages > 1
        ) {
            return res.status(415).json({ message: "Upload a static PNG, JPEG or WebP image." })
        }
        // Decode the pixels so a valid header alone cannot pass validation.
        await image.stats()
        req.file.extension = format
    } catch {
        return res.status(400).json({ message: "Use a valid screenshot up to 40 megapixels." })
    }
    next()
}

module.exports = function uploadScreenshot(req, res, next) {
    receive(req, res, (err) => {
        if (!err) return validate(req, res, next)
        if (err.code === "LIMIT_FILE_SIZE") {
            return res.status(413).json({ message: "Screenshots must be at most 10 MB." })
        }
        res.status(400).json({ message: "Provide one screenshot and a design name." })
    })
}
module.exports.validate = validate
