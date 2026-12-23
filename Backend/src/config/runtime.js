function validateEnvironment(env = process.env) {
    const missing = ["MONGO_URI", "JWT_SECRET", "GEMINI_API_KEY", "IMAGEKIT_PVT_KEY"].filter(
        (key) => !env[key]?.trim(),
    )
    if (missing.length) throw new Error("Missing settings: " + missing.join(", "))
    const port = Number(env.PORT || 3000)
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid PORT")
    if (env.TRUST_PROXY_HOPS && !/^\d+$/.test(env.TRUST_PROXY_HOPS))
        throw new Error("Invalid TRUST_PROXY_HOPS")
    for (const origin of origins(env)) {
        if (!URL.canParse(origin) || !/^https?:/.test(origin) || new URL(origin).origin !== origin) {
            throw new Error("Invalid CORS_ORIGINS entry")
        }
    }
    return port
}

function origins(env = process.env) {
    return (env.CORS_ORIGINS || "http://localhost:5173,https://design-lens-three.vercel.app")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean)
}

module.exports = { validateEnvironment, origins }
