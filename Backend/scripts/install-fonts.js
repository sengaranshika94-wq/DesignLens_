const { createHash } = require("node:crypto")
const { mkdir, writeFile } = require("node:fs/promises")
const path = require("node:path")

// Bundle the upstream license next to the unmodified font in the build.
const revision = "f8d157532fbfaeda587e826d4cd5b21a49186f7c"
const files = [
    ["LICENSE", "6a73f9541c2de74158c0e7cf6b0a58ef774f5a780bf191f2d7ec9cc53efe2bf2"],
    ["OTC/NotoSansCJK-Regular.ttc", "b76b0433203017ca80401b2ee0dd69350349871c4b19d504c34dbdd80541690a"],
]

async function installFonts() {
    const directory = path.join(__dirname, "../node_modules/.designlens-fonts")
    await mkdir(directory, { recursive: true })
    for (const [file, expected] of files) {
        const url = "https://raw.githubusercontent.com/notofonts/noto-cjk/" + revision + "/Sans/" + file
        const response = await fetch(url, { signal: AbortSignal.timeout(90000) })
        if (!response.ok) throw new Error("Font download failed " + response.status)
        const data = Buffer.from(await response.arrayBuffer())
        if (createHash("sha256").update(data).digest("hex") !== expected)
            throw new Error("Font integrity check failed")
        await writeFile(path.join(directory, path.basename(file)), data)
    }
}

if (require.main === module) installFonts().catch(error => {
    console.error(error.message)
    process.exitCode = 1
})
