declare module "heic-decode" {
  type Decoded = {width: number; height: number; data: Uint8ClampedArray};
  type HeicFrame = {width:number; height:number; decode(): Promise<Decoded>};
  const decode: {
    (options: {buffer: Uint8Array}): Promise<Decoded>;
    all(options: {buffer: Uint8Array}): Promise<HeicFrame[] & {dispose():void}>;
  };
  export default decode;
}
