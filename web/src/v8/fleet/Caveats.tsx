// The box that sits on every Fleet screen: what the estimate leaves out, where it comes from, and a way to report a wrong match.
import { NOT_INCLUDED, SOURCE_LINE, WRONG_MATCH_MAILTO } from './config';
import classes from './Fleet.module.css';

export function Caveats({ assumptions = [] }: { assumptions?: readonly string[] }) {
  return (
    <aside className={classes.caveats} id="fleet-caveats" aria-labelledby="fleet-caveats-title" data-testid="fleet-caveats">
      <h2 id="fleet-caveats-title">What these estimates leave out</h2>
      <p>{SOURCE_LINE} They are estimates, not what any owner booked.</p>
      <ul>
        {NOT_INCLUDED.map((t) => <li key={t}>{t}</li>)}
      </ul>
      {assumptions.length > 0 && (
        <>
          <p>How the estimate is made:</p>
          <ul data-testid="fleet-assumptions">{assumptions.map((t) => <li key={t}>{t}</li>)}</ul>
        </>
      )}
      <p>
        Names, owners and sizes come from EIA-860M, matched to ERCOT resource names by name and county; batteries that could not be matched show the ERCOT name.{' '}
        <a href={WRONG_MATCH_MAILTO}>Report a wrong match</a>. <a href="#/learn/method">How the estimate works</a>.
      </p>
    </aside>
  );
}
