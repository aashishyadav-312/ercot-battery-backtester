import type { ReactNode } from 'react';
import { bookCallHref } from '../config/contact';
import classes from './BookCall.module.css';

/** A calendar page, drawn like the icons in components/Icons.tsx. */
export function IconCalendar() {
  return (
    <svg className={classes.icon} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
      <path d="M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01" />
    </svg>
  );
}

/** Counts a click in GoatCounter as an event. GoatCounter is only loaded on the live site; anywhere else this does nothing. */
export function countBookCall(): void {
  try {
    (window as unknown as { goatcounter?: { count: (o: object) => void } }).goatcounter?.count({ path: 'book-call', title: 'Book a call', event: true });
  } catch {
    /* blocked or not loaded */
  }
}

interface Props {
  /** "button" (default): the pill used in the header and on About. "text": a plain link for running text such as the footer. */
  variant?: 'button' | 'text';
  /** Header only: on phones show the icon alone. */
  compact?: boolean;
  /** Class for the "text" variant, so it matches the links around it. */
  className?: string;
  children?: ReactNode;
}

/** "Book a call": opens the booking page (or an email when none is set) in a new tab, and counts the click. */
export function BookCall({ variant = 'button', compact = false, className, children }: Props) {
  const href = bookCallHref();
  const common = {
    href,
    target: '_blank',
    rel: 'noopener',
    onClick: countBookCall,
  } as const;
  if (variant === 'text') {
    return <a {...common} className={className}>{children ?? 'Book a call'}</a>;
  }
  return (
    <a {...common} className={`${classes.button}${compact ? ` ${classes.compact}` : ''}`} aria-label="Book a call with Aashish" data-tour={compact ? 'book-call' : undefined}>
      <IconCalendar />
      <span className={classes.text}>{children ?? 'Book a call'}</span>
    </a>
  );
}
