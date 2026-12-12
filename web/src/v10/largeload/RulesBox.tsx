// The rules box, collapsed: every rule and assumption the page leans on, with its source and date.
import { assumptionRows, ruleRows, type RuleRow } from './model';
import classes from './LargeLoad.module.css';

function Row({ r }: { r: RuleRow }) {
  return (
    <li className={classes.rule} data-testid={`rule-${r.key}`}>
      <span className={classes.ruleHead}>
        {r.title}
        {r.assumption && <span className={classes.tag}>assumption</span>}
        <span className={classes.lab}>as of {r.asOf}</span>
      </span>
      <span>{r.text}</span>
      <ul className={classes.src}>
        {r.sources.map((s) => (<li key={s}><a href={s} target="_blank" rel="noopener noreferrer">{s}</a></li>))}
      </ul>
    </li>
  );
}

export function RulesBox() {
  const rules = ruleRows();
  const assumptions = assumptionRows();
  return (
    <details className={classes.rules} data-testid="rules-box">
      <summary>Rules and assumptions behind this page</summary>
      <p className={`${classes.lab} ${classes.groupLab}`}>Rules</p>
      <ul className={classes.ruleList}>{rules.map((r) => <Row key={r.key} r={r} />)}</ul>
      <p className={`${classes.lab} ${classes.groupLab}`}>Costs, rates and the curtailment proxy</p>
      <ul className={classes.ruleList}>{assumptions.map((r) => <Row key={r.key} r={r} />)}</ul>
    </details>
  );
}
