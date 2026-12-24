const express = require("express")
const cors = require("cors")
const app = express()
const cookieParser = require("cookie-parser")
const authRouter = require("./routes/auth.routes")
const designRouter = require("./routes/design.routes")
const analysisRouter = require("./routes/analysis.routes")

// Set only when the host enforces a fixed number of proxy hops.
if (process.env.TRUST_PROXY_HOPS) {
    app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS))
}

const { requestLog, failure } = require("./config/log")
const allowedOrigins = require("./config/runtime").origins()
const mongoose = require("mongoose")
app.disable("x-powered-by")
app.use(requestLog)
const serverless = process.env.VERCEL === "1"
app.get("/api/health", (_req, res) => res.json({ status: "ok", ...(serverless ? { runtime: "vercel" } : {}) }))
if (serverless) {
    let connecting
    app.use(async (_req, res, next) => {
        if (mongoose.connection.readyState !== 1) {
            try {
                connecting ??= require("./config/database")().finally(() => { connecting = null })
                await connecting
            } catch (error) {
                failure("database_connection_failed", error)
                return res.status(503).json({ message: "Database temporarily unavailable." })
            }
        }
        next()
    })
} else if (process.env.RENDER === "true" && !process.env.CAPTURE_WORKER_URL) {
    // During cutover Render can still serve existing clients alongside the authenticated renderer.
    app.use("/internal/renderer", require("./workerApp").workerApp(
        require("./services/capture"), require("./config/rendererKey")(),
    ))
}
app.get("/api/ready", async (_req, res) => {
    res.set("Cache-Control", "no-store")
    try {
        if (!app.locals.draining && mongoose.connection.readyState === 1) {
            await mongoose.connection.db.command({ ping: 1 }, { timeoutMS: 2000 })
            return res.json({ status: "ready" })
        }
    } catch (error) {
        failure("database_ping_failed", error)
    }
    res.status(503).json({ status: "unavailable" })
})

const corsOptions = {
    origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
            callback(null, true)
        } else {
            callback(Object.assign(new Error("Origin denied"), { status: 403 }))
        }
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    exposedHeaders: ["X-Request-Id", "Retry-After"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Design-Name"],
}

app.use(cors(corsOptions))

app.use(express.json())
app.use(cookieParser())

app.use("/api/auth", authRouter)
app.use("/api/designs", designRouter)
app.use("/api/analysis", analysisRouter)

app.use((_req, res) => res.status(404).json({ message: "Endpoint not found." }))
app.use((error, _req, res, next) => {
    if (res.headersSent) return next(error)
    if (error.type === "entity.parse.failed") {
        return res.status(400).json({ message: "Invalid JSON request." })
    }
    if (error.status === 403) return res.status(403).json({ message: "Origin denied." })
    if (error.status === 413) return res.status(413).json({ message: "Request too large." })
    failure("request_failed", error)
    res.status(500).json({ message: "Request failed. Please try again." })
})

module.exports = app
