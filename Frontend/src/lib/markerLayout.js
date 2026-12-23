// Move only the numbered badge. The outline always uses the original element bounds.
export function markerLayout(markers, width, height) {
  const placed = [];
  if (!width || !height) return placed;
  const clamp = (value, size) => Math.max(15, Math.min(size - 15, value));
  for (const { position, element } of markers) {
    const x = (position.x * width) / 100;
    const y = (position.y * height) / 100;
    let left = clamp(x, width);
    let top = clamp(y, height);
    const clear = (a, b) => placed.every((other) => Math.hypot(other.left - a, other.top - b) >= 33);
    // Leave the highlighted text readable. Prefer the closest free edge.
    const halfW = ((element?.w || 0) * width) / 200;
    const halfH = ((element?.h || 0) * height) / 200;
    const offsets = [
      [0, -halfH - 24],
      [0, halfH + 24],
      [-halfW - 24, 0],
      [halfW + 24, 0],
    ].sort(([a, b], [c, d]) => Math.hypot(a, b) - Math.hypot(c, d));
    const free = offsets
      .map(([dx, dy]) => [clamp(x + dx, width), clamp(y + dy, height)])
      .find(([a, b]) => (Math.abs(a - x) >= halfW + 18 || Math.abs(b - y) >= halfH + 18) && clear(a, b));
    if (free) {
      [left, top] = free;
    } else if (!clear(left, top)) {
      search: for (let radius = 36; radius <= 216; radius += 36) {
        for (let i = 0; i < 12; i++) {
          const angle = (i * Math.PI) / 6;
          const a = clamp(x + radius * Math.cos(angle), width);
          const b = clamp(y + radius * Math.sin(angle), height);
          if (clear(a, b)) {
            left = a;
            top = b;
            break search;
          }
        }
      }
    }
    placed.push({ x, y, left, top });
  }
  return placed;
}
