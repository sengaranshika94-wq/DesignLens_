const test = require("node:test")
const assert = require("node:assert/strict")
const sharp = require("sharp")
const { checkContent } = require("../src/services/rendering")
const jobs = require("../src/services/captureJobs")
const handoff = require("../src/services/imageHandoff")
const { checks } = require("../src/services/cssAudit")

test("blank and loading screens cannot become scored reports", async () => {
    const blank = sharp({ create: { width: 300, height: 100, channels: 3, background: "#fff" } })
    await assert.rejects(checkContent(await blank.png().toBuffer(), { content: true }), { incomplete: true })
    const image = await blank.composite([{ input: Buffer.from('<svg width="200" height="50"><rect width="200" height="50" fill="black"/></svg>') }]).png().toBuffer()
    await assert.rejects(checkContent(image, { loading: true }), { incomplete: true })
    await checkContent(image, { content: true })
})

test("only the requesting account can poll progress, and only saved IDs leave the job", async () => {
    let finish
    const job = jobs.start("a", progress => {
        progress("measuring")
        return new Promise(resolve => { finish = resolve })
    })
    const poll = id => jobs.status({ params: {job}, user: {id} }, {
        set() {}, status(code) { return { json: body => ({ code, body }) } },
    })
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(poll("b").code, 404)
    assert.equal(poll("a").body.stage, "measuring")
    finish({design:{_id:"saved", screenshotUrl:"private"}})
    await new Promise(resolve => setImmediate(resolve))
    assert.deepEqual(poll("a").body.design, {_id:"saved"})
    assert.equal(poll("b").code, 404)
})

test("capture image handoff is owner scoped, one use and skips manual uploads", () => {
    const design = { _id: "1", user: "a", sourceHost: "example.com" }
    const image = Buffer.from("private")
    handoff.remember(design, image)
    assert.equal(handoff.take({...design,user:"b"}), undefined)
    assert.equal(handoff.take(design), image)
    assert.equal(handoff.take(design), undefined)
    handoff.remember({...design,sourceHost:undefined}, image)
    assert.equal(handoff.take(design), undefined)
})

test("clipped icons use a visible representative marker and do not duplicate a row", () => {
    const icon = { tag: "icon", clipped:"left", x: 3, y: 92, w: 6, h: 7, label: "Calendar", metrics: {} }
    const issues = checks([icon, {...icon,x:97,clipped:"right"}])
    assert.equal(issues.length, 1)
    assert.equal(issues[0].rule, "clipped")
    assert.equal(issues[0].position.x, 3)
})

test("an AI sub-caption warning does not duplicate measured small text", () => {
    const { combine } = require("../src/services/cssAudit")
    const e = { label: "A place for everyday team chat", tag: "small", metrics: { font: 9 }, x: 65, y: 14 }
    const ai = { title: "Small Sub-caption Text", element: e, position: { x: e.x, y: e.y } }
    assert.deepEqual(combine([ai], [e]).map(issue => issue.rule), ["font"])
})
