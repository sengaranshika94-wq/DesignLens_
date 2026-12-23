export const labels = {
  colors: 'Colors',
  fontFamily: 'Font families',
  fontSize: 'Type scale',
  fontWeight: 'Weights',
  lineHeight: 'Line heights',
  spacing: 'Spacing',
  borderRadius: 'Corner radii',
  boxShadow: 'Shadows',
  buttons: 'Buttons',
};
const kebab = (s) => s.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
export function exportSystem({ tokens }, format) {
  const css = [],
    theme = {},
    values = {};
  for (const [group, items] of Object.entries(tokens)) {
    if (!items.length) continue;
    values[group] = {};
    if (group !== 'buttons') theme[group] = {};
    items.forEach(({ value }, i) => {
      const name = 'lens-' + (i + 1);
      values[group][name] = value;
      if (group === 'buttons') {
        for (const [key, v] of Object.entries(value))
          if (v) css.push('  --button-' + (i + 1) + '-' + kebab(key) + ': ' + v + ';');
      } else {
        css.push('  --' + kebab(group) + '-' + (i + 1) + ': ' + value + ';');
        theme[group][name] = value;
      }
    });
  }
  if (format === 'CSS variables') return ['css', ':root {\n' + css.join('\n') + '\n}\n'];
  if (format === 'Tailwind config')
    return ['cjs', 'module.exports = ' + JSON.stringify({ theme: { extend: theme } }, null, 2) + ';\n'];
  return ['json', JSON.stringify(values, null, 2)];
}
