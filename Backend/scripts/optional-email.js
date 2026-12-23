// One-time upgrade for databases created before account-name-only signup.
require("dotenv").config({ quiet: true })
const mongoose = require("mongoose")
const connect = require("../src/config/database")

async function migrate() {
    await connect()
    const users = mongoose.connection.collection("users")
    const name = "unique_existing_email"
    // Preserve uniqueness during the change. MongoDB 5.0+ supports both indexes at once.
    await users.createIndex({ email: 1 }, { unique: true, sparse: true, name })
    const indexes = await users.indexes()
    const replacement = indexes.find((index) => index.name === name)
    if (!replacement?.unique || !replacement.sparse || replacement.key.email !== 1)
        throw new Error("Missing replacement email index")
    const old = indexes.find((index) => index.name === "email_1")
    if (
        old?.unique &&
        !old.sparse &&
        !old.partialFilterExpression &&
        old.key.email === 1 &&
        Object.keys(old.key).length === 1
    ) {
        await users.dropIndex("email_1")
    }
    console.log("Optional email index ready")
}

migrate()
    .catch((error) => {
        console.error("Index update failed", error.codeName || error.name)
        process.exitCode = 1
    })
    .finally(() => mongoose.disconnect())
