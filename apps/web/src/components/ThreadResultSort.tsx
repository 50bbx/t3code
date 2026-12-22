import { useGT } from "gt-react";
import { ArrowDownUpIcon } from "lucide-react";
import type { ThreadResultOrder } from "./CommandPalette.logic";
import { SidebarHeaderIconButton } from "./sidebar/SidebarThreadHeader";
import { Button } from "./ui/button";
import {
  Menu,
  MenuTrigger,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRadioItemIndicator,
} from "./ui/menu";

export function ThreadResultSort({
  value,
  onChange,
  sidebar = false,
}: {
  value: ThreadResultOrder;
  onChange: (order: ThreadResultOrder) => void;
  sidebar?: boolean;
}) {
  const gt = useGT();
  const label = gt`Sort threads`;
  const labels = {
    relevance: gt`Best match`,
    newest: gt`Newest first`,
    oldest: gt`Oldest first`,
    title: gt`Title A–Z`,
  } satisfies Record<ThreadResultOrder, string>;
  return (
    <Menu>
      <MenuTrigger
        render={
          sidebar ? (
            <SidebarHeaderIconButton label={label} />
          ) : (
            <Button size="icon-sm" variant="ghost-muted" aria-label={label} title={label} />
          )
        }
      >
        <ArrowDownUpIcon aria-hidden className="size-4" />
      </MenuTrigger>
      <MenuPopup align="end">
        <MenuRadioGroup value={value} onValueChange={(next) => onChange(next as ThreadResultOrder)}>
          {(Object.keys(labels) as ThreadResultOrder[]).map((order) => (
            <MenuRadioItem key={order} value={order} closeOnClick>
              <span className="flex items-center justify-between gap-3">
                {labels[order]}
                <MenuRadioItemIndicator />
              </span>
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  );
}
