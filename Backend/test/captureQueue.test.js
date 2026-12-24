const test = require("node:test")
const assert = require("node:assert/strict")
const { EventEmitter } = require("node:events")
const { createQueue } = require("../src/services/capture")
process.env.LOG_LEVEL = "silent"

function fixture(options = {}) {
    const workers = []
    const queue = createQueue({
        ...options,
        spawn() {
            const worker = new EventEmitter()
            workers.push(worker)
            worker.sent = []
            worker.postMessage = message => worker.sent.push(message)
            worker.terminate = () => { worker.killed = true }
            worker.unref = () => {}
            worker.reply = data => worker.emit("message", {id: worker.sent.at(-1).id, ...data})
            return worker
        },
    })
    return { ...queue, workers }
}

test("boot once, dispatch in order, update positions and isolate screenshots", async () => {
    const { captureWebsite, workers, stop } = fixture({ capacity: 2 })
    const positions = []
    let screenshot
    const first = captureWebsite("first.example", "desktop", false, undefined, buffer => { screenshot = buffer })
    const second = captureWebsite("second.example")
    const third = captureWebsite("third.example", "mobile", false, (stage, pos) => positions.push([stage, pos]))
    await assert.rejects(captureWebsite("fourth.example"), { status: 429 })
    const [worker] = workers
    assert.equal(worker.sent.length, 1)
    worker.reply({ screenshot: new Uint8Array([123]) })
    worker.reply({ result: { fixImages: { 1: new Uint8Array([1]) } } })
    const saved = await first
    assert.equal(saved.buffer, screenshot)
    assert.ok(Buffer.isBuffer(saved.fixImages[1]))
    worker.reply({ error: { status: 422, message: "Not HTML" } })
    await assert.rejects(second, { status: 422 })
    worker.emit("message", { id: 1, screenshot: new Uint8Array([88]) })
    worker.reply({ result: {} })
    assert.equal((await third).buffer, undefined)
    assert.deepEqual(positions, [["queued", 2], ["queued", 1], ["loading", 0]])
    assert.deepEqual(worker.sent.map(item => item.input), ["first.example", "second.example", "third.example"])
    assert.equal(workers.length, 1)
    stop()
    assert.ok(worker.sent.at(-1).stop)
})

test("a worker exit fails only the active job and shutdown drains the next", async () => {
    const { captureWebsite, workers, stop } = fixture()
    const first = captureWebsite("first.example")
    const second = captureWebsite("second.example")
    const third = captureWebsite("third.example")
    workers[0].emit("exit", 1)
    await assert.rejects(first, { status: 503 })
    assert.equal(workers[1].sent[0].input, "second.example")
    stop()
    await assert.rejects(third, { status: 503 })
    await assert.rejects(captureWebsite("another.example"), { status: 503 })
    workers[1].reply({ result: {} })
    await second
    assert.ok(workers[1].sent.at(-1).stop)
})

test("expired requests never run and a stuck renderer is replaced", async () => {
    const { captureWebsite, workers, stop } = fixture({ maxWait: 5, maxRun: 50 })
    const first = assert.rejects(captureWebsite("first.example"), { status: 422 })
    await assert.rejects(captureWebsite("expired.example"), { status: 429 })
    await first
    assert.ok(workers[0].killed)
    assert.equal(workers[0].sent.length, 1)
    const last = captureWebsite("last.example")
    workers[1].reply({ result: {} })
    await last
    stop()
})
