// Render's build and runtime can have different home directories. Keep the
// browser with the installed Playwright version in the deployed application.
const hosted = process.env.RENDER === "true" && !process.env.CAPTURE_BROWSER
if (hosted) process.env.PLAYWRIGHT_BROWSERS_PATH ||= "0"

if (hosted && process.platform === "linux")
    process.env.FONTCONFIG_FILE ||= require("node:path").join(__dirname, "fonts.conf")

module.exports = { hosted }
