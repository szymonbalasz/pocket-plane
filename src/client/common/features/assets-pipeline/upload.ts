// DM upload over REST with progress (FR-ASSET-17, -21). XHR because fetch has no upload progress.
// Moved to `@ui` (FR-ASSET-27): the DM's uploader context calls it with the DM secret.
import {
  type AssetRecord,
  MAX_PIXELS,
  megapixels,
  UploadResponse,
} from "@shared/assets-pipeline/schemas";
import {
  CAMPAIGN_TAGS_MAX,
  type DroppedTag,
  IMAGE_CONTEXT_TAG,
  type ImageContext,
  TAGS_PER_IMAGE_MAX,
} from "@shared/assets-pipeline/tags";
import { RestError } from "@shared/protocol/codes";
import { isVideoFile, VIDEO_ONLY_TOKENS } from "./video-upload";

export type UploadOutcome =
  | {
      kind: "ok";
      outcome: "created" | "existing";
      asset: AssetRecord;
      /** FR-ASSET-41: sent tags the server couldn't add (the upload is kept); absent when none. */
      droppedTags?: DroppedTag[];
    }
  | { kind: "unauthorized" }
  | { kind: "error"; message: string };

/** Inline error text naming the cause (ASSET §7). */
export function uploadErrorMessage(status: number, body: unknown): string {
  const parsed = RestError.safeParse(body);
  // FR-ANIM-02: a video's own limit comes back in the body ("Video over 20 MB").
  if (status === 413) return parsed.success ? parsed.data.message : "File over 100 MB";
  if (status === 415) return "Unsupported file type";
  if (status === 422) {
    return parsed.success ? parsed.data.message : `Image over ${megapixels(MAX_PIXELS)}`;
  }
  return "Upload failed, try again";
}

export function outcomeOf(status: number, body: unknown): UploadOutcome {
  if (status === 401) return { kind: "unauthorized" };
  if (status === 200 || status === 201) {
    const r = UploadResponse.safeParse(body);
    if (r.success) {
      const { asset, droppedTags } = r.data;
      return {
        kind: "ok",
        outcome: status === 201 ? "created" : "existing",
        asset,
        ...(droppedTags?.length ? { droppedTags } : {}),
      };
    }
  }
  return { kind: "error", message: uploadErrorMessage(status, body) };
}

export interface UploadHandlers {
  /** 0–100 while the body is sent. */
  onProgress(pct: number): void;
  /** Body sent; the server is processing. */
  onProcessing(): void;
}

export interface UploadOptions {
  /** FR-ASSET-24: false = attachment (the attach control); the picker's own Upload sends true. */
  listed: boolean;
  /** Display name; absent = from the file name (FR-ASSET-01). */
  name?: string;
  /** FR-ASSET-41: the host's context tag (FR-ASSET-48); absent or empty = no `tags` field. */
  tags?: readonly string[];
  /** FR-ANIM-01, -08: a video's still frame (PNG), grabbed by the picker. */
  poster?: Blob;
}

/** FR-ASSET-48: the tags an upload from `context` carries (none → undefined: no field sent). */
export function contextTags(context: ImageContext | undefined): string[] | undefined {
  const tag = context ? IMAGE_CONTEXT_TAG[context] : null;
  return tag ? [tag] : undefined;
}

/** FR-ASSET-41 Toast for a tag the server dropped. */
export function droppedTagMessage(d: DroppedTag): string {
  const why =
    d.reason === "image-full"
      ? `${TAGS_PER_IMAGE_MAX} tags on this image`
      : `${CAMPAIGN_TAGS_MAX} tags in this campaign`;
  return `Tag ${d.tag} not added: ${why}`;
}

/** The multipart body of `POST /api/assets` (ASSET §9): file, `listed`, `name?`, `tags?`. */
export function uploadBody(file: File, opts: UploadOptions): FormData {
  const body = new FormData();
  body.append("file", file);
  body.append("listed", opts.listed ? "true" : "false");
  if (opts.name !== undefined) body.append("name", opts.name);
  if (opts.tags?.length) body.append("tags", JSON.stringify(opts.tags));
  if (opts.poster) body.append("poster", opts.poster, "poster.png");
  return body;
}

export function uploadAsset(
  file: File,
  secret: string,
  opts: UploadOptions,
  h: UploadHandlers,
): Promise<UploadOutcome> {
  // FR-ANIM-09: only the token and portrait pickers send a video, always with its still frame;
  // a video dropped anywhere else is refused here, before anything is sent.
  if (isVideoFile(file) && !opts.poster) {
    return Promise.resolve({ kind: "error", message: VIDEO_ONLY_TOKENS });
  }
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/assets");
    xhr.setRequestHeader("Authorization", `Bearer ${secret}`);
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) h.onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.upload.onload = () => h.onProcessing();
    xhr.onload = () => resolve(outcomeOf(xhr.status, xhr.response));
    xhr.onerror = () => resolve({ kind: "error", message: "Upload failed, try again" });
    xhr.onabort = xhr.onerror;
    xhr.send(uploadBody(file, opts));
  });
}
