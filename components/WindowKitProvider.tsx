import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  HINT_BEHAVIOR_DEFAULTS,
  SNAP_BEHAVIOR_DEFAULTS,
} from '../constants/windows';
import {
  type WindowsMode,
  type WindowKitContextValue,
  type WindowKitProviderProps,
  type WindowData,
  type WindowOverridesFn,
} from '../types/windows';

const WindowKitContext =
  createContext<WindowKitContextValue<WindowData> | null>(null);

const selectNextActiveId = <T extends WindowData>(
  current: string | null,
  windows: T[],
) => {
  if (current === null) {
    return null;
  }

  if (windows.some((win) => win.id === current)) {
    return current;
  }

  return windows[0]?.id ?? null;
};

const applyOverride = <T extends WindowData>(
  win: T,
  overrides: WindowOverridesFn<T> | undefined,
): T => {
  if (!overrides) return win;
  const partial = overrides(win);
  return partial ? { ...win, ...partial } : win;
};

export function WindowKitProvider<T extends WindowData>({
  children,
  windows = [],
  mode = 'locked',
  snapEnabled,
  hintEnabled,
  windowOverrides,
  onWindowsChange,
  onActiveChange,
  onModeChange,
  onSnapChange,
  onHintChange,
}: WindowKitProviderProps<T>) {
  const [state, setState] = useState<WindowKitContextValue<T>['state']>(() => {
    const zCounter = windows.reduce((max, win) => Math.max(max, win.zIndex), 0);

    return {
      windows,
      activeId: null,
      zCounter,
      mode,
      snapEnabled: snapEnabled ?? SNAP_BEHAVIOR_DEFAULTS.enabled,
      hintEnabled: hintEnabled ?? HINT_BEHAVIOR_DEFAULTS.enabled,
    };
  });
  const overridesRef = useRef<WindowOverridesFn<T> | undefined>(
    windowOverrides,
  );
  useEffect(() => {
    overridesRef.current = windowOverrides;
  }, [windowOverrides]);

  const effectiveWindows = useMemo<T[]>(
    () =>
      windowOverrides
        ? state.windows.map((win) => applyOverride(win, windowOverrides))
        : state.windows,
    [state.windows, windowOverrides],
  );

  const previousWindows = useRef<T[]>(effectiveWindows);
  const previousActiveId = useRef<string | null>(state.activeId);
  const previousMode = useRef<WindowsMode>(state.mode);
  const previousSnapEnabled = useRef<boolean>(state.snapEnabled);
  const previousHintEnabled = useRef<boolean>(state.hintEnabled);

  useEffect(() => {
    if (onWindowsChange && previousWindows.current !== effectiveWindows) {
      previousWindows.current = effectiveWindows;
      onWindowsChange(effectiveWindows);
    }
  }, [onWindowsChange, effectiveWindows]);

  useEffect(() => {
    if (onActiveChange && previousActiveId.current !== state.activeId) {
      previousActiveId.current = state.activeId;
      onActiveChange(state.activeId);
    }
  }, [onActiveChange, state.activeId]);

  useEffect(() => {
    if (onModeChange && previousMode.current !== state.mode) {
      previousMode.current = state.mode;
      onModeChange(state.mode);
    }
  }, [onModeChange, state.mode]);

  useEffect(() => {
    if (onSnapChange && previousSnapEnabled.current !== state.snapEnabled) {
      previousSnapEnabled.current = state.snapEnabled;
      onSnapChange(state.snapEnabled);
    }
  }, [onSnapChange, state.snapEnabled]);

  useEffect(() => {
    if (onHintChange && previousHintEnabled.current !== state.hintEnabled) {
      previousHintEnabled.current = state.hintEnabled;
      onHintChange(state.hintEnabled);
    }
  }, [onHintChange, state.hintEnabled]);

  useEffect(() => {
    if (snapEnabled === undefined) return;
    setState((current) => {
      if (current.snapEnabled === snapEnabled) return current;
      return { ...current, snapEnabled };
    });
  }, [snapEnabled]);

  useEffect(() => {
    if (hintEnabled === undefined) return;
    setState((current) => {
      if (current.hintEnabled === hintEnabled) return current;
      return { ...current, hintEnabled };
    });
  }, [hintEnabled]);

  const setWindows = useCallback(
    (nextWindows: T[]) =>
      setState((current) => {
        const nextZCounter = nextWindows.reduce(
          (max, win) => Math.max(max, win.zIndex),
          0,
        );

        if (
          current.windows === nextWindows &&
          current.zCounter === nextZCounter
        ) {
          return current;
        }

        return {
          ...current,
          windows: nextWindows,
          zCounter: nextZCounter,
          activeId: selectNextActiveId(current.activeId, nextWindows),
        };
      }),
    [],
  );

  const raiseWindow = useCallback((id: string, changePin: boolean) => {
    setState((current) => {
      const target = current.windows.find((win) => win.id === id);
      if (!target) return current;
      const effectiveTarget = applyOverride(target, overridesRef.current);
      if (effectiveTarget.alwaysVisible) {
        if (changePin || current.activeId === id) {
          return current;
        }
        return { ...current, activeId: id };
      }

      const nextZ = current.zCounter + 1;
      const nextWindows = current.windows.map((win) => {
        if (win.id === id) {
          return {
            ...win,
            zIndex: nextZ,
            ...(changePin && { alwaysOnTop: !effectiveTarget.alwaysOnTop }),
          };
        }

        return win;
      });

      return {
        ...current,
        activeId: id,
        zCounter: nextZ,
        windows: nextWindows,
      };
    });
  }, []);

  const focusWindow = useCallback(
    (id: string) => raiseWindow(id, false),
    [raiseWindow],
  );
  const togglePin = useCallback(
    (id: string) => raiseWindow(id, true),
    [raiseWindow],
  );

  const moveWindow = useCallback((id: string, x: number, y: number) => {
    setState((current) => {
      let changed = false;
      const nextWindows = current.windows.map((win) => {
        if (win.id === id) {
          if (win.x === x && win.y === y) {
            return win;
          }
          changed = true;
          return { ...win, x, y };
        }

        return win;
      });

      if (!changed) {
        return current;
      }

      return { ...current, windows: nextWindows };
    });
  }, []);

  const resizeWindow = useCallback(
    (
      id: string,
      windowData: Partial<Pick<T, 'x' | 'y' | 'width' | 'height'>>,
    ) => {
      setState((current) => {
        const nextWindows = current.windows.map((win) => {
          if (win.id === id) {
            const nextWindow = { ...win, ...windowData };
            if (
              nextWindow.x === win.x &&
              nextWindow.y === win.y &&
              nextWindow.width === win.width &&
              nextWindow.height === win.height
            ) {
              return win;
            }
            return nextWindow;
          }

          return win;
        });

        if (nextWindows === current.windows) {
          return current;
        }

        return { ...current, windows: nextWindows };
      });
    },
    [],
  );

  const setMode = useCallback((mode: WindowsMode) => {
    setState((current) => {
      if (current.mode === mode) {
        return current;
      }

      return { ...current, mode };
    });
  }, []);

  const toggleMode = useCallback(() => {
    setState((current) => {
      let nextMode: WindowsMode = 'unlocked';
      if (current.mode === 'unlocked') {
        nextMode = 'locked';
      }
      return { ...current, mode: nextMode };
    });
  }, []);

  const setSnapEnabled = useCallback((snapEnabled: boolean) => {
    setState((current) => {
      if (current.snapEnabled === snapEnabled) {
        return current;
      }

      return { ...current, snapEnabled };
    });
  }, []);

  const toggleSnap = useCallback(() => {
    setState((current) => {
      const nextSnapEnabled = !current.snapEnabled;
      return { ...current, snapEnabled: nextSnapEnabled };
    });
  }, []);

  const setHintEnabled = useCallback((hintEnabled: boolean) => {
    setState((current) => {
      if (current.hintEnabled === hintEnabled) {
        return current;
      }
      return { ...current, hintEnabled };
    });
  }, []);

  const toggleHints = useCallback(() => {
    setState((current) => ({ ...current, hintEnabled: !current.hintEnabled }));
  }, []);

  const value: WindowKitContextValue<T> = useMemo(
    () => ({
      state: { ...state, windows: effectiveWindows },
      actions: {
        setWindows,
        focusWindow,
        togglePin,
        moveWindow,
        resizeWindow,
        setMode,
        toggleMode,
        setSnapEnabled,
        toggleSnap,
        setHintEnabled,
        toggleHints,
      },
    }),
    [
      effectiveWindows,
      focusWindow,
      togglePin,
      setHintEnabled,
      moveWindow,
      resizeWindow,
      setMode,
      setSnapEnabled,
      setWindows,
      state,
      toggleMode,
      toggleSnap,
      toggleHints,
    ],
  );

  return (
    <WindowKitContext.Provider
      value={value as unknown as WindowKitContextValue<WindowData>}>
      {children}
    </WindowKitContext.Provider>
  );
}

export const useWindowKit = <T extends WindowData = WindowData>() => {
  const context = useContext(WindowKitContext);

  if (!context) {
    throw new Error('useWindowKit must be used within a WindowKitProvider');
  }

  return context as unknown as WindowKitContextValue<T>;
};
