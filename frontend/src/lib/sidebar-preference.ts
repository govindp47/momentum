import { createContext, useContext, useState } from "react";

const SIDEBAR_STORAGE_KEY = "momentum.sidebar.collapsed";
export const SidebarPreferenceContext = createContext<{
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
}>({
  collapsed: false,
  setCollapsed: () => {},
});

export function useSidebarPreference() {
  return useContext(SidebarPreferenceContext);
}

// The root owns this state so route-level shells mount at the correct width.
export function useSidebarState() {
  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });

  function updateCollapsed(next: boolean) {
    setCollapsed(next);
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
    } catch {
      // The in-memory choice still applies across routes when storage is blocked.
    }
  }

  return { collapsed, setCollapsed: updateCollapsed };
}
