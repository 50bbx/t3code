import { T, useGT } from "gt-react";
import type { ThreadResultOrder } from "./CommandPalette.logic";

export function ThreadResultSort({
  value,
  onChange,
}: {
  value: ThreadResultOrder;
  onChange: (order: ThreadResultOrder) => void;
}) {
  const gt = useGT();
  return (
    <label className="flex items-center justify-end gap-2 px-2 py-1 text-xs text-muted-foreground">
      <T>Sort threads</T>
      <select
        className="cursor-pointer rounded border bg-background px-2 py-1 text-foreground"
        value={value}
        onKeyDown={(event) => event.stopPropagation()}
        onChange={(event) => {
          onChange(event.target.value as ThreadResultOrder);
        }}
      >
        <option value="relevance">{gt`Best match`}</option>
        <option value="newest">{gt`Newest first`}</option>
        <option value="oldest">{gt`Oldest first`}</option>
        <option value="title">{gt`Title A–Z`}</option>
      </select>
    </label>
  );
}
