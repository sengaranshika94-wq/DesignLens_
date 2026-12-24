const { Worker } = require("node:worker_threads")
const { publicURL, CaptureError } = require("./publicPage")
const { log, failure } = require("../config/log")

// Single host, single renderer. Keep network uploads and model calls outside this queue.
function createQueue({ spawn = () => new Worker(require.resolve("./browserWorker")),
    capacity = 5, maxWait = 120000, maxRun = 110000, idleMs = 90000 } = {}) {
    const waiting = []
    let worker, active, idle, stopping = false, sequence = 0
    const unavailable = () => new CaptureError("Capture worker restarted. Please retry.", 503)

    function retire(force = false) {
        const old = worker
        worker = undefined
        clearTimeout(idle)
        if (!old) return
        if (force) return old.terminate()
        old.postMessage({ stop: true })
        old.unref()
    }

    function positions() {
        for (const [index, job] of waiting.entries()) job.progress("queued", index + 1)
    }

    function finish(error, result) {
        const job = active
        active = undefined
        clearTimeout(job.timer)
        if (error) job.reject(error)
        else job.resolve(result)
        if (stopping) retire()
        else if (waiting.length) dispatch()
        else if (worker) idle = setTimeout(() => retire(), idleMs).unref()
    }

    function connect() {
        const current = spawn()
        worker = current
        current.on("error", error => failure("browser_worker_error", error))
        current.once("exit", () => {
            if (worker !== current) return
            worker = undefined
            if (active) finish(unavailable())
        })
        current.on("message", message => {
            if (worker !== current || !active || message.id !== active.id) return
            try {
                if (message.stage) return active.progress(message.stage)
                if (message.screenshot) {
                    active.buffer = Buffer.from(message.screenshot)
                    active.onScreenshot?.(active.buffer)
                    return
                }
                if (message.error) return finish(new CaptureError(message.error.message, message.error.status))
                const result = message.result
                if (active.buffer) result.buffer = active.buffer
                for (const [key, bytes] of Object.entries(result.fixImages || {}))
                    result.fixImages[key] = Buffer.from(bytes)
                finish(null, result)
            } catch (error) {
                failure("browser_worker_message", error)
                retire(true)
                finish(unavailable())
            }
        })
    }

    function dispatch() {
        clearTimeout(idle)
        active = waiting.shift()
        clearTimeout(active.timer)
        positions()
        const { id, input, device, verifyOnly } = active
        active.progress("loading", 0, Date.now() - active.created)
        log("capture_dispatch", { device, waitMs: Date.now() - active.created, remaining: waiting.length })
        active.timer = setTimeout(() => {
            retire(true)
            finish(new CaptureError("The browser timed out. Please retry.", 422))
        }, maxRun)
        try {
            if (!worker) connect()
            worker.postMessage({ id, input, device, verifyOnly })
        } catch (error) {
            failure("browser_worker_start", error)
            retire(true)
            finish(unavailable())
        }
    }

    async function captureWebsite(input, device = "desktop", verifyOnly = false, onProgress, onScreenshot) {
        if (device !== "desktop" && device !== "mobile") throw new CaptureError("Choose desktop or mobile.")
        publicURL(input)
        if (stopping) throw unavailable()
        if (waiting.length >= capacity) throw new CaptureError("Capture queue full. Please retry shortly.", 429)
        return new Promise((resolve, reject) => {
            const job = { id: ++sequence, input, device, verifyOnly, created: Date.now(),
                progress: onProgress || (() => {}), onScreenshot, resolve, reject }
            waiting.push(job)
            if (!active) return dispatch()
            positions()
            // Synchronous verification and legacy requests have shorter proxy deadlines.
            job.timer = setTimeout(() => {
                waiting.splice(waiting.indexOf(job), 1)
                reject(new CaptureError("Capture queue wait expired. Please retry.", 429))
                positions()
            }, onProgress ? maxWait : Math.min(maxWait, 25000))
        })
    }
    function stop() {
        stopping = true
        for (const job of waiting.splice(0)) {
            clearTimeout(job.timer)
            job.reject(unavailable())
        }
        if (!active) retire()
    }
    return { captureWebsite, stop }
}

const queue = process.env.CAPTURE_WORKER_URL
    ? require("./remoteCapture").remoteQueue(process.env.CAPTURE_WORKER_URL, process.env.CAPTURE_WORKER_TOKEN)
    : process.env.VERCEL === "1"
      ? { async captureWebsite() { throw new CaptureError("Capture worker is not configured.", 503) }, stop() {} }
      : createQueue()
module.exports = { ...queue, createQueue }
