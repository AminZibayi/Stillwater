declare module 'alea' {
  export interface AleaPRNG {
    (): number;
    next(): number;
    uint32(): number;
    fract53(): number;
  }

  export default function alea(...seeds: (string | number)[]): AleaPRNG;
}
