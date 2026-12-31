import { RESEARCH_MODEL_NAME } from "../../../domain/budget";
import { AGENTS, METRICS, RUBRICS } from "../../../domain/explain";
import { DEFAULT_WEIGHTS, DIMENSION_LABELS, DIMENSIONS } from "../../../domain/scoring";
import { human } from "../../../domain/stages";
import { RubricRules } from "../../_components/explain";
import { PageHeader, Section } from "../../_components/kit";

const sentence = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}.`;

export default function GuidePage() {
  return (
    <>
      <PageHeader
        title="How it works"
        sub="Seven agents gather and check public evidence. Six scores turn it into a fit. Each match then gets a score and an estimate of the hours it could save."
      />
      <nav className="row guide-nav" aria-label="On this page">
        <a href="#numbers">The numbers</a>
        <a href="#fit">The six fit scores</a>
        <a href="#agents">The seven agents</a>
      </nav>
      <Section id="numbers" title="What each number means">
        <ul className="guide-list">
          {Object.entries(METRICS).map(([k, m]) => (
            <li key={k} data-hue={k === "fit" ? "fit-score" : k}>
              <div>
                <h3>{m.name}</h3>
                <span className="sub">{m.unit}</span>
              </div>
              <div>
                <p>
                  <strong>{sentence(m.short)}</strong>
                </p>
                <p>{m.how}</p>
                <p className="muted">{m.not}</p>
              </div>
            </li>
          ))}
        </ul>
      </Section>
      <Section id="fit" title="The six fit scores">
        <p className="muted lead">
          Each is scored from 0 to 100, then weighted to make the fit. These are the default
          weights. A strategy can use its own.
        </p>
        <ul className="guide-list">
          {DIMENSIONS.map((d) => (
            <li key={d} data-hue={d}>
              <div>
                <h3>{DIMENSION_LABELS[d]}</h3>
                <span className="sub num">{DEFAULT_WEIGHTS[d]}% of fit</span>
              </div>
              <div>
                <p>
                  <strong>{RUBRICS[d].question}</strong>
                </p>
                <RubricRules r={RUBRICS[d]} />
              </div>
            </li>
          ))}
        </ul>
      </Section>
      <Section id="agents" title="The seven agents">
        <p className="muted lead">
          They run in this order, and each uses what the ones before it stored. With an OpenAI key,
          each one also asks {RESEARCH_MODEL_NAME} for help, and code checks every answer. Without a
          key they follow fixed rules.
        </p>
        <ol className="guide-list">
          {AGENTS.map((a, i) => (
            <li key={a.key} data-hue={a.key}>
              <div>
                <h3 className="agent-name">
                  {i + 1}. {human(a.key)}
                </h3>
              </div>
              <div>
                <p>
                  <strong>{a.job}.</strong>
                </p>
                <p>Reads: {a.reads}.</p>
                <p>Produces: {a.produces}.</p>
                <p>With AI: {a.ai}.</p>
              </div>
            </li>
          ))}
        </ol>
      </Section>
    </>
  );
}
