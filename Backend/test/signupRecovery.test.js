const { test } = require("node:test")
const assert = require("node:assert/strict")
const bcrypt = require("bcryptjs")
const { randomUUID } = require("node:crypto")
const users = require("../src/models/userModel")
const { registerController } = require("../src/controllers/authController")

function response() {
    return {
        status(code) {
            this.statusCode = code
            return this
        },
        json(body) {
            this.body = body
            return this
        },
    }
}
test("lost signup response replays success without creating a second user", async (t) => {
    let saved,
        creates = 0
    t.mock.method(users, "findOne", (filter) => {
        const found =
            saved &&
            (!filter.username || filter.username === saved.username) &&
            (!filter.registrationRequestId || filter.registrationRequestId === saved.registrationRequestId)
                ? saved
                : null
        return Object.assign(Promise.resolve(found), { select: async () => found })
    })
    t.mock.method(users, "create", async (data) => {
        creates++
        saved = { ...data, _id: "test-id" }
        return saved
    })
    const body = { username: "tester", password: "Testing123", requestId: randomUUID() }
    const first = response()
    await registerController({ body }, first)
    const replay = response()
    await registerController({ body }, replay)
    assert.equal(first.statusCode, 201)
    assert.equal(replay.statusCode, 201)
    assert.deepEqual(first.body, replay.body)
    assert.equal(creates, 1)
    assert.equal(replay.body.user.registrationRequestId, undefined)
    assert(await bcrypt.compare(body.password, saved.password))
    for (const changed of [
        { requestId: randomUUID() },
        { password: "Different123" },
        { requestId: undefined },
    ]) {
        const denied = response()
        await registerController({ body: { ...body, ...changed } }, denied)
        assert.equal(denied.statusCode, 409)
    }
})
test("concurrent signup insert race recovers the winning account", async (t) => {
    const body = { username: "tester", password: "Testing123", requestId: randomUUID() }
    const saved = { _id: "same", username: body.username, password: await bcrypt.hash(body.password, 10) }
    t.mock.method(users, "findOne", (filter) =>
        filter.registrationRequestId ? { select: async () => saved } : Promise.resolve(null),
    )
    t.mock.method(users, "create", async () => {
        throw { code: 11000 }
    })
    const res = response()
    await registerController({ body }, res)
    assert.equal(res.statusCode, 201)
    assert.equal(res.body.user.id, "same")
})
test("invalid signup identifiers are rejected and internal request IDs stay private", async (t) => {
    const find = t.mock.method(users, "findOne", async () => null)
    for (const requestId of ["", {}, "not-a-uuid"]) {
        const res = response()
        await registerController({ body: { username: "tester", password: "Testing123", requestId } }, res)
        assert.equal(res.statusCode, 400)
    }
    assert.equal(find.mock.callCount(), 0)
    assert.equal(users.schema.path("registrationRequestId").options.select, false)
})
