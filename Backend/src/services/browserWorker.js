const { parentPort } = require("node:worker_threads")
const { captureWebsite, closeBrowser } = require("./browserRender")
const { CaptureError } = require("./publicPage")

parentPort.on("message", async job => {
    if (job.stop) {
        await closeBrowser()
        parentPort.close()
        return
    }
    const send = data => parentPort.postMessage({ id: job.id, ...data })
    try {
        const result = await captureWebsite(
            job.input, job.device, job.verifyOnly,
            stage => send({ stage }),
            buffer => send({ screenshot: buffer }),
        )
        // The last validated screenshot is already in the API process for upload.
        delete result.buffer
        send({ result })
    } catch (error) {
        send({ error: error instanceof CaptureError
            ? { status: error.status, message: error.message }
            : { status: 503, message: "Capture failed. Please try again." } })
    }
})
