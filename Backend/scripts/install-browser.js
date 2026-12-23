const { hosted } = require("../src/config/browser")
if (hosted) {
    const { execFileSync } = require("node:child_process")
    const path = require("node:path")
    const cli = path.join(path.dirname(require.resolve("playwright/package.json")), "cli.js")
    execFileSync(process.execPath, [cli, "install", "chromium"], { stdio: "inherit" })
}
