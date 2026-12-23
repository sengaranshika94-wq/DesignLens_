const { rateLimit } = require("express-rate-limit")

function limit(requests, byUser = false) {
    return rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: requests,
        standardHeaders: "draft-7",
        legacyHeaders: false,
        ...(byUser && { keyGenerator: (req) => req.user.id }),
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
