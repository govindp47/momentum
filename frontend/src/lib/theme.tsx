import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

type Theme = "dark" | "light";
export type ThemePreference = Theme | "system";

interface ThemeContextValue {
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
}

const STORAGE_KEY = "momentum-theme";
const SYSTEM_THEME_QUERY = "(prefers-color-scheme: dark)";

const ThemeContext = createContext<ThemeContextValue>({
  preference: "dark",
  setPreference: () => {},
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState<ThemePreference | null>(null);

  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(STORAGE_KEY);
    } catch {
      // The current page can still use a theme when storage is unavailable.
    }
    setPreference(stored === "light" || stored === "system" ? stored : "dark");
  }, []);

  useEffect(() => {
    if (!preference) return;
    const system = window.matchMedia(SYSTEM_THEME_QUERY);
    const update = () => {
      const resolved =
        preference === "system"
          ? system.matches
            ? "dark"
            : "light"
          : preference;
      document.documentElement.classList.toggle("dark", resolved === "dark");
      document.documentElement.classList.toggle("light", resolved === "light");
    };
    update();
    if (preference !== "system") return;
    system.addEventListener("change", update);
    return () => system.removeEventListener("change", update);
  }, [preference]);

  function chooseTheme(next: ThemePreference) {
    setPreference(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Storage may be blocked by the browser.
    }
  }

  return (
    <ThemeContext.Provider
      value={{
        preference: preference ?? "dark",
        setPreference: chooseTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
