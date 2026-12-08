import { BookCall } from '../contact/BookCall';
import classes from './Home6.module.css';

/** The last band on Home: one line and the Book a call button. */
export function BookBand() {
  return (
    <section className={classes.bookBand} aria-labelledby="book-title" data-testid="book-band">
      <h2 id="book-title" className={classes.bookTitle}>Working on a site in ERCOT? Talk it through.</h2>
      <BookCall />
    </section>
  );
}
