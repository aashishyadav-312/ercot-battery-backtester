// The Monday email sign-up (v9 Step 3). Buttondown hosts the list and sends the email, so the site needs no server and no secret:
// the embed form is a plain form post, and the visitor finishes the sign-up (a human check, then a confirmation email) on Buttondown.
// Source: https://docs.buttondown.com (embedded subscribe forms). As of Dec 12, 2026: free up to 100 subscribers; metadata fields
// travel with the form (`metadata__<key>`); see docs/email.md for what was checked.

/** The Buttondown newsletter's username (public: it is in every sign-up address). */
export const BUTTONDOWN_USER = 'x0aashish';
export const SUBSCRIBE_URL = `https://buttondown.com/api/emails/embed-subscribe/${BUTTONDOWN_USER}`;
/** Subscriber metadata key that carries the visitor's watchlist (`n=A,B&a=X`); the email links to it. Underscore, not hyphen: Buttondown templates cannot read a hyphen. */
export const WATCH_FIELD = 'metadata__watch';
/** Where the Atom feed sits under the shared data folder (written by scripts/build_digest.py). */
export const FEED_PATH = 'digest/feed.xml';
