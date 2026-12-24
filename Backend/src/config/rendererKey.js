const { createHmac } = require("node:crypto")

// The existing Render service already holds the session secret. Derive a separate
// service credential so the session signing key never travels in a capture request.
module.exports = function rendererKey() {
    return (
        process.env.CAPTURE_WORKER_TOKEN ||
        createHmac("sha256", process.env.JWT_SECRET).update("designlens/renderer/v1").digest("base64url")
    )
}
