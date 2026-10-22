"use client";

import { FiledList } from "@/components/FiledList";

/**
 * The ones worth a call. This is the shortest list in the product and it is
 * meant to be, because a favourites tab with sixty companies in it is a to do
 * list nobody works.
 */
export default function FavouritesPage() {
  return (
    <FiledList
      standing="favourite"
      eyebrow="Favourites"
      title="No favourites yet"
      lead="Kept because somebody read the finding and decided it was worth a call. Grouped by industry, so five calls in a row are five versions of one conversation rather than five cold starts."
      emptyTitle="Nothing has been favourited"
      emptyNote="Open the scanner, read a company, and press Favourite. It lands here with your initials and the date on it."
    />
  );
}
