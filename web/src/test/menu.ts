import { screen, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";

/** Open a note's "More actions" menu and choose an item, as a reader would. */
export async function chooseNoteAction(
  user: UserEvent,
  label: string,
  scope: HTMLElement = document.body,
): Promise<void> {
  const [trigger] = within(scope).getAllByRole("button", {
    name: "More actions",
  });
  await user.click(trigger!);
  await user.click(await screen.findByRole("menuitem", { name: label }));
}
