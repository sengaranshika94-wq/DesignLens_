const categories = {
  performance: 'Performance',
  accessibility: 'Accessibility',
  seo: 'SEO',
  'best-practices': 'Best practices',
};
const metrics = {
  'first-contentful-paint': 'First contentful paint',
  'largest-contentful-paint': 'Largest contentful paint',
  'total-blocking-time': 'Total blocking time',
  'cumulative-layout-shift': 'Cumulative layout shift',
};

export default function SiteAudit({ design }) {
  if (!design?.sourceHost) return null;
  const audit = design.audit;
  if (!audit)
    return (
      <p className="text-sm text-muted-foreground">
        This capture predates browser audits. Analyze the URL again for Lighthouse and axe results.
      </p>
    );
  const { lab, axe, responsive } = audit;
  return (
    <section className="space-y-5 rounded-2xl border border-border bg-card p-5 sm:p-6">
      <div>
        <h2 className="text-lg font-semibold">Browser audit</h2>
        {audit.lightweight && (
          <p className="mt-2 text-sm">The first capture stalled. This retry reduced visual effects, so filters and shadows may differ.</p>
        )}
        <p className="mt-1 text-sm text-muted-foreground">
          Lighthouse lab scores for the {design.device || 'desktop'} layout. Replayed resources exclude real
          network latency and may omit blocked content. These scores are separate from the AI assessment.
        </p>
      </div>
      {lab ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {Object.entries(categories).map(([id, label]) => {
              const score = lab.scores?.[id];
              return (
                <div className="rounded-xl border border-border p-3" key={id}>
                  <div className="text-xs text-muted-foreground">{label}</div>
                  <div className="mt-2 text-2xl font-bold tabular-nums">
                    {score ?? '—'}
                    {score != null && (
                      <span className="text-xs font-normal text-muted-foreground"> / 100</span>
                    )}
                  </div>
                  {score != null && (
                    <div className="mt-3 h-1 rounded bg-secondary">
                      <div
                        className={
                          score >= 90
                            ? 'h-full bg-emerald-500'
                            : score >= 50
                              ? 'h-full bg-amber-500'
                              : 'h-full bg-red-500'
                        }
                        style={{ width: score + '%' }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <dl className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
            {Object.entries(metrics).map(
              ([id, label]) =>
                lab.metrics?.[id] != null && (
                  <div key={id}>
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="mt-1 font-semibold">
                      {lab.metrics[id]}
                      {id !== 'cumulative-layout-shift' && ' ms'}
                    </dd>
                  </div>
                ),
            )}
          </dl>
          {!!lab.findings?.length && (
            <details>
              <summary className="cursor-pointer text-sm font-medium">
                Lighthouse recommendations ({lab.findings.length})
              </summary>
              {lab.findings.map((item) => (
                <div className="mt-3 border-t border-border pt-3 text-sm" key={item.category + item.title}>
                  <p className="text-xs text-primary">{categories[item.category]}</p>
                  <h3 className="font-medium">{item.title}</h3>
                  <p className="mt-1 text-muted-foreground">{item.description}</p>
                </div>
              ))}
            </details>
          )}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          {audit.labSkipped
            ? 'Lighthouse is disabled on this server to keep page capture available.'
            : 'Lighthouse did not finish. Run a fresh URL capture to retry.'}
        </p>
      )}
      {responsive && (
        <div className="border-t border-border pt-4 text-sm">
          <h3 className="font-semibold">Responsive layout</h3>
          <p className="mt-1 text-muted-foreground">
            {responsive.layoutWidth} px layout ·{' '}
            {responsive.viewport ? 'Viewport tag present' : 'Missing viewport tag'} ·{' '}
            {responsive.overflow
              ? responsive.overflow + ' px horizontal overflow'
              : 'No horizontal overflow detected'}
          </p>
          {!!responsive.overflow && (
            <p>Check for fixed-width containers and oversized media at this width.</p>
          )}
          {!responsive.viewport && (
            <code className="block break-all text-xs">
              {'<meta name="viewport" content="width=device-width, initial-scale=1">'}
            </code>
          )}
        </div>
      )}
      {axe ? (
        <details className="border-t border-border pt-4 text-sm">
          <summary className="cursor-pointer font-semibold">
            axe accessibility · {axe.violations.length} rules flagged
          </summary>
          <p className="mt-2 text-muted-foreground">
            {axe.passed} rules passed · {axe.review} need manual review. Automated checks cover the main
            document only.
          </p>
          {axe.violations.map((v) => (
            <div key={v.id} className="mt-3 rounded-xl bg-secondary/50 p-3">
              <div className="text-xs font-medium capitalize text-primary">
                {v.impact} · {v.count} affected
              </div>
              <h4 className="mt-1 font-medium">{v.title}</h4>
              <p className="mt-1 text-muted-foreground">{v.description}</p>
            </div>
          ))}
        </details>
      ) : (
        <p className="text-sm text-muted-foreground">axe results unavailable for this capture.</p>
      )}
    </section>
  );
}
