export interface DemCity {
  name: string;
  lon: number;
  lat: number;
  x: number;
  z: number;
  elevM: number;
}

export interface DemBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface DemMeta {
  version: number;
  generatedAt: string;
  width: number;
  height: number;
  coastWidth: number;
  coastHeight: number;
  maxElevationM: number;
  observedMaxM: number;
  worldWidth: number;
  worldDepth: number;
  worldCellX: number;
  worldCellZ: number;
  ukBounds: DemBounds;
  verticalExaggeration: number;
  earthWidthKm: number;
  files: {
    height: string;
    relief: string;
    coast: string;
  };
  source: string;
  sourceUrl: string;
  licence: string;
  credit: string;
  tilesUsed: number;
  ukLandPixels: number;
  irelandLandPixels: number;
  cities: DemCity[];
}

export interface DecodedDem {
  width: number;
  height: number;
  maxElevationM: number;
  heightsM: Float32Array;
  region: Uint8Array; // 0=sea, 1=UK, 2=Ireland/IoM
  coastDist: Uint8Array; // 0=land/shore, 255=deep sea (coastWidth x coastHeight)
  coastWidth: number;
  coastHeight: number;
  heightImg: HTMLImageElement;
  reliefImg: HTMLImageElement;
  coastImg: HTMLImageElement;
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
    img.src = src;
  });
}

export function decodeDemFromImages(
  meta: DemMeta,
  heightImg: HTMLImageElement,
  reliefImg: HTMLImageElement,
  coastImg: HTMLImageElement
): DecodedDem {
  const { width, height, maxElevationM, coastWidth, coastHeight } = meta;

  const hCanvas = document.createElement('canvas');
  hCanvas.width = width;
  hCanvas.height = height;
  const hCtx = hCanvas.getContext('2d', { willReadFrequently: true });
  if (!hCtx) throw new Error('Could not create 2D canvas context for DEM decode.');
  hCtx.drawImage(heightImg, 0, 0, width, height);
  const hPx = hCtx.getImageData(0, 0, width, height).data;

  const heightsM = new Float32Array(width * height);
  const region = new Uint8Array(width * height);
  const scale = maxElevationM / 65535;
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    const q = (hPx[o] << 8) | hPx[o + 1];
    heightsM[i] = q * scale;
    const rb = hPx[o + 2];
    region[i] = rb >= 200 ? 1 : rb >= 64 ? 2 : 0;
  }

  const cCanvas = document.createElement('canvas');
  cCanvas.width = coastWidth;
  cCanvas.height = coastHeight;
  const cCtx = cCanvas.getContext('2d', { willReadFrequently: true });
  if (!cCtx) throw new Error('Could not create 2D canvas context for coast decode.');
  cCtx.drawImage(coastImg, 0, 0, coastWidth, coastHeight);
  const cPx = cCtx.getImageData(0, 0, coastWidth, coastHeight).data;
  const coastDist = new Uint8Array(coastWidth * coastHeight);
  for (let i = 0; i < coastWidth * coastHeight; i++) {
    coastDist[i] = cPx[i * 4];
  }

  return {
    width,
    height,
    maxElevationM,
    heightsM,
    region,
    coastDist,
    coastWidth,
    coastHeight,
    heightImg,
    reliefImg,
    coastImg,
  };
}
