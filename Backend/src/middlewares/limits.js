const { rateLimit, ipKeyGenerator } = require("express-rate-limit")
const { isIP } = require("node:net")

function visitorKey(req) {
    // Vercel overwrites these headers. Other hosts must use Express's configured proxy trust.
    if (process.env.VERCEL === "1") {
        const forwarded = req.headers["x-vercel-forwarded-for"] || req.headers["x-forwarded-for"]
        if (typeof forwarded === "string" && isIP(forwarded.trim())) {
            return ipKeyGenerator(forwarded.trim())
        }
    }
    return ipKeyGenerator(req.ip)
}

function limit(requests, byUser = false) {
    return rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: requests,
        standardHeaders: "draft-7",
        legacyHeaders: false,
        keyGenerator: byUser ? (req) => req.user.id : visitorKey,
        message: { message: "Too many requests. Please try again later." },
    })
}

exports.login = limit(20)
exports.register = limit(10)
exports.capture = limit(6, true)
exports.upload = limit(30, true)
exports.code = limit(12,true)
exports.preview = limit(6,true)
exports.analysis = limit(15, true)

exports.validateId = (_req, res, next, id) => {
    if (!/^[a-f0-9]{24}$/i.test(id)) {
        return res.status(400).json({ message: "Invalid ID." })
    }
    next()
}
