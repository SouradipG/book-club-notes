import { useEffect } from "react";

/** Each page sets the tab title, which screen readers announce on navigation. */
export function useDocumentTitle(title: string): void {
  useEffect(() => {
    document.title = title ? `${title} | Book Club Notes` : "Book Club Notes";
  }, [title]);
}
