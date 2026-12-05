import { expect, type Locator, type Page } from "./fixture";

/**
 * The property line under a note's title (#679): a file's key properties as words, each a control.
 * A word chosen from a list opens Details' own menu; a typed one — an event's *when* and *where*, a
 * file's tags — opens a card under it holding Details' own controls, which is where a check finds
 * them while Details is shut.
 */

/** A word on the line, by its property: `status`, `priority`, `project`, `due`, `when`, `where`, `target`… */
export const lineWord = (page: Page, property: string): Locator => page.locator(`.dag-note-view [data-dag-fileline-${property}]`);

/** Press a typed word, unless its card is open already, and return the card. `tag` names the tag word to press (the first, unsaid). */
export async function lineCard(page: Page, which: "when" | "where" | "tags", tag?: string): Promise<Locator> {
  const word =
    which === "tags"
      ? page
          .locator(
            tag === undefined ? ".dag-note-view [data-dag-fileline-tag]" : `.dag-note-view [data-dag-fileline-tag="${tag}"]`,
          )
          .first()
      : lineWord(page, which);
  const card = page.locator(`[data-dag-fileline-card="${which}"]`);
  /* Open already: a second press would shut it. */
  if (await card.isVisible()) return card;
  await word.click();
  await expect(card).toBeVisible();
  return card;
}

/** The window row's *Details*, which opens and folds the page's Details in the side panel. */
export const detailsToggle = (page: Page): Locator => page.locator("[data-dag-windowrow] [data-dag-details-toggle]");
