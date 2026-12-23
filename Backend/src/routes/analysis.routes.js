const { pagination, getHistory } = require("../services/history")
const limits = require("../middlewares/limits")
const express = require("express")
const router = express.Router()

const authMiddleware = require("../middlewares/authMiddleware")
const analysisController = require("../controllers/analysisController")

router.param("designId", limits.validateId)
router.param("id", limits.validateId)
router.get("/shared/:token", analysisController.readShared)
router.get("/:id/fixes/:mask",authMiddleware,require("../services/fixStudio").readFix)
router.post("/:id/code",authMiddleware,limits.code,require("../services/codeGenerator").codeGenerator)
router.post("/:id/preview",authMiddleware,limits.preview,require("../services/redesign").redesign)
router.post("/:id/share", authMiddleware, analysisController.setSharing)
router.delete("/:id/share", authMiddleware, analysisController.setSharing)
router.delete("/:designId/retry", authMiddleware, analysisController.cancelRetry)
router.post("/:designId", authMiddleware, limits.analysis, analysisController.analyzeDesignController)
router.get("/history", authMiddleware, pagination, getHistory)
router.get("/dashboard", authMiddleware, getHistory)
router.get("/:id", authMiddleware, analysisController.getAnalysis)
router.get("/design/:designId", authMiddleware, pagination, analysisController.getDesignAnalyses)

module.exports = router
