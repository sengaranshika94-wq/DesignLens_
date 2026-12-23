const dns = require("node:dns").promises
const http = require("node:http")
const https = require("node:https")
const ipaddr = require("ipaddr.js")

class CaptureError extends Error {
    constructor(message, status = 400) {
        super(message)
        this.status = status
    }
}

const invalid = "Enter a public website address using HTTP or HTTPS."
function publicURL(value) {
    if (typeof value !== "string" || !value.trim() || value.length > 2048) throw new CaptureError(invalid)
    const text = value.trim()
    let url
    try {
        url = new URL(/^[a-z][\w+.-]*:/i.test(text) ? text : "https://" + text)
    } catch {
        throw new CaptureError(invalid)
    }
    const host = url.hostname.replace(/\.$/, "")
    if (
        !["http:", "https:"].includes(url.protocol) ||
        url.username ||
        url.password ||
        url.port ||
        !host.includes(".") ||
        /(^|\.)(localhost|local|internal|home|lan|test|invalid|onion)$/i.test(host) ||
        ipaddr.isValid(host) ||
        host.includes(":")
    )
        throw new CaptureError(invalid)
    return url
}

function publicAddress(address) {
    const ip = ipaddr.parse(address)
    if (ip.range() !== "unicast") return false
    if (ip.kind() === "ipv4") return address !== "168.63.129.16"
    return (
        ip.match(ipaddr.parse("2000::"), 3) &&
        !ip.match(ipaddr.parse("2001::"), 23) &&
        !ip.match(ipaddr.parse("3fff::"), 20)
    )
}

async function resolveHost(host, resolver = dns) {
    const records = await Promise.allSettled([resolver.resolve4(host), resolver.resolve6(host)])
    const addresses = records.flatMap((result) => (result.status === "fulfilled" ? result.value : []))
    // Some networks refuse direct DNS queries but provide an OS resolver.
    // Only request IPv4 on this fallback to avoid synthesized NAT64 routes.
    if (!addresses.length && resolver.lookup && records.some(r => r.reason?.code === "ECONNREFUSED")) {
        const fallback = await resolver.lookup(host, { all: true, family: 4 }).catch(() => [])
        addresses.push(...fallback.map(record => record.address))
    }
    if (!addresses.length) throw new CaptureError("Website not found. Check the domain and try again.", 422)
    if (!addresses.every(publicAddress)) throw new CaptureError(invalid)
    return addresses[0]
}

// Chromium never connects directly. Every hop and every subresource gets a checked,
// pinned destination while TLS verification and Host still use the original domain.
function createReader(signal, agent) {
    const hosts = new Map()
    let requests = 0
    let remaining = 32 * 1024 * 1024
    return async function read(input, accept = "*/*") {
        let url = publicURL(input)
        for (let hop = 0; hop <= 5; hop++) {
            signal.throwIfAborted()
            if (++requests > 160 || remaining <= 0)
                throw new CaptureError("Page resource limit exceeded.", 422)
            if (!hosts.has(url.hostname)) hosts.set(url.hostname, resolveHost(url.hostname))
            const address = await hosts.get(url.hostname)
            const transport = url.protocol === "https:" ? https : http
            const response = await new Promise((resolve, reject) => {
                const request = transport.get(
                    url,
                    {
                        agent: false,
                        signal,
                        family: ipaddr.parse(address).kind() === "ipv4" ? 4 : 6,
                        lookup: (_host, options, callback) => callback(null, address, options.family),
                        headers: {
                            accept,
                            "accept-encoding": "identity",
                            "user-agent": agent ||
                                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 DesignLens/1.0",
                        },
                    },
                    resolve,
                )
                request.once("error", reject)
                request.setTimeout(10000, () => request.destroy(new Error("Website timed out")))
            })
            const { statusCode, headers } = response
            if ([301, 302, 303, 307, 308].includes(statusCode) && headers.location) {
                response.destroy()
                url = publicURL(new URL(headers.location, url).href)
                continue
            }
            let size = 0
            const chunks = []
            for await (const chunk of response) {
                remaining -= chunk.length
                size += chunk.length
                if (size > 6 * 1024 * 1024 || remaining < 0)
                    throw new CaptureError("Page is too large to capture.", 422)
                chunks.push(chunk)
            }
            const safeHeaders = {}
            for (const key of [
                "content-type",
                "content-encoding",
                "access-control-allow-origin",
                "content-security-policy",
                "x-content-type-options",
            ]) {
                if (headers[key]) safeHeaders[key] = headers[key]
            }
            return {
                url,
                response: { status: statusCode, headers: safeHeaders, body: Buffer.concat(chunks) },
            }
        }
        throw new CaptureError("Too many redirects. Try the final website URL.", 422)
    }
}

module.exports = { publicURL, publicAddress, resolveHost, createReader, CaptureError }
