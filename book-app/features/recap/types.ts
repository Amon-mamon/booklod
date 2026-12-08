export interface RecapSlide {
  /** 1 to 5. */
  index: number;
  title: string;
  /** Everything the image says, for people who can't see it. */
  alt: string;
}

/** GET /api/v1/recap */
export interface Recap {
  year: number;
  /** YYYY-MM-DD, both included. */
  start: string;
  end: string;
  slides: RecapSlide[];
}
