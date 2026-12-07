import type { AnchorHTMLAttributes } from 'react';
import type { Page } from '../../shell/route';
import { hashQuery, scenarioHash } from './scenario';

type Props = { page: Page } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>;

const live = (page: Page) => scenarioHash(page, hashQuery(window.location.hash));

/**
 * A link to a page that carries the whole scenario. Studio rewrites the address as the inputs change without a navigation, so the
 * address is read again when the pointer arrives, the link gets focus or it is clicked; a link opened in a new tab is never stale.
 */
export function ScenarioLink({ page, onClick, onFocus, onMouseEnter, onPointerDown, children, ...rest }: Props) {
  const refresh = (e: { currentTarget: HTMLAnchorElement }) => e.currentTarget.setAttribute('href', live(page));
  return (
    <a
      {...rest}
      href={live(page)}
      onMouseEnter={(e) => { refresh(e); onMouseEnter?.(e); }}
      onFocus={(e) => { refresh(e); onFocus?.(e); }}
      onPointerDown={(e) => { refresh(e); onPointerDown?.(e); }}
      onClick={(e) => { refresh(e); onClick?.(e); }}
    >
      {children}
    </a>
  );
}
