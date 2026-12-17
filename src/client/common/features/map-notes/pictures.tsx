// Map notes' pictures (FR-MAPN-14, -15): the DM form's slots and `ImageAttach` (≤ 4, uploads tagged
// Handouts, OQ-MAPN-03; the player client has no uploader, so no control), the card's 64 px `thumb`
// tiles (hover 300 ms → the `display` copy beside the card, fitted to 60 vw × 60 vh; click or tap →
// the compendium's lightbox), the peek's first picture large (320 × 320) and the lightbox itself.
// Loading and error states per FR-ASSET-16 (`AssetImg`).
import { IMAGES_MAX } from "@shared/map-notes/schemas";
import { XIcon } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "../../components/ui/overlays";
import { Tip } from "../../components/ui/tip";
import { AssetImg } from "../assets-pipeline/AssetImg";
import { ImageAttach } from "../assets-pipeline/attach/ImageAttach";
import { LightboxView, wrapIndex } from "../compendium/gallery";
import { type PreviewSpot, previewSpot, withImage } from "./logic";
import { closeLightbox, openLightbox, setLightboxIndex, useMapNotesUi } from "./store";

/** FR-MAPN-15: a thumb's hover shows the large preview after this long. */
export const PREVIEW_DELAY_MS = 300;

/** FR-MAPN-14: the DM form's picture slots and attach control. */
export function FormPictures({
  images,
  disabled,
  onChange,
  target,
}: {
  images: readonly string[];
  disabled: boolean;
  onChange(images: string[]): void;
  /** Paste and drop anywhere on the form. */
  target: RefObject<HTMLElement | null>;
}) {
  return (
    <div className="flex flex-col gap-1.5" data-testid="mapn-form-images">
      {images.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {images.map((id, i) => (
            <div key={id} className="relative">
              <AssetImg
                id={id}
                file="thumb"
                alt={`Picture ${i + 1}`}
                className="size-12 rounded border"
              />
              <Tip content={`Remove picture ${i + 1}`}>
                <button
                  type="button"
                  data-testid="mapn-form-image-remove"
                  data-record-id={id}
                  aria-label={`Remove picture ${i + 1}`}
                  disabled={disabled}
                  onClick={() => onChange(images.filter((x) => x !== id))}
                  className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full border bg-background text-muted-foreground hover:text-foreground"
                >
                  <XIcon className="size-3" />
                </button>
              </Tip>
            </div>
          ))}
        </div>
      )}
      <ImageAttach
        max={IMAGES_MAX}
        count={images.length}
        owner="mapn-form"
        context="handout"
        disabled={disabled}
        pasteTarget={target}
        dropTarget={target}
        onAdd={(id) => onChange(withImage(latestImages(images), id))}
      />
    </div>
  );
}

/** `onAdd` runs once per finished upload: read the draft as it is now, not as rendered. */
function latestImages(fallback: readonly string[]): string[] {
  const f = useMapNotesUi.getState().form;
  return f ? f.draft.images : [...fallback];
}

/** FR-MAPN-15: the `display` copy, fitted into `maxW` × `maxH`. */
function Fitted({
  id,
  alt,
  maxW,
  maxH,
  className,
}: {
  id: string;
  alt: string;
  maxW: number;
  maxH: number;
  className?: string;
}) {
  return (
    <div
      className={className}
      style={{ "--mapn-mw": `${maxW}px`, "--mapn-mh": `${maxH}px` } as React.CSSProperties}
    >
      <AssetImg
        id={id}
        file="display"
        alt={alt}
        className="block max-h-(--mapn-mh) min-h-16 max-w-(--mapn-mw) min-w-16 rounded"
      />
    </div>
  );
}

/** FR-MAPN-15: the peek's first picture, large. */
export function PeekPicture({ id, title }: { id: string; title: string }) {
  return (
    <div data-testid="mapn-peek-image" data-record-id={id} className="mt-2 flex justify-center">
      <Fitted id={id} alt={`${title}, picture 1`} maxW={320} maxH={320} />
    </div>
  );
}

/** FR-MAPN-15: the card's tiles; hover → the large preview beside the card; click → lightbox. */
export function CardPictures({ ids, title }: { ids: readonly string[]; title: string }) {
  const [preview, setPreview] = useState<{ id: string; spot: PreviewSpot } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  if (ids.length === 0) return null;
  return (
    <div data-testid="mapn-images" className="flex flex-wrap gap-1.5">
      {ids.map((id, i) => (
        <Tip key={id} content={`${title}: open picture ${i + 1}`}>
          <button
            type="button"
            data-testid="mapn-image"
            data-record-id={id}
            aria-label={`${title}: open picture ${i + 1}`}
            className="cursor-zoom-in rounded"
            onPointerEnter={(e) => {
              if (e.pointerType === "touch") return;
              clear();
              const card = e.currentTarget.closest('[data-testid="mapn-card"]');
              const r = card?.getBoundingClientRect();
              timer.current = setTimeout(() => {
                if (!r) return;
                const rect = { x: r.left, y: r.top, w: r.width, h: r.height };
                setPreview({ id, spot: previewSpot(rect, window.innerWidth, window.innerHeight) });
              }, PREVIEW_DELAY_MS);
            }}
            onPointerLeave={() => {
              clear();
              setPreview(null);
            }}
            onClick={() => {
              clear();
              setPreview(null);
              openLightbox(ids, i, title);
            }}
          >
            <AssetImg
              id={id}
              file="thumb"
              alt={`${title}, picture ${i + 1}`}
              className="size-16 rounded border"
            />
          </button>
        </Tip>
      ))}
      {preview && (
        <div
          data-testid="mapn-image-preview"
          data-record-id={preview.id}
          className="pointer-events-none fixed rounded-md border bg-popover p-1 shadow-lg"
          style={{ left: preview.spot.left, right: preview.spot.right, top: preview.spot.top }}
        >
          <Fitted
            id={preview.id}
            alt={`${title}, picture ${ids.indexOf(preview.id) + 1}`}
            maxW={preview.spot.maxW - 10}
            maxH={preview.spot.maxH - 10}
          />
        </div>
      )}
    </div>
  );
}

/** FR-MAPN-15: the compendium's lightbox (Prev / Next, Esc); the card hides meanwhile. */
export function NoteLightbox() {
  const box = useMapNotesUi((s) => s.lightbox);
  return (
    <Dialog open={box !== null} onOpenChange={(o) => !o && closeLightbox()}>
      <DialogContent
        data-testid="mapn-lightbox"
        aria-describedby={undefined}
        className="w-auto max-w-[90vw]"
        onKeyDown={(e) => {
          if (!box || box.ids.length < 2) return;
          if (e.key === "ArrowLeft") setLightboxIndex(wrapIndex(box.index, -1, box.ids.length));
          if (e.key === "ArrowRight") setLightboxIndex(wrapIndex(box.index, 1, box.ids.length));
        }}
      >
        {/* FR-KIT-71: the kit's title bar, the note's title (and the close gem). */}
        <DialogTitle>{box?.name ?? "Picture"}</DialogTitle>
        {box && (
          <LightboxView
            ids={box.ids}
            index={box.index}
            name={box.name}
            onIndex={setLightboxIndex}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
