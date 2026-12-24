const express = require("express")
const { timingSafeEqual } = require("node:crypto")
const { checkToken, mediaType } = require("./services/remoteCapture")
const { CaptureError } = require("./services/publicPage")
const { failure } = require("./config/log")

function workerApp(queue, secret) {
    const expected = Buffer.from("Bearer " + checkToken(secret))
    const app = express()
    app.disable("x-powered-by")
    app.get("/health", (_req, res) => res.json({ status: "ok" }))
    app.post(
        "/capture",
        (req, res, next) => {
            const actual = Buffer.from(req.headers.authorization || "")
            if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
                return res.sendStatus(401)
            next()
        },
        express.json({ limit: "16kb" }),
        async (req, res) => {
            const { input, device, verifyOnly, background } = req.body || {}
            if (typeof background !== "boolean" || typeof verifyOnly !== "boolean") return res.sendStatus(400)
            res.set({
                "Content-Type": mediaType,
                "Cache-Control": "no-store, no-transform",
                "X-Accel-Buffering": "no",
            })
            res.flushHeaders()
            function send(event, image) {
                if (res.destroyed || res.writableEnded) return
                res.write(JSON.stringify({ ...event, bytes: image?.length }) + "\n")
                if (image) res.write(image)
            }
            const progress = background
                ? (stage, position, waitMs) => send({ type: "progress", stage, position, waitMs })
                : undefined
            try {
                const {
                    buffer: _original,
                    fixImages,
                    ...result
                } = await queue.captureWebsite(input, device, verifyOnly, progress, (image) =>
                    send({ type: "screenshot" }, image),
                )
                for (const [mask, image] of Object.entries(fixImages || {}))
                    send({ type: "preview", mask }, image)
                send({ type: "result", result })
            } catch (error) {
                if (error instanceof CaptureError)
                    send({ type: "error", status: error.status, message: error.message })
                else {
                    failure("capture_failed", error)
                    send({ type: "error", status: 503, message: "Capture worker unavailable." })
                }
            } finally {
                res.end()
            }
        },
    )
    app.use((_error, _req, res, _next) => res.sendStatus(400))
    return app
}

module.exports = { workerApp }
