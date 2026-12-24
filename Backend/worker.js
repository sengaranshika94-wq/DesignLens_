const { workerApp } = require("./src/workerApp")
const { log } = require("./src/config/log")
if (process.env.CAPTURE_WORKER_URL) throw Error("Set CAPTURE_WORKER_URL on the API only")
process.env.ENABLE_LIGHTHOUSE ??= "false"
const queue = require("./src/services/capture")
const app = workerApp(queue, process.env.CAPTURE_WORKER_TOKEN)
const port = Number(process.env.PORT || 4010)
const server = app.listen(port, process.env.HOST || "127.0.0.1", () => log("worker_listening", { port }))
function shutdown() {
    server.close()
    queue.stop()
    setTimeout(() => process.exit(1), 120000).unref()
}
process.once("SIGINT", shutdown)
process.once("SIGTERM", shutdown)
