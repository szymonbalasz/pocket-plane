// scenes-map's token menu entries (FR-MAP-18): rename, image, shape (FR-MAP-35), size (FR-MAP-150),
// owner, hide/reveal, mark dead / alive (FR-MAP-151), teleport (FR-MAP-121), duplicate, delete (no confirm). Each sends one `map.*` intent; the server decides.
// FR-MAP-152 (#487): shape, size, owner, hide / reveal, dead / alive and delete act on every
// selected token when the right-clicked one is in the selection (one intent each, one toast for
// refusals); deleting several asks first. Rename, image, teleport, mirror, duplicate: this one.
import type { PlayerRecord } from "@shared/campaign-management/schemas";
import {
  MAP_INTENTS,
  TOKEN_SIZES,
  TOKEN_TYPE,
  TokenName,
  type TokenRecord,
  type TokenShape,
  type TokenSize,
} from "@shared/scenes-map/schemas";
import { Button } from "@ui/components/ui/button";
import {
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@ui/components/ui/menus";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@ui/components/ui/overlays";
import { AssetPickerDialog } from "@ui/features/assets-pipeline/AssetPicker";
import { useDefinitions } from "@ui/features/compendium/definitions";
import { toastReject, useMapIntent } from "@ui/features/scenes-map/intents";
import { actedOnIds } from "@ui/features/scenes-map/selection-logic";
import { startMirrorPick, startTeleport } from "@ui/features/scenes-map/teleport-tool";
import { startMapWalk } from "@ui/features/walks/map-walk";
import { useRecords } from "@ui/sync/store";
import {
  CopyIcon,
  EyeIcon,
  EyeOffIcon,
  FlipHorizontal2Icon,
  FootprintsIcon,
  HeartPulseIcon,
  ImageIcon,
  PencilIcon,
  ScalingIcon,
  ShapesIcon,
  SkullIcon,
  Trash2Icon,
  UserIcon,
  WandSparklesIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { NameFormDialog } from "./NameFormDialog";
import { getMapSelection, setMapSelection, useActedOnIds } from "./selection";
import type { TokenMenuDialogProps, TokenMenuEntry, TokenMenuItemProps } from "./token-menu";

const NONE = "__none__";

const SHAPES: { value: TokenShape; label: string }[] = [
  { value: "round", label: "Round" },
  { value: "square", label: "Square" },
  { value: "none", label: "None" },
];

const SIZE_LABELS: Record<TokenSize, string> = {
  tiny: "Tiny",
  small: "Small",
  medium: "Medium",
  large: "Large",
  huge: "Huge",
  gargantuan: "Gargantuan",
};

function useSend() {
  const send = useMapIntent();
  return (name: string, payload: unknown) => send(name, payload).catch(toastReject);
}

/**
 * FR-MAP-152: one intent per payload, all at once; refusals show one toast (the first), not one
 * per token.
 */
export async function sendEach(
  send: (name: string, payload: unknown) => Promise<unknown>,
  name: string,
  payloads: readonly unknown[],
  onReject: (err: unknown) => void = toastReject,
): Promise<void> {
  const results = await Promise.allSettled(payloads.map((p) => send(name, p)));
  const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
  if (failed) onReject(failed.reason);
}

/** FR-MAP-152: the tokens a menu action acts on (the right-clicked one first if alone). */
function useActed(token: TokenRecord): TokenRecord[] {
  const ids = useActedOnIds(token.id);
  const tokens = useRecords<TokenRecord>(TOKEN_TYPE);
  return useMemo(() => {
    const byId = new Map(tokens.map((t) => [t.id, t]));
    const out = ids.flatMap((id) => byId.get(id) ?? []);
    return out.length > 0 ? out : [token];
  }, [ids, tokens, token]);
}

/** Sends `patch` to each acted-on token it would change. */
function useSendAll() {
  const send = useMapIntent();
  return <K extends keyof TokenRecord>(
    acted: readonly TokenRecord[],
    key: K,
    value: TokenRecord[K],
  ) =>
    void sendEach(
      send,
      MAP_INTENTS.updateToken,
      acted.filter((t) => t[key] !== value).map((t) => ({ tokenId: t.id, [key]: value })),
    );
}

/** " 3 tokens" after an action's label when acting on several. */
const tokensSuffix = (n: number) => (n > 1 ? ` ${n} tokens` : "");

/** " (3)" after a submenu label when acting on several. */
const many = (n: number) => (n > 1 ? ` (${n})` : "");

export const scenesMapTokenMenu: readonly TokenMenuEntry[] = [
  {
    id: "map.rename",
    order: 10,
    Item: ({ openDialog }: TokenMenuItemProps) => (
      <DropdownMenuItem data-testid="map-token-menu-rename" onSelect={openDialog}>
        <PencilIcon /> Rename…
      </DropdownMenuItem>
    ),
    Dialog: function RenameToken({ token, close }: TokenMenuDialogProps) {
      const send = useMapIntent();
      return (
        <NameFormDialog
          open
          onOpenChange={(o) => !o && close()}
          title="Rename token"
          initial={token.name}
          schema={TokenName}
          testId="map-token-rename"
          onSubmit={(name) => send(MAP_INTENTS.updateToken, { tokenId: token.id, name })}
        />
      );
    },
  },
  {
    id: "map.image",
    order: 20,
    Item: ({ openDialog }: TokenMenuItemProps) => (
      <DropdownMenuItem data-testid="map-token-menu-image" onSelect={openDialog}>
        <ImageIcon /> Image…
      </DropdownMenuItem>
    ),
    Dialog: function TokenImage({ token, close }: TokenMenuDialogProps) {
      const send = useSend();
      return (
        <AssetPickerDialog
          open
          onOpenChange={(o) => !o && close()}
          title="Token image"
          context="token"
          initialSelectedId={token.imageAssetId}
          onSelect={(id) =>
            void send(MAP_INTENTS.updateToken, { tokenId: token.id, imageAssetId: id })
          }
        />
      );
    },
  },
  {
    id: "map.shape",
    order: 25,
    Item: function ShapeItem({ token }: TokenMenuItemProps) {
      const acted = useActed(token);
      const sendAll = useSendAll();
      return (
        <DropdownMenuSub>
          <DropdownMenuSubTrigger data-testid="map-token-menu-shape" data-count={acted.length}>
            <ShapesIcon /> Shape{many(acted.length)}
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup
              value={token.shape}
              onValueChange={(v) => sendAll(acted, "shape", v as TokenShape)}
            >
              {SHAPES.map((sh) => (
                <DropdownMenuRadioItem
                  key={sh.value}
                  value={sh.value}
                  data-testid="map-token-shape-option"
                  data-value={sh.value}
                >
                  {sh.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      );
    },
  },
  {
    id: "map.size",
    order: 28,
    Item: function SizeItem({ token }: TokenMenuItemProps) {
      const acted = useActed(token);
      const sendAll = useSendAll();
      const ids = useMemo(() => [token.definitionId], [token.definitionId]);
      const own = useDefinitions(ids).byId.get(token.definitionId)?.statBlock.size;
      return (
        <DropdownMenuSub>
          <DropdownMenuSubTrigger data-testid="map-token-menu-size" data-count={acted.length}>
            <ScalingIcon /> Size{many(acted.length)}
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup
              value={token.size}
              onValueChange={(v) => sendAll(acted, "size", v as TokenSize)}
            >
              {TOKEN_SIZES.map((size) => (
                <DropdownMenuRadioItem
                  key={size}
                  value={size}
                  data-testid="map-token-size-option"
                  data-value={size}
                  data-own={size === own}
                >
                  {SIZE_LABELS[size]}
                  {size === own && (
                    <span className="ml-auto pl-3 text-xs text-muted-foreground">Creature's</span>
                  )}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      );
    },
  },
  {
    id: "map.owner",
    order: 30,
    Item: function OwnerItem({ token }: TokenMenuItemProps) {
      const players = useRecords<PlayerRecord>("player");
      const acted = useActed(token);
      const sendAll = useSendAll();
      return (
        <DropdownMenuSub>
          <DropdownMenuSubTrigger data-testid="map-token-menu-owner" data-count={acted.length}>
            <UserIcon /> Owner{many(acted.length)}
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup
              value={token.ownerPlayerId ?? NONE}
              onValueChange={(v) => sendAll(acted, "ownerPlayerId", v === NONE ? null : v)}
            >
              <DropdownMenuRadioItem
                value={NONE}
                data-testid="map-token-owner-option"
                data-record-id=""
              >
                None
              </DropdownMenuRadioItem>
              {players.map((p) => (
                <DropdownMenuRadioItem
                  key={p.id}
                  value={p.id}
                  data-testid="map-token-owner-option"
                  data-record-id={p.id}
                >
                  {p.name}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      );
    },
  },
  {
    id: "map.hide",
    order: 40,
    Item: function HideItem({ token }: TokenMenuItemProps) {
      const send = useMapIntent();
      const acted = useActed(token);
      // Mixed selection: the right-clicked token's state decides (Hide all / Reveal all).
      const hidden = !token.hidden;
      return (
        <DropdownMenuItem
          data-testid="map-token-menu-hide"
          data-hidden={token.hidden}
          data-count={acted.length}
          onSelect={() =>
            void sendEach(
              send,
              MAP_INTENTS.setTokenHidden,
              acted.filter((t) => t.hidden !== hidden).map((t) => ({ tokenId: t.id, hidden })),
            )
          }
        >
          {token.hidden ? <EyeIcon /> : <EyeOffIcon />} {token.hidden ? "Reveal" : "Hide"}
          {tokensSuffix(acted.length)}
        </DropdownMenuItem>
      );
    },
  },
  {
    id: "map.dead",
    order: 46,
    Item: function DeadItem({ token }: TokenMenuItemProps) {
      const send = useMapIntent();
      const acted = useActed(token);
      const dead = token.dead === true;
      return (
        <DropdownMenuItem
          data-testid="map-token-menu-dead"
          data-dead={dead}
          data-count={acted.length}
          onSelect={() =>
            void sendEach(
              send,
              MAP_INTENTS.updateToken,
              acted
                .filter((t) => (t.dead === true) === dead)
                .map((t) => ({ tokenId: t.id, dead: !dead })),
            )
          }
        >
          {dead ? <HeartPulseIcon /> : <SkullIcon />} {dead ? "Mark alive" : "Mark dead"}
          {tokensSuffix(acted.length)}
        </DropdownMenuItem>
      );
    },
  },
  {
    id: "walk.start",
    order: 46.5,
    Item: function WalkItem({ token }: TokenMenuItemProps) {
      const acted = useActed(token);
      return (
        <DropdownMenuItem
          data-testid="map-token-menu-walk"
          data-count={acted.length}
          onSelect={() => startMapWalk(token, acted)}
        >
          <FootprintsIcon /> Walk{tokensSuffix(acted.length)} to…
        </DropdownMenuItem>
      );
    },
  },
  {
    id: "map.teleport",
    order: 47,
    Item: ({ token }: TokenMenuItemProps) => (
      <DropdownMenuItem data-testid="map-token-menu-teleport" onSelect={() => startTeleport(token)}>
        <WandSparklesIcon /> Teleport
      </DropdownMenuItem>
    ),
  },
  {
    id: "mir.create",
    order: 48,
    Item: ({ token }: TokenMenuItemProps) => (
      <DropdownMenuItem data-testid="mir-token-menu-create" onSelect={() => startMirrorPick(token)}>
        <FlipHorizontal2Icon /> Mirror
      </DropdownMenuItem>
    ),
  },
  {
    id: "map.duplicate",
    order: 50,
    Item: function DuplicateItem({ token }: TokenMenuItemProps) {
      const send = useMapIntent();
      return (
        <DropdownMenuItem
          data-testid="map-token-menu-duplicate"
          onSelect={() =>
            send(MAP_INTENTS.duplicateToken, { tokenId: token.id }).then(
              (r) => setMapSelection([(r as { tokenId: string }).tokenId]),
              toastReject,
            )
          }
        >
          <CopyIcon /> Duplicate{" "}
          <span className="ml-auto text-xs text-muted-foreground">Ctrl+D</span>
        </DropdownMenuItem>
      );
    },
  },
  {
    id: "map.delete",
    order: 60,
    Item: function DeleteItem({ token, openDialog }: TokenMenuItemProps) {
      const send = useSend();
      const n = useActed(token).length;
      return (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            data-testid="map-token-menu-delete"
            data-count={n}
            onSelect={() =>
              // One token: at once, as before. Several: confirm first (#487).
              n > 1 ? openDialog() : void send(MAP_INTENTS.deleteToken, { tokenId: token.id })
            }
          >
            <Trash2Icon /> Delete{tokensSuffix(n)}
            {n > 1 && "…"}
          </DropdownMenuItem>
        </>
      );
    },
    Dialog: function DeleteTokens({ token, close }: TokenMenuDialogProps) {
      const send = useMapIntent();
      // Taken once: deleting prunes the selection while the dialog closes.
      const [ids] = useState(() => actedOnIds(getMapSelection().tokenIds, token.id));
      const [busy, setBusy] = useState(false);
      const confirm = () => {
        setBusy(true);
        void sendEach(
          send,
          MAP_INTENTS.deleteToken,
          ids.map((tokenId) => ({ tokenId })),
        ).finally(close);
      };
      return (
        <Dialog open onOpenChange={(o) => !o && close()}>
          <DialogContent data-testid="map-token-delete-dialog" className="max-w-md">
            <DialogHeader>
              <DialogTitle>Delete {ids.length} tokens?</DialogTitle>
              <DialogDescription>
                They leave the map. Their creatures stay in the Creatures list.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                type="button"
                variant="ghost"
                data-testid="map-token-delete-cancel"
                onClick={close}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                data-testid="map-token-delete-confirm"
                disabled={busy}
                onClick={confirm}
              >
                Delete {ids.length} tokens
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      );
    },
  },
];
