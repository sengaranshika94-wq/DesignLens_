const { randomUUID } = require("node:crypto")
const { AsyncLocalStorage } = require("node:async_hooks")
const requests = new AsyncLocalStorage()

// Pass only explicit metadata. Never serialize provider errors, request bodies or raw URLs.
function log(event, fields = {}, level = "info") {
    if (process.env.LOG_LEVEL === "silent" || (level === "info" && process.env.LOG_LEVEL === "error")) return
    const record = { time: new Date().toISOString(), level, event, requestId: requests.getStore(), ...fields }
    console[level](JSON.stringify(record))
}

function failure(event, error) {
    log(event, { errorType: error?.name, status: Number(error?.status) || undefined }, "error")
}

function requestLog(req, res, next) {
    const id = randomUUID()
    res.set("X-Request-Id", id)
    const start = performance.now()
    res.once("close", () => {
        const status = res.writableFinished ? res.statusCode : 499
        log(
            "http_request",
            {
                requestId: id,
                method: req.method,
                route: req.route ? req.baseUrl + req.route.path : "unmatched",
                status,
                durationMs: Math.round(performance.now() - start),
            },
            status >= 500 ? "error" : "info",
        )
    })
    requests.run(id, next)
}

module.exports = { log, failure, requestLog }
