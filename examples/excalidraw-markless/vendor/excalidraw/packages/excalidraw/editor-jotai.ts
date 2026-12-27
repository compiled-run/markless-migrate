// Stands in for packages/excalidraw/editor-jotai.ts: a plain value store with the atom API the React-free modules call (i18n sets the language code).
export type PrimitiveAtom<T> = { init: T };
export type WritableAtom<T> = PrimitiveAtom<T>;

export const atom = <T>(init: T): PrimitiveAtom<T> => ({ init });

const values = new WeakMap<object, unknown>();
export const editorJotaiStore = {
  get: <T>(a: PrimitiveAtom<T>): T => (values.has(a) ? (values.get(a) as T) : a.init),
  set: <T>(a: PrimitiveAtom<T>, value: T) => void values.set(a, value),
  sub: () => () => {},
};

const hook = () => {
  throw new Error("React hooks are not available in this port");
};
export const useAtom = hook;
export const useSetAtom = hook;
export const useAtomValue = hook;
export const useStore = hook;
export const EditorJotaiProvider = hook;
