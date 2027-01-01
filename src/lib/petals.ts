import symbol from '../assets/brand/amta-symbol-purple.svg?raw';

/** Read from the logo file, so drawings made of petals always match it. One outline per petal, largest last. */
export const PETALS_VIEW_BOX = symbol.match(/viewBox="([^"]+)"/)![1];
export const PETALS = symbol.match(/ d="([^"]+)"/)![1].match(/M[^Z]*Z/g)!;
