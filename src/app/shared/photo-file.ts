/** Size of every photo, the one that the API wants */
export const PHOTO = { width: 350, height: 450 };

/** What a person can choose, and a browser can read */
export const PHOTO_KINDS = 'image/jpeg,image/png,image/bmp,image/gif';

const MOST_BYTES = 200 * 1024;
const QUALITIES = [0.9, 0.75, 0.6, 0.4];
const MIDDLE = 128;

export interface Retouch {
  /** Quarters of a turn, clockwise */
  turns: number;

  /** 1 when the image just fills the photo */
  zoom: number;

  /** From -1 to 1: which part of the image is kept */
  across: number;
  down: number;

  /** From -50 to 50 */
  brightness: number;
  contrast: number;
}

export const UNTOUCHED: Retouch = {
  turns: 0,
  zoom: 1,
  across: 0,
  down: 0,
  brightness: 0,
  contrast: 0,
};

interface Size {
  width: number;
  height: number;
}

/**
 * How large the image is drawn, and where its middle is. It always fills the photo: what goes
 * beyond is cut.
 */
export function placeImage(
  image: Size,
  { turns, zoom, across, down }: Retouch,
) {
  const isOnSide = turns % 2 !== 0;
  const [width, height] = isOnSide
    ? [image.height, image.width]
    : [image.width, image.height];
  const scale =
    Math.max(PHOTO.width / width, PHOTO.height / height) * Math.max(1, zoom);
  const spare = {
    width: width * scale - PHOTO.width,
    height: height * scale - PHOTO.height,
  };
  return {
    scale,
    x: PHOTO.width / 2 - (across * spare.width) / 2,
    y: PHOTO.height / 2 - (down * spare.height) / 2,
  };
}

/** The new value of a colour, from 0 to 255 */
export const lighten = (
  value: number,
  { brightness, contrast }: Pick<Retouch, 'brightness' | 'contrast'>,
) =>
  Math.min(
    255,
    Math.max(
      0,
      (value - MIDDLE) * (1 + contrast / 100) +
        MIDDLE +
        (brightness * 255) / 100,
    ),
  );

export function drawPhoto(
  canvas: HTMLCanvasElement,
  image: CanvasImageSource & Size,
  retouch: Retouch,
) {
  canvas.width = PHOTO.width;
  canvas.height = PHOTO.height;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  const { scale, x, y } = placeImage(image, retouch);
  context.fillStyle = 'white';
  context.fillRect(0, 0, PHOTO.width, PHOTO.height);
  context.translate(x, y);
  context.rotate((retouch.turns * Math.PI) / 2);
  context.scale(scale, scale);
  context.drawImage(image, -image.width / 2, -image.height / 2);
  if (!retouch.brightness && !retouch.contrast) return;
  const pixels = context.getImageData(0, 0, PHOTO.width, PHOTO.height);
  for (let at = 0; at < pixels.data.length; at++)
    if (at % 4 !== 3) pixels.data[at] = lighten(pixels.data[at], retouch);
  context.putImageData(pixels, 0, 0);
}

/** Reads a file as the person sees it, whatever the side on which the phone was held */
export const readImage = (file: Blob) =>
  createImageBitmap(file, { imageOrientation: 'from-image' });

const encode = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', quality),
  );

/** Only the image goes to the school: the place and the date of the file stay here */
export async function saveCanvas(canvas: HTMLCanvasElement): Promise<Blob> {
  for (const quality of QUALITIES) {
    const photo = await encode(canvas, quality);
    if (photo && photo.size <= MOST_BYTES) return photo;
  }
  throw new Error('The photo cannot be written');
}

/** Cuts the middle of a file to the size of a photo */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
  const image = await readImage(file);
  try {
    const canvas = document.createElement('canvas');
    drawPhoto(canvas, image, UNTOUCHED);
    return await saveCanvas(canvas);
  } finally {
    image.close();
  }
}

export function photoBody(photo: Blob) {
  const body = new FormData();
  body.append('photo', photo, 'photo.jpg');
  return body;
}
