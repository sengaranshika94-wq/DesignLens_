// Short handoff from capture to analysis. Fall back to durable storage
// after consumption, a worker restart or a request on another instance.
const images = new Map()
const maxBytes = 12 * 1024 * 1024
let bytes = 0
function remove(key) {
    const item = images.get(key)
    if (item) {
        clearTimeout(item.timer)
        bytes -= item.buffer.length
        images.delete(key)
    }
    return item?.buffer
}
function remember(design, buffer) {
    if (!design._id || !design.user || !design.sourceHost || buffer.length > maxBytes) return
    const key = design.user + "/" + design._id
    remove(key)
    while (bytes + buffer.length > maxBytes) remove(images.keys().next().value)
    const timer = setTimeout(() => remove(key), 90000)
    timer.unref()
    images.set(key, { buffer, timer })
    bytes += buffer.length
}
function take(design) {
    return remove(design.user + "/" + design._id)
}
module.exports = { remember, take }
