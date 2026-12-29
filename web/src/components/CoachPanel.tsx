import type { CoachAdvice, CoachPayload } from "../types/trace";

interface CoachPanelProps {
  payload: CoachPayload;
  advice: CoachAdvice;
}

export function CoachPanel({ payload, advice }: CoachPanelProps) {
  return (
    <section className="panel coach-panel">
      <div className="panel-head">
        <div>
          <span className="eyebrow">Deterministic Summary Input</span>
          <h2>SLM / LLM Coach Layer</h2>
        </div>
        <span className="badge badge-ok">Zero raw lat/lon sent</span>
      </div>

      <p className="coach-summary">{advice.summary}</p>

      <div className="coach-grid">
        {advice.adjustments.map((adj) => (
          <div key={`${adj.phase}-${adj.action}`} className="coach-card">
            <span className="phase-tag">{adj.phase.toUpperCase()}</span>
            <p>{adj.action}</p>
          </div>
        ))}
      </div>

      <details className="json-details">
        <summary>Compact Coach JSON Payload</summary>
        <pre className="code-box mono">{JSON.stringify(payload, null, 2)}</pre>
      </details>
    </section>
  );
}
