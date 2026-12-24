const { hosted } = require("../src/config/browser")
if (hosted && !process.env.CAPTURE_WORKER_URL) {
    const { execFileSync } = require("node:child_process")
    const path = require("node:path")
    execFileSync(process.execPath, [path.join(__dirname, "install-fonts.js")], { stdio: "inherit" })
    const cli = path.join(path.dirname(require.resolve("playwright/package.json")), "cli.js")
    execFileSync(process.execPath, [cli, "install", "chromium"], { stdio: "inherit" })
}
