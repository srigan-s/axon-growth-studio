/**
 * Pictures drawn into the video. They are on another site, so each is fetched whole first: a canvas that
 * drew one straight from a link could not be saved as a file.
 */
const ready = new Map<string, ImageBitmap>();
const loading = new Map<string, Promise<void>>();

export const pictureOf = (url: string) => ready.get(url);

/** Never fails. Without its picture, a scene gives the words the whole width. */
export function loadPicture(url: string): Promise<void> {
  let load = loading.get(url);
  if (!load) {
    load = read(url).then(
      (picture) => void ready.set(url, picture),
      () => void loading.delete(url),
    );
    loading.set(url, load);
  }
  return load;
}

async function read(url: string) {
  const response = await fetch(url, {
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`No picture: ${response.status}`);
  return createImageBitmap(await response.blob());
}
