// Where "Book a call" goes. Set BOOK_CALL_URL to the booking page (a Google Calendar appointment link).
// While it is empty, the button opens an email instead.

/** The booking page. Empty means "not set yet": the button falls back to CALL_MAILTO. */
export const BOOK_CALL_URL = 'https://calendar.app.google/2vik7pGpsx8QNmAd8';

/** The fallback when no booking page is set. */
export const CALL_MAILTO = 'mailto:aashish.yadav@duke.edu?subject=Chargeline%20call';

/** Where the Book a call button points. Pure so it can be tested. */
export const bookCallHref = (url: string = BOOK_CALL_URL): string => (url.trim() ? url.trim() : CALL_MAILTO);
