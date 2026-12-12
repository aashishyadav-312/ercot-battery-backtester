// Home. Pure functions: the Studio section a link jumps to, and the three tour targets. (V7 removed the hub ranking and the four tool cards; v9 removed the three headline figures.)

/** Studio at the section whose card a link points to (`at` is read by Studio and removed from the address once it has scrolled). */
export const STUDIO_SECTION_PARAM = 'at';

/* ------------------------------------------------------------------ tour */

/** The three targets of the tour, in order: the search box, the top nodes list and the watchlist star in the header. */
export const TOUR_ANCHORS = ['hero-search', 'home-range', 'header-watch'] as const;
