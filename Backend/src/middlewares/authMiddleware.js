const jwt = require("jsonwebtoken")
const users = require("../models/userModel")

function readSession(token) {
    if (!token) return null
    try {
        const session = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] })
        if (!/^[a-f0-9]{24}$/i.test(session.id) || typeof session.jti !== "string" ||
            !session.jti || !Number.isFinite(session.exp)) return null
        return session
    } catch {
        return null
    }
}

async function authUser(req, res, next) {
    res.set("Cache-Control", "no-store")
    const session = readSession(req.cookies?.token)
    if (!session || !(await users.exists({
        _id: session.id, "revokedSessions.id": { $ne: session.jti },
    }))) {
        return res.status(401).json({ message: "Please sign in again." })
    }
    req.user = session
    next()
}

module.exports = authUser
module.exports.readSession = readSession
