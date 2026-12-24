const limits = require("../middlewares/limits")
const express = require("express")
const designRouter = express.Router()
const authMiddleware = require("../middlewares/authMiddleware")
const designController = require("../controllers/designController")
const upload = require("../middlewares/uploadMiddleware")
designRouter.param("id", limits.validateId)
designRouter.get("/capture/status/:job", authMiddleware, require("../services/captureJobs").status)
designRouter.post("/capture", authMiddleware, limits.capture, designController.captureDesign)
designRouter.post("/parts/:uploadId/:index", authMiddleware, limits.upload,
    express.raw({ type: ["image/jpeg", "image/png", "image/webp"], limit: "3mb" }),
    require("../middlewares/uploadParts"), designController.createDesign)
designRouter.post("/", authMiddleware, limits.upload, upload, designController.createDesign)
designRouter.get("/", authMiddleware, require("../services/history").pagination, designController.getDesigns)
designRouter.get("/:id", authMiddleware, designController.getDesign)
designRouter.delete("/:id", authMiddleware, designController.deleteDesign)
module.exports = designRouter
