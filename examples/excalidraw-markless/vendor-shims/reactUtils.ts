// Stands in for packages/excalidraw/reactUtils.ts: the same exports without React (no batching to do; throttling as upstream decides it).
import { throttleRAF } from "@excalidraw/common";

export const withBatchedUpdates = <TFunction extends ((event: any) => void) | (() => void)>(func: TFunction) => func;

export const withBatchedUpdatesThrottled = <TFunction extends ((event: any) => void) | (() => void)>(func: TFunction, ownerWindow: Window = window) =>
  throttleRAF<Parameters<TFunction>>(func as (...args: Parameters<TFunction>) => void, ownerWindow);

export const isRenderThrottlingEnabled = () => (window as unknown as { EXCALIDRAW_THROTTLE_RENDER?: boolean }).EXCALIDRAW_THROTTLE_RENDER === true;
