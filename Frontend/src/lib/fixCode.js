export function project(basis, selected) {
  const scores = { ...basis.base };
  basis.penalties.forEach((cost, index) => {
    if (selected.has(index)) return;
    for (const [key, amount] of Object.entries(cost)) scores[key] = Math.max(0, scores[key] - amount);
  });
  const values = Object.values(scores);
  return { scores, total: Math.round(values.reduce((a, b) => a + b, 0) / values.length) };
}

function target(key, item, index) {
  const styles = {};
  for (const decl of (item.css || item.cssFix || '').split(';')) {
    const [k, v] = decl.trim().split(':');
    if (
      v &&
      /^(color|font-size|line-height|column-gap|align-items)$/.test(k) &&
      /^(#[a-fA-F0-9]{6}|[0-9.]+(px)?|center)$/.test(v.trim())
    )
      styles[k] = v.trim();
  }
  return {
    key,
    index,
    title: item.title,
    label: item.label || item.element?.label,
    styles,
    name: item.rule || 'fix',
    parent: ['gap', 'alignment'].includes(item.rule),
  };
}
export function choices(analysis) {
  const actions = analysis.design.fixStudio?.actions || [];
  const issues = analysis.issues || [];
  const plans = actions.map((action, i) =>
    target(
      'action:' + i,
      action,
      issues.findIndex((issue) => issue.rule === action.rule),
    ),
  );
  const extra = issues
    .map((issue, i) => target('issue:' + i, issue, i))
    .filter((t) => !plans.some((p) => p.index === t.index));
  return { plans, extra };
}

export const formats = ['HTML + CSS', 'React', 'Tailwind CSS', 'Next.js'];
const camel = (k) => k.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());

export function snippet(fixes, format) {
  const blocks = fixes.flatMap(({ styles, key, name, parent }) => {
    const entries = Object.entries(styles);
    if (!entries.length) return [];
    const id = key.replace(':', '-');
    const cls = 'dl-' + name + '-' + id;
    const where = parent ? 'parent flex row' : 'target element';
    const css = entries.map(([k, v]) => '  ' + k + ': ' + v + ';').join('\n');
    if (format === 'HTML + CSS')
      return [
        '<!-- Add class="' +
          cls +
          '" to the ' +
          where +
          ' -->\n<style>\n.' +
          cls +
          ' {\n' +
          css +
          '\n}\n</style>',
      ];
    if (format === 'Tailwind CSS')
      return [
        '<!-- ' +
          id +
          ' · ' +
          where +
          ' -->\nclass="' +
          entries.map(([k, v]) => '[' + k + ':' + v + ']').join(' ') +
          '"',
      ];
    const variable = camel(cls.replace(/-(\d+)$/, '$1')).replaceAll('-', '');
    const props = entries.map(([k, v]) => '  ' + camel(k) + ': ' + JSON.stringify(v) + ',').join('\n');
    const typed = format === 'Next.js' ? ' satisfies CSSProperties' : '';
    return [
      '// ' +
        where +
        ' · style={{ ...' +
        variable +
        ' }}\nexport const ' +
        variable +
        ' = {\n' +
        props +
        '\n}' +
        typed +
        ';',
    ];
  });
  if (!blocks.length) return '';
  return (
    (format === 'Next.js' ? "import type { CSSProperties } from 'react';\n\n" : '') +
    blocks.join('\n\n') +
    '\n'
  );
}
