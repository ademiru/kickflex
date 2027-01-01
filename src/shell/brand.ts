import wordmark from "../assets/wordmark.svg?raw";

export { wordmark };
/** The logo's green, its light and its shade, in the Pine theme's red. */
export const inRed = (svg: string) => svg.replace(/#53fc18/g, "#e0313c").replace(/#b6f51a/g, "#ff8078").replace(/#249e0a/g, "#8c1320");
