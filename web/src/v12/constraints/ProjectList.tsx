// Planned transmission projects that may relieve one constraint, with ERCOT's in-service dates. A date that has passed without ERCOT
// confirming the project says so. "May relieve", never "will": the match is by name or county, not a study.
import { useState } from 'react';
import { PROJECTS_SHOWN, KIND_TEXT, WORDS } from './config';
import { dateView, projectsFor, statusText, type Project } from './model';
import classes from './Constraints.module.css';

interface Props {
  projects: readonly Project[];
  constraint: string;
  /** An interface (WESTEX, NELRIO) has no stations in ERCOT's data, so nothing can be matched to it by name or county. */
  isInterface?: boolean;
  /** The TPIT report's own date, to judge "date passed". */
  asOf: string | null;
  shown?: number;
}

export function ProjectList({ projects, constraint, isInterface = false, asOf, shown = PROJECTS_SHOWN }: Props) {
  const [all, setAll] = useState(false);
  const rows = projectsFor(projects, constraint);
  if (!rows.length && isInterface) return <p className={classes.none} data-testid="projects-interface">{WORDS.interfaceProjects}</p>;
  if (!rows.length) return <p className={classes.none} data-testid="projects-none">No planned project in the ERCOT tracking report matches this constraint by name or county.</p>;
  const list = all ? rows : rows.slice(0, shown);
  return (
    <div data-testid="project-list">
      <ul className={classes.projects}>
        {list.map(({ project: p, kind }) => {
          const when = dateView(p, asOf);
          return (
            <li key={p.id} className={classes.project} data-testid="project">
              <span className={classes.projectTitle}>{p.title}</span>
              <span className={classes.projectMeta}>
                <span className={classes.when} data-passed={when.passed || undefined} data-testid="project-date">{when.text}</span>
                {p.kv ? <span>{p.kv} kV</span> : null}
                {p.owner ? <span>{p.owner}</span> : null}
                {p.status ? <span>{statusText(p.status)}</span> : null}
                <span className={classes.kind} data-kind={kind} data-testid="project-kind">{KIND_TEXT[kind]}</span>
              </span>
            </li>
          );
        })}
      </ul>
      {rows.length > shown && (
        <button type="button" className={classes.more} onClick={() => setAll((v) => !v)} aria-expanded={all}>
          {all ? 'Show fewer' : `Show all ${rows.length}`}
        </button>
      )}
      <p className={classes.fine}>{WORDS.projectCaveat}</p>
    </div>
  );
}
