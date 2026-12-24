const mongoose = require("mongoose")
const { log } = require("./log")

module.exports = async function connectToDb() {
    if (process.env.DNS_SERVERS) {
        require("node:dns").setServers(process.env.DNS_SERVERS.split(",").map((host) => host.trim()))
    }
    await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000, maxPoolSize: process.env.VERCEL === "1" ? 5 : 30 })
    log("database_connected")
}
