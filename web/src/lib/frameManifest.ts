export interface SequenceManifest {
  totalFrames: number;
  assemblyEndFrame: number;
  spinStartFrame: number;
  width: number;
  height: number;
  getFrameUrl: (index: number) => string;
  fallbackImage: string;
}

export const PUCK_SEQUENCE_MANIFEST: SequenceManifest = {
  totalFrames: 72,
  assemblyEndFrame: 35,
  spinStartFrame: 36,
  width: 800,
  height: 600,
  getFrameUrl: (index: number) => {
    const clamped = Math.max(0, Math.min(71, Math.round(index)));
    const padded = String(clamped + 1).padStart(3, "0");
    return `/frames/sequence/frame-${padded}.webp`;
  },
  fallbackImage: "/plates/puck-object.png",
};
