import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type DeviceModeSetting = 'auto' | 'phone' | 'tablet' | 'desktop';
export type EffectiveDeviceMode = 'phone' | 'tablet' | 'desktop';
export type TextScaleSetting = 'standard' | 'large';

const STORAGE_MODE_KEY = 'edu_device_mode_v1';
const STORAGE_TOUCH_KEY = 'edu_touch_friendly_v1';
const STORAGE_TEXT_KEY = 'edu_text_scale_v1';

interface DeviceLayoutContextValue {
  selectedMode: DeviceModeSetting;
  effectiveMode: EffectiveDeviceMode;
  viewportWidth: number;
  isSimulatedFrame: boolean;
  touchFriendly: boolean;
  textScale: TextScaleSetting;
  settingsOpen: boolean;
  setSelectedMode: (mode: DeviceModeSetting) => void;
  setTouchFriendly: (enabled: boolean) => void;
  setTextScale: (scale: TextScaleSetting) => void;
  setSettingsOpen: (open: boolean) => void;
  resetDisplaySettings: () => void;
}

const DeviceLayoutContext = createContext<DeviceLayoutContextValue | null>(null);

function detectModeFromWidth(width: number): EffectiveDeviceMode {
  if (width < 768) return 'phone';
  if (width < 1024) return 'tablet';
  return 'desktop';
}

function readStoredMode(): DeviceModeSetting {
  try {
    const raw = window.localStorage.getItem(STORAGE_MODE_KEY);
    if (raw === 'auto' || raw === 'phone' || raw === 'tablet' || raw === 'desktop') {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return 'auto';
}

function readStoredTouch(): boolean | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_TOUCH_KEY);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch {
    // ignore storage errors
  }
  return null;
}

function readStoredTextScale(): TextScaleSetting {
  try {
    const raw = window.localStorage.getItem(STORAGE_TEXT_KEY);
    if (raw === 'large' || raw === 'standard') return raw;
  } catch {
    // ignore storage errors
  }
  return 'standard';
}

export const DeviceLayoutProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280
  );
  const [selectedMode, setSelectedModeState] = useState<DeviceModeSetting>(() =>
    typeof window !== 'undefined' ? readStoredMode() : 'auto'
  );
  const [touchOverride, setTouchOverride] = useState<boolean | null>(() =>
    typeof window !== 'undefined' ? readStoredTouch() : null
  );
  const [textScale, setTextScaleState] = useState<TextScaleSetting>(() =>
    typeof window !== 'undefined' ? readStoredTextScale() : 'standard'
  );
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    const handleResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const effectiveMode: EffectiveDeviceMode = useMemo(() => {
    if (selectedMode === 'auto') {
      return detectModeFromWidth(viewportWidth);
    }
    return selectedMode;
  }, [selectedMode, viewportWidth]);

  // Automatically enable touch-friendly sizing on phone/tablet unless explicitly overridden
  const touchFriendly = touchOverride !== null ? touchOverride : effectiveMode !== 'desktop';

  // True when user deliberately previews a narrower device mode on a wider screen
  const isSimulatedFrame =
    (selectedMode === 'phone' && viewportWidth >= 500) ||
    (selectedMode === 'tablet' && viewportWidth >= 1040);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.deviceMode = effectiveMode;
    root.dataset.deviceSelection = selectedMode;
    root.dataset.touchFriendly = touchFriendly ? 'true' : 'false';
    root.dataset.textScale = textScale;
  }, [effectiveMode, selectedMode, touchFriendly, textScale]);

  const setSelectedMode = useCallback((mode: DeviceModeSetting) => {
    setSelectedModeState(mode);
    try {
      window.localStorage.setItem(STORAGE_MODE_KEY, mode);
    } catch {
      // ignore
    }
  }, []);

  const setTouchFriendly = useCallback((enabled: boolean) => {
    setTouchOverride(enabled);
    try {
      window.localStorage.setItem(STORAGE_TOUCH_KEY, String(enabled));
    } catch {
      // ignore
    }
  }, []);

  const setTextScale = useCallback((scale: TextScaleSetting) => {
    setTextScaleState(scale);
    try {
      window.localStorage.setItem(STORAGE_TEXT_KEY, scale);
    } catch {
      // ignore
    }
  }, []);

  const resetDisplaySettings = useCallback(() => {
    setSelectedModeState('auto');
    setTouchOverride(null);
    setTextScaleState('standard');
    try {
      window.localStorage.removeItem(STORAGE_MODE_KEY);
      window.localStorage.removeItem(STORAGE_TOUCH_KEY);
      window.localStorage.removeItem(STORAGE_TEXT_KEY);
    } catch {
      // ignore
    }
  }, []);

  const value = useMemo<DeviceLayoutContextValue>(
    () => ({
      selectedMode,
      effectiveMode,
      viewportWidth,
      isSimulatedFrame,
      touchFriendly,
      textScale,
      settingsOpen,
      setSelectedMode,
      setTouchFriendly,
      setTextScale,
      setSettingsOpen,
      resetDisplaySettings,
    }),
    [
      selectedMode,
      effectiveMode,
      viewportWidth,
      isSimulatedFrame,
      touchFriendly,
      textScale,
      settingsOpen,
      setSelectedMode,
      setTouchFriendly,
      setTextScale,
      resetDisplaySettings,
    ]
  );

  return <DeviceLayoutContext.Provider value={value}>{children}</DeviceLayoutContext.Provider>;
};

export function useDeviceLayout(): DeviceLayoutContextValue {
  const ctx = useContext(DeviceLayoutContext);
  if (!ctx) {
    throw new Error('useDeviceLayout must be used inside DeviceLayoutProvider');
  }
  return ctx;
}
