require("dotenv").config({ quiet: true })
const { validateEnvironment } = require("./src/config/runtime")
const { log, failure } = require("./src/config/log")


async function startServer() {
    const mongoose = require("mongoose")
    let port
    try {
        port = validateEnvironment()
    } catch (error) {
        log("invalid_configuration", { reason: error.message }, "error")
        process.exitCode = 1
        return
    }
    try {
        const app = require("./src/app")
        const connectToDb = require("./src/config/database")
        await connectToDb()
        let stopWorker
        const server = app.listen(port, () => {
            stopWorker = require("./src/services/analysisJobs").startWorker()
            log("listening", { port })
        })
        server.once("error", async (error) => {
            failure("listen_failed", error)
            process.exitCode = 1
            await mongoose.disconnect()
        })
        const shutdown = () => {
            app.locals.draining = true
            log("server_draining")
            const remaining = stopWorker?.()
            require("./src/services/capture").stop()
            server.close(async () => {
                await remaining
                await require("./src/services/captureJobs").drain()
                await mongoose.disconnect().catch((error) => failure("disconnect_failed", error))
            })
            setTimeout(() => process.exit(1), 30000).unref()
        }
        process.once("SIGTERM", shutdown)
        process.once("SIGINT", shutdown)
    } catch (error) {
        process.exitCode = 1
        failure("startup_failed", error)
    }
}

if (process.env.VERCEL === "1") module.exports = require("./src/app")
else if (process.env.SERVICE_ROLE === "renderer" ||
    (!process.env.SERVICE_ROLE && process.env.RENDER_EXTERNAL_HOSTNAME === "designlens-bf97.onrender.com")) {
    // Reuse the existing free host without loading the API, MongoDB or model clients.
    process.env.CAPTURE_WORKER_TOKEN = require("./src/config/rendererKey")()
    for (const key of ["MONGO_URI", "JWT_SECRET", "GEMINI_API_KEY", "IMAGEKIT_PVT_KEY", "REDIS_PASSWORD"])
        delete process.env[key]
    process.env.HOST ||= "0.0.0.0"
    require("./worker")
} else startServer()
