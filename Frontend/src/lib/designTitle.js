export function designTitle(design) {
  const name = design?.title || 'Untitled Design';
  if (!design?.sourceHost) return name;
  return (design.device === 'mobile' ? 'Mobile' : 'Desktop') + ' · ' + name;
}
