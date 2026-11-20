import { useSyncExternalStore } from 'react';

type SetState<T> = (
  partial: Partial<T> | ((state: T) => Partial<T> | T)
) => void;
type GetState<T> = () => T;
type Listener = () => void;

export type StateCreator<T> = (set: SetState<T>, get: GetState<T>) => T;

export interface UseBoundStore<T> {
  (): T;
  <U>(selector: (state: T) => U): U;
  getState: GetState<T>;
  setState: SetState<T>;
  subscribe: (listener: Listener) => () => void;
}

export function create<T extends object>(
  createState: StateCreator<T>
): UseBoundStore<T> {
  let state: T;
  const listeners = new Set<Listener>();

  const setState: SetState<T> = (partial) => {
    const nextState =
      typeof partial === 'function'
        ? (partial as (s: T) => Partial<T> | T)(state)
        : partial;
    if (!Object.is(nextState, state)) {
      state = Object.assign({}, state, nextState);
      listeners.forEach((listener) => listener());
    }
  };

  const getState: GetState<T> = () => state;

  const subscribe = (listener: Listener): (() => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };

  state = createState(setState, getState);

  function useStore(): T;
  function useStore<U>(selector: (s: T) => U): U;
  function useStore<U>(selector?: (s: T) => U): T | U {
    const getSnapshot = () => (selector ? selector(state) : state);
    return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  }

  useStore.getState = getState;
  useStore.setState = setState;
  useStore.subscribe = subscribe;

  return useStore as UseBoundStore<T>;
}
