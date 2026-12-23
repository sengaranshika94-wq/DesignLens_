const assert = require("node:assert/strict")
const { test } = require("node:test")
const { extract } = require("../src/services/designSystem")
const { plan } = require("../src/services/fixStudio")
test("measured tokens count usage and identify nearby sizes without exporting arbitrary CSS", () => {
    const row = {
        color: "rgb(0, 0, 0)",
        background: "rgba(255, 255, 255, 0.5)",
        size: "14px",
        family: '"Open Sans", sans-serif',
        weight: "500",
        line: "21px",
        space: ["8px", "0px", "8px"],
        radius: "4px",
        button: true,
        padding: "8px 16px",
        shadow: "rgba(0, 0, 0, 0.1) 0px 1px 2px 0px",
    }
    const { tokens, notes } = extract([
        row,
        { ...row, size: "15px", family: "a; } body { display:none", shadow: "url(example)" },
    ])
    assert.deepEqual(tokens.colors, [
        { value: "#000000", count: 2 },
        { value: "#FFFFFF80", count: 2 },
    ])
    assert.deepEqual(tokens.spacing, [{ value: "8px", count: 4 }])
    assert.equal(tokens.fontFamily.length, 1)
    assert.equal(tokens.boxShadow.length, 1)
    assert.equal(tokens.buttons[0].value.padding, "8px 16px")
    assert.match(notes.join(" "), /14px and 15px/)
})
test("fixes follow the measured element and label optional experiments", () => {
    const e = { index: 19, tag: "a", label: "New story", x: 24, y: 11, w: 5, h: 2, metrics: { font: 10 } }
    assert.equal(plan([e])[0].rule, "font")
    assert.equal(plan([e])[0].index, 19)
    assert.equal(plan([{ ...e, metrics: { font: 14 } }])[0].rule, "explore")
    assert.deepEqual(plan([]), [])
})
