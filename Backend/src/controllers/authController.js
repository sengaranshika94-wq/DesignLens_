const { failure } = require("../config/log")
const userModel = require("../models/userModel")
const bcrypt = require("bcryptjs")
const jwt = require("jsonwebtoken")
const { readSession } = require("../middlewares/authMiddleware")
const crypto = require("crypto")

function validAccountName(value) {
    return typeof value === "string" && Boolean(value.trim())
}

function nameConflict(username) {
    // Preserve the legacy email sign-in namespace.
    return { $or: [{ username }, { email: username.toLowerCase() }] }
}

function getCookieOptions() {
    const isProduction = process.env.NODE_ENV === "production"

    return {
        httpOnly: true,
        secure: isProduction,
        sameSite: isProduction ? "none" : "lax",
        maxAge: 3 * 24 * 60 * 60 * 1000,
    }
}

function registered(res, user) {
    return res.status(201).json({
        message: "Account created successfully.",
        user: { id: user._id, username: user.username },
    })
}

async function replayRegistration(username, password, requestId, res) {
    if (!requestId) return false
    const user = await userModel.findOne({ username, registrationRequestId: requestId }).select("+password")
    if (!user || !(await bcrypt.compare(password, user.password))) return false
    registered(res, user)
    return true
}

async function registerController(req, res) {
    try {
        const { username, password, requestId } = req.body ?? {}

        if (
            requestId !== undefined &&
            (typeof requestId !== "string" ||
                !/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(requestId))
        ) {
            return res.status(400).json({ message: "Invalid signup request. Reload and try again." })
        }

        if (!validAccountName(username)) {
            return res.status(400).json({
                message: "Enter an account name.",
            })
        }

        if (
            typeof password !== "string" ||
            password.length < 8 ||
            !/[A-Z]/.test(password) ||
            !/[a-z]/.test(password) ||
            !/[0-9]/.test(password) ||
            bcrypt.truncates(password)
        ) {
            return res.status(400).json({
                message:
                    "Use at least 8 characters with uppercase, lowercase and a number (maximum 72 bytes).",
            })
        }

        const cleanUsername = username.trim()
        const isUserExist = await userModel.findOne(nameConflict(cleanUsername))

        if (isUserExist) {
            if (await replayRegistration(cleanUsername, password, requestId, res)) return
            return res.status(409).json({
                message: "Account name already taken.",
            })
        }

        const hash = await bcrypt.hash(password, 10)

        const user = await userModel.create({
            username: cleanUsername,
            password: hash,
            ...(requestId && { registrationRequestId: requestId }),
        })

        return registered(res, user)
    } catch (error) {
        if (error.code === 11000) {
            // A concurrent retry can lose the unique-name race after the first insert succeeded.
            try {
                const { username, password, requestId } = req.body
                if (await replayRegistration(username.trim(), password, requestId, res)) return
            } catch (replayError) {
                failure("register_replay_error", replayError)
            }
            return res.status(409).json({ message: "Account name already taken." })
        }
        failure("register_error", error)

        return res.status(500).json({
            message: "failed to register user",
        })
    }
}

async function loginController(req, res) {
    try {
        const { identifier, password } = req.body ?? {}

        if (
            typeof identifier !== "string" ||
            !identifier.trim() ||
            typeof password !== "string" ||
            !password ||
            bcrypt.truncates(password)
        ) {
            return res.status(400).json({
                message: "identifier and password are required",
            })
        }

        const user = await userModel
            .findOne({
                $or: [{ email: identifier.trim().toLowerCase() }, { username: identifier.trim() }],
            })
            .select("+password")

        if (!user) {
            return res.status(401).json({
                message: "invalid credentials",
            })
        }

        const isMatch = await bcrypt.compare(password, user.password)

        if (!isMatch) {
            return res.status(401).json({
                message: "invalid credentials",
            })
        }

        if (!process.env.JWT_SECRET) {
            failure("missing_jwt_secret")

            return res.status(500).json({
                message: "server authentication configuration error",
            })
        }

        const token = jwt.sign(
            {
                id: user._id.toString(),
            },
            process.env.JWT_SECRET,
            {
                expiresIn: "3d",
                jwtid: crypto.randomUUID(),
            },
        )

        res.cookie("token", token, getCookieOptions())

        return res.status(200).json({
            message: "user logged in successfully",
            user: {
                id: user._id,
                username: user.username,
                email: user.email,
            },
        })
    } catch (error) {
        failure("login_error", error)

        return res.status(500).json({
            message: "failed to login",
        })
    }
}

async function logoutController(req, res) {
    try {
        const session = readSession(req.cookies?.token)
        if (session) {
            // One atomic update, retaining only unexpired revocations for other sessions.
            await userModel.updateOne(
                { _id: session.id },
                [
                    {
                        $set: {
                            revokedSessions: {
                                $concatArrays: [
                                    {
                                        $filter: {
                                            input: { $ifNull: ["$revokedSessions", []] },
                                            as: "revoked",
                                            cond: {
                                                $and: [
                                                    { $gt: ["$$revoked.expiresAt", new Date()] },
                                                    { $ne: ["$$revoked.id", { $literal: session.jti }] },
                                                ],
                                            },
                                        },
                                    },
                                    {
                                        $literal: [
                                            { id: session.jti, expiresAt: new Date(session.exp * 1000) },
                                        ],
                                    },
                                ],
                            },
                        },
                    },
                ],
                { updatePipeline: true, timestamps: false },
            )
        }
        const { maxAge: _age, ...options } = getCookieOptions()
        res.clearCookie("token", options)

        return res.status(200).json({
            message: "user logged out successfully",
        })
    } catch (error) {
        failure("logout_error", error)

        return res.status(500).json({
            message: "failed to logout",
        })
    }
}

async function getUserController(req, res) {
    try {
        const user = await userModel.findById(req.user.id)

        if (!user) {
            return res.status(404).json({
                message: "user not found",
            })
        }

        return res.status(200).json({
            message: "user fetched successfully",
            user,
        })
    } catch (error) {
        failure("get_user_error", error)

        return res.status(500).json({
            message: "failed to fetch user",
        })
    }
}

async function updateProfileController(req, res) {
    try {
        const { username } = req.body ?? {}
        if (!validAccountName(username)) {
            return res.status(400).json({ message: "Enter an account name." })
        }
        const cleanUsername = username.trim()
        const existingUser = await userModel.findOne({
            ...nameConflict(cleanUsername),
            _id: { $ne: req.user.id },
        })
        if (existingUser) return res.status(409).json({ message: "Account name already taken." })

        const updatedUser = await userModel
            .findByIdAndUpdate(
                req.user.id,
                {
                    username: cleanUsername,
                },
                {
                    returnDocument: "after",
                    runValidators: true,
                },
            )
            .select("_id username email")

        if (!updatedUser) {
            return res.status(404).json({
                message: "user not found",
            })
        }

        return res.status(200).json({
            message: "profile updated successfully",
            user: updatedUser,
        })
    } catch (error) {
        if (error.code === 11000) return res.status(409).json({ message: "Account name already taken." })
        failure("update_profile_error", error)

        return res.status(500).json({
            message: "failed to update profile",
        })
    }
}

module.exports = {
    registerController,
    loginController,
    logoutController,
    getUserController,
    updateProfileController,
}
