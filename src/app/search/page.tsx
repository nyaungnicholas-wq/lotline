import { redirect } from "next/navigation";

/**
 * The demo-dataset sandbox is retired now that the app runs live — the real
 * for-sale market at /listings is the one true search. Any old /search link
 * (bookmarks, external) lands there.
 */
export default function SearchPage() {
  redirect("/listings");
}
