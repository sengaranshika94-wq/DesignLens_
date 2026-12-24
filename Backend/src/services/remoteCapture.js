const { CaptureError, publicURL } = require("./publicPage")
const { failure } = require("../config/log")

const mediaType = "application/x-designlens-capture-v1"
const maxImage = 10 * 1024 * 1024

function checkToken(token) {
    if (!/^[a-zA-Z0-9_-]{32,256}$/.test(token || ""))
        throw new Error("Set CAPTURE_WORKER_TOKEN to a random 32–256 character URL-safe secret")
    return token
}

// Each event is a small JSON line followed by exactly 'bytes' raw image bytes.
// Keep transport memory bounded and avoid base64 copies of full-page screenshots.
async function* frames(stream) {
    let header = Buffer.alloc(0),
        event,
        data,
        offset = 0,
        total = 0
    for await (const chunk of stream) {
        total += chunk.length
        if (total > 32 * 1024 * 1024) throw Error("Oversized capture")
        let i = 0
        while (i < chunk.length) {
            if (!event) {
                const end = chunk.indexOf(10, i)
                header = Buffer.concat([header, chunk.subarray(i, end < 0 ? chunk.length : end)])
                if (header.length > 1024 * 1024) throw Error("Oversized metadata")
                if (end < 0) break
                event = JSON.parse(header.toString())
                header = Buffer.alloc(0)
                i = end + 1
                const size = event.bytes ?? 0
                if (!Number.isSafeInteger(size) || size < 0 || size > maxImage) throw Error("Bad frame")
                data = Buffer.alloc(size)
                offset = 0
            }
            const length = Math.min(chunk.length - i, data.length - offset)
            data.set(chunk.subarray(i, i + length), offset)
            i += length
            offset += length
            if (offset === data.length) {
                yield { event, data }
                event = data = undefined
            }
        }
    }
    if (event || header.length) throw Error("Incomplete capture")
}

function remoteQueue(address, secret) {
    const endpoint = new URL(address)
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname)
    if (
        endpoint.username ||
        endpoint.password ||
        !["/", "/internal/renderer", "/internal/renderer/"].includes(endpoint.pathname) ||
        endpoint.search ||
        endpoint.hash ||
        !(endpoint.protocol === "https:" || (local && endpoint.protocol === "http:"))
    )
        throw Error("CAPTURE_WORKER_URL must be an HTTPS origin or local loopback HTTP origin")
    const token = checkToken(secret)
    let stopping = false
    const unavailable = () => new CaptureError("Capture service unavailable. Please retry shortly.", 503)

    async function captureWebsite(input, device = "desktop", verifyOnly = false, progress, onScreenshot) {
        if (stopping) throw unavailable()
        publicURL(input)
        if (!["desktop", "mobile"].includes(device)) throw new CaptureError("Choose desktop or mobile.")
        try {
            const response = await fetch(new URL(endpoint.pathname.replace(/\/$/, "") + "/capture", endpoint), {
                method: "POST",
                redirect: "error",
                headers: { authorization: "Bearer " + token, "content-type": "application/json" },
                body: JSON.stringify({ input, device, verifyOnly, background: Boolean(progress) }),
                signal: AbortSignal.timeout(progress ? 245000 : 145000),
            })
            if (!response.ok || response.headers.get("content-type") !== mediaType) {
                await response.body?.cancel()
                throw unavailable()
            }
            let buffer
            const fixImages = {}
            for await (const { event, data } of frames(response.body)) {
                if (event.type === "progress") progress?.(event.stage, event.position, event.waitMs)
                else if (event.type === "screenshot" && data.length && !verifyOnly) {
                    buffer = data
                    onScreenshot?.(buffer)
                } else if (event.type === "preview" && /^[1-9]\d*$/.test(event.mask) && data.length) {
                    fixImages[event.mask] = data
                } else if (event.type === "error") {
                    if (![400, 422, 429, 500, 503].includes(event.status)) throw unavailable()
                    throw new CaptureError(event.message, event.status)
                } else if (
                    event.type === "result" &&
                    Array.isArray(event.result?.elements) &&
                    (verifyOnly || buffer)
                ) {
                    const result = event.result
                    if (buffer) result.buffer = buffer
                    if (Object.keys(fixImages).length) result.fixImages = fixImages
                    return result
                } else throw Error("Invalid frame")
            }
            throw Error("Missing result")
        } catch (error) {
            if (error instanceof CaptureError) throw error
            failure("remote_capture_interrupted", error)
            throw unavailable()
        }
    }
    return {
        captureWebsite,
        stop() {
            stopping = true
        },
    }
}

module.exports = { remoteQueue, checkToken, mediaType }
