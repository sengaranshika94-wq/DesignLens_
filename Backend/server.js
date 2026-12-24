require("dotenv").config({ quiet: true })
const { validateEnvironment } = require("./src/config/runtime")
const { log, failure } = require("./src/config/log")
const mongoose = require("mongoose")

async function startServer() {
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
else startServer()
