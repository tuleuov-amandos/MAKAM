/**
 * PNG of what the editor shows: the plan (all Konva layer canvases drawn on
 * one white canvas) or the 3D view (WebGL canvas, rendered with
 * preserveDrawingBuffer). Only the visible area is exported, at screen resolution.
 */
export function planPng(root: HTMLElement): string | null {
  const layers = [...root.querySelectorAll<HTMLCanvasElement>(".konvajs-content canvas")];
  const first = layers[0];
  if (!first) return null;
  const out = document.createElement("canvas");
  out.width = first.width;
  out.height = first.height;
  const ctx = out.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, out.width, out.height);
  for (const c of layers) ctx.drawImage(c, 0, 0);
  return out.toDataURL("image/png");
}

export function scenePng(root: HTMLElement): string | null {
  return root.querySelector("canvas")?.toDataURL("image/png") ?? null;
}

export function downloadUrl(url: string, name: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
}
