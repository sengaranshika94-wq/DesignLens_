const mongoose = require("mongoose")

const userSchema = new mongoose.Schema(
    {
        username: {
            type: String,
            required: [true, "a username is required"],
            unique: true,
            trim: true,
        },
        email: {
            type: String,
            trim: true,
        },
        registrationRequestId: { type: String, select: false },
        revokedSessions: {
            type: [new mongoose.Schema({ id: String, expiresAt: Date }, { _id: false })],
            select: false,
            default: undefined,
        },
        password: {
            type: String,
            required: true,
            select: false,
        },
    },
    { timestamps: true },
)
userSchema.index({ email: 1 }, { unique: true, sparse: true, name: "unique_existing_email" })
const userModel = mongoose.model("users", userSchema)

module.exports = userModel
