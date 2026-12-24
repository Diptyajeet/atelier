import * as nodes from "three/tsl";

/**
 * Three's published types cannot follow long chains of shader nodes, so shader
 * code goes through this one loose alias. Only the shader files import it.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type N = any;
export const tsl = nodes as unknown as Record<keyof typeof nodes, N>;
