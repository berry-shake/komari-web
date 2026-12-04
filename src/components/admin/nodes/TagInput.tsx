import { useState } from "react";
import { Badge, DropdownMenu, Flex } from "@radix-ui/themes";
import { X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { addTags, splitTagInput, TAG_PICKER_COLORS, tagColor, type Tag } from "./model.ts";

/** Tags shown as badges, in the colours the public pages use. */
export function TagList({ tags, size = "1" }: { tags: Tag[]; size?: "1" | "2" }) {
  return (
    <>
      {tags.map((tag, i) => (
        <Badge key={`${tag.text}-${i}`} size={size} variant="soft" color={tagColor(tag, i)}>
          {tag.text}
        </Badge>
      ))}
    </>
  );
}

/**
 * Edits tags as chips. Enter, `;` or `,` adds what was typed; a chip's menu
 * sets its colour or removes it; Backspace in the empty field removes the last.
 */
export function TagInput({ value, onChange, id }: { value: Tag[]; onChange: (tags: Tag[]) => void; id?: string }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState("");

  const commit = (text = draft) => {
    const parts = splitTagInput(text);
    if (parts.length) onChange(addTags(value, parts));
    setDraft("");
  };
  const update = (index: number, tag: Tag | null) => onChange(value.flatMap((old, i) => (i !== index ? [old] : tag ? [tag] : [])));

  return (
    <Flex
      wrap="wrap"
      align="center"
      gap="1"
      className="rounded-[var(--radius-2)] px-1.5 py-1 focus-within:outline-2 focus-within:outline-[var(--focus-8)] focus-within:-outline-offset-1"
      style={{ boxShadow: "inset 0 0 0 1px var(--gray-a7)", minHeight: "var(--space-6)", background: "var(--color-surface)" }}
    >
      {value.map((tag, i) => (
        <DropdownMenu.Root key={`${tag.text}-${i}`}>
          <DropdownMenu.Trigger>
            <button type="button" className="cursor-pointer" aria-label={t("node_admin.tag_menu", { tag: tag.text })}>
              <Badge size="2" variant="soft" color={tagColor(tag, i)}>
                {tag.text}
                <X size={12} aria-hidden className="opacity-60" />
              </Badge>
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Content size="1">
            <DropdownMenu.Label>{t("node_admin.tag_color")}</DropdownMenu.Label>
            <Flex wrap="wrap" gap="1" px="2" pb="2" style={{ maxWidth: 196 }}>
              {TAG_PICKER_COLORS.map((color) => (
                <DropdownMenu.Item
                  key={color}
                  onSelect={() => update(i, { ...tag, color })}
                  aria-label={color}
                  className="!h-6 !w-6 !p-0 justify-center"
                >
                  <span
                    className="block size-4 rounded-full"
                    style={{ background: `var(--${color}-9)`, outline: tag.color === color ? "2px solid var(--gray-12)" : undefined, outlineOffset: 1 }}
                  />
                </DropdownMenu.Item>
              ))}
            </Flex>
            <DropdownMenu.Item onSelect={() => update(i, { ...tag, color: null })}>{t("node_admin.tag_color_auto")}</DropdownMenu.Item>
            <DropdownMenu.Separator />
            <DropdownMenu.Item color="red" onSelect={() => update(i, null)}>
              {t("node_admin.tag_remove")}
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Root>
      ))}
      <input
        id={id}
        value={draft}
        onChange={(e) => {
          // Pasting "a;b" or typing a separator adds the finished part.
          const text = e.target.value;
          if (/[;,，；]/.test(text)) {
            const last = text.split(/[;,，；]/).pop() ?? "";
            commit(text.slice(0, text.length - last.length));
            setDraft(last);
          } else setDraft(text);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          } else if (e.key === "Backspace" && draft === "" && value.length) {
            update(value.length - 1, null);
          }
        }}
        onBlur={() => commit()}
        placeholder={value.length ? "" : t("node_admin.tags_placeholder")}
        className="min-w-[8rem] flex-1 bg-transparent px-1 text-[length:var(--font-size-2)] outline-none"
        style={{ height: 24 }}
      />
    </Flex>
  );
}
