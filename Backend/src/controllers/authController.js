const { failure } = require("../config/log")
const userModel = require("../models/userModel")
const bcrypt = require("bcryptjs")
const jwt = require("jsonwebtoken")
const { readSession } = require("../middlewares/authMiddleware")
const crypto = require("crypto")

function validProfile(username, email) {
    return (
        typeof username === "string" &&
        username.trim().length > 0 &&
        typeof email === "string" &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
    )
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

async function registerController(req, res) {
    try {
        const { username, email, password } = req.body ?? {}

        if (!validProfile(username, email)) {
            return res.status(400).json({
                message: "Enter a username and a valid email address.",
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
        const cleanEmail = email.trim().toLowerCase()

        const isUserExist = await userModel.findOne({
            $or: [{ email: cleanEmail }, { username: cleanUsername }],
        })

        if (isUserExist) {
            return res.status(409).json({
                message: "Username or email already exists.",
            })
        }

        const hash = await bcrypt.hash(password, 10)

        const user = await userModel.create({
            username: cleanUsername,
            email: cleanEmail,
            password: hash,
        })

        return res.status(201).json({
            message: "user registered successfully",
            user: {
                id: user._id,
                username: user.username,
                email: user.email,
            },
        })
    } catch (error) {
        if (error.code === 11000) return res.status(409).json({ message: "Username or email already exists." })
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
            !password || bcrypt.truncates(password)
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
                [{ $set: { revokedSessions: { $concatArrays: [
                    { $filter: { input: { $ifNull: ["$revokedSessions", []] }, as: "revoked",
                        cond: { $and: [
                            { $gt: ["$$revoked.expiresAt", new Date()] },
                            { $ne: ["$$revoked.id", { $literal: session.jti }] },
                        ] } } },
                    { $literal: [{ id: session.jti, expiresAt: new Date(session.exp * 1000) }] },
                ] } } }],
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
        const { username, email } = req.body ?? {}

        if (!validProfile(username, email)) {
            return res.status(400).json({ message: "Enter a username and a valid email address." })
        }
        const cleanUsername = username.trim()
        const cleanEmail = email.trim().toLowerCase()

        const existingUser = await userModel.findOne({
            $or: [{ username: cleanUsername }, { email: cleanEmail }],
            _id: { $ne: req.user.id },
        })

        if (existingUser) {
            if (existingUser.username === cleanUsername) {
                return res.status(409).json({
                    message: "username already exists",
                })
            }

            if (existingUser.email === cleanEmail) {
                return res.status(409).json({
                    message: "email already exists",
                })
            }

            return res.status(409).json({
                message: "username or email already exists",
            })
        }

        const updatedUser = await userModel
            .findByIdAndUpdate(
                req.user.id,
                {
                    username: cleanUsername,
                    email: cleanEmail,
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
        if (error.code === 11000) return res.status(409).json({ message: "Username or email already exists." })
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
