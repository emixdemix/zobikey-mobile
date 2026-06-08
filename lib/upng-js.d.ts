declare module "upng-js" {
  type UPNGImage = {
    width: number;
    height: number;
    depth: number;
    ctype: number;
    frames: unknown[];
    tabs: Record<string, unknown>;
    data: Uint8Array;
  };

  function decode(buffer: ArrayBuffer | Uint8Array): UPNGImage;
  function toRGBA8(img: UPNGImage): ArrayBuffer[];

  const UPNG: {
    decode: typeof decode;
    toRGBA8: typeof toRGBA8;
  };
  export default UPNG;
}
