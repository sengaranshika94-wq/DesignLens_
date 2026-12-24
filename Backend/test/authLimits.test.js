const { test } = require("node:test")
const assert = require("node:assert/strict")
const express = require("express")

async function server(t, vercel, trustProxy = false) {
    const original = process.env.VERCEL
    if (vercel) process.env.VERCEL = "1"
    else delete process.env.VERCEL
    delete require.cache[require.resolve("../src/middlewares/limits")]
    const app = express()
    app.set("trust proxy", trustProxy)
    app.post("/signup", require("../src/middlewares/limits").register, (_req, res) => res.sendStatus(204))
    const listener = await new Promise((resolve) => {
        const instance = app.listen(0, "127.0.0.1", () => resolve(instance))
    })
    t.after(async () => {
        await new Promise((resolve) => listener.close(resolve))
        if (original === undefined) delete process.env.VERCEL
        else process.env.VERCEL = original
    })
    return async (headers = {}) => {
        const result = await fetch(`http://127.0.0.1:${listener.address().port}/signup`, { method: "POST", headers })
        await result.text()
        return result.status
    }
}

test("Vercel signup limits separate visitors and prefer the platform header", async (t) => {
    const send = await server(t, true)
    for (let i = 0; i < 10; i++) {
        assert.equal(await send({ "x-vercel-forwarded-for": "192.0.2.1" }), 204)
    }
    assert.equal(await send({ "x-vercel-forwarded-for": "192.0.2.1", "x-forwarded-for": "192.0.2.2", forwarded: "for=192.0.2.3" }), 429)
    assert.equal(await send({ "x-vercel-forwarded-for": "192.0.2.2" }), 204)
    assert.equal(await send({ "x-forwarded-for": "192.0.2.3" }), 204)
})

test("Vercel signup limits group IPv6 addresses and reject malformed forwarding values", async (t) => {
    const send = await server(t, true)
    for (let i = 0; i < 10; i++) {
        assert.equal(await send({ "x-vercel-forwarded-for": `2001:db8:1234:5600::${i + 1}` }), 204)
    }
    assert.equal(await send({ "x-vercel-forwarded-for": "2001:db8:1234:56ff::abcd" }), 429)
    assert.equal(await send({ "x-vercel-forwarded-for": "2001:db8:1234:5700::1" }), 204)
    for (let i = 0; i < 10; i++) {
        assert.equal(await send({ "x-vercel-forwarded-for": `invalid-${i}`, "x-forwarded-for": `192.0.2.${i}` }), 204)
    }
    assert.equal(await send({ "x-vercel-forwarded-for": "192.0.2.1, 192.0.2.2" }), 429)
})

test("direct hosting ignores client-supplied proxy headers", async (t) => {
    const send = await server(t, false)
    for (let i = 0; i < 10; i++) {
        assert.equal(await send({ "x-vercel-forwarded-for": `192.0.2.${i}`, "x-forwarded-for": `198.51.100.${i}` }), 204)
    }
    assert.equal(await send({ "x-vercel-forwarded-for": "203.0.113.1" }), 429)
})

test("other hosting respects explicitly configured Express proxy trust", async (t) => {
    const send = await server(t, false, 1)
    for (let i = 0; i < 10; i++) assert.equal(await send({ "x-forwarded-for": "192.0.2.1" }), 204)
    assert.equal(await send({ "x-forwarded-for": "192.0.2.1" }), 429)
    assert.equal(await send({ "x-forwarded-for": "192.0.2.2" }), 204)
})
