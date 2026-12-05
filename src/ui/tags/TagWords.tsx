import type { Hue } from "@/dsl/ir";
import type { TagChange } from "@/note/tags";

import { LineCard, LineItem, LineWord, useLineCard } from "../FileLine";
import { TagEditor } from "./TagEditor";

/**
 * A file's tags on its property line (#679, decision 4.2): each tag a word, as the drawing has it
 * (*writing*), not a pill, and — with none — *Add tag*, quiet. Any of them opens one card under it
 * holding the tags' editor (`TagEditor`, its popover form): the field that suggests the vault's tags
 * and makes a new one, and each tag with the way to take it off. The change goes to `onChange`, the
 * note's own write of its `tags:` line. Locked with no tags, there is nothing to draw.
 */
export function TagWords({
  tags,
  editable,
  locked,
  onChange,
}: {
  tags: readonly string[];
  /** Whether a press may change them now: not while the page is still coming up, nor in a conflict. */
  editable: boolean;
  /** The app is locked: with no tags there is no *Add tag* to offer. */
  locked: boolean;
  onChange(change: TagChange, created?: { name: string; hue: Hue }): Promise<unknown> | void;
}) {
  const card = useLineCard<string>();
  if (!tags.length && locked) return null;
  const open = card.open;
  const editor = open ? (
    <LineCard
      label="Tags"
      anchor={open.anchor}
      hook={{ "data-dag-fileline-card": "tags" }}
      focus="[data-dag-tag-input]"
      onClose={card.close}
    >
      <TagEditor tags={tags} editable={editable} variant="pop" onChange={onChange} />
    </LineCard>
  ) : null;
  /* The card is the line's, after the words, so it stays where it was while the tag it was opened from
     is taken off, or *Add tag* gives way to the first tag. */
  return (
    <>
      {tags.length ? (
        tags.map((tag) => (
          <LineItem key={tag} hook="tag">
            <LineWord
              popup="dialog"
              data-dag-fileline-tag={tag}
              aria-label={`Tag: ${tag}`}
              aria-expanded={open?.key === tag}
              disabled={!editable}
              onClick={card.toggle(tag)}
            >
              {tag}
            </LineWord>
          </LineItem>
        ))
      ) : (
        <LineItem hook="tags">
          <LineWord
            popup="dialog"
            unset
            data-dag-fileline-tag=""
            aria-expanded={open !== null}
            disabled={!editable}
            onClick={card.toggle("")}
          >
            Add tag
          </LineWord>
        </LineItem>
      )}
      {editor}
    </>
  );
}
