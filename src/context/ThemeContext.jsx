import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";

const STORAGE_KEY = "taxpredict_theme";
const THEME_EVENT = "taxpredict-theme-change";

function applyThemeToDOM(nextTheme) {
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-theme", nextTheme);
    document.documentElement.style.colorScheme = nextTheme;
  }
}

function getInitialTheme() {
  if (typeof window === "undefined") return "light";
  const saved = window.localStorage.getItem(STORAGE_KEY);
  const resolved = saved === "dark" || saved === "light" ? saved : "light";
  applyThemeToDOM(resolved);
  return resolved;
}

const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(getInitialTheme);

  useEffect(() => {
    applyThemeToDOM(theme);
  }, [theme]);

  useEffect(() => {
    const handleSync = (event) => {
      if (event?.detail === "dark" || event?.detail === "light") {
        setThemeState(event.detail);
        applyThemeToDOM(event.detail);
      }
    };
    const handleStorage = (event) => {
      if (
        event.key === STORAGE_KEY &&
        (event.newValue === "dark" || event.newValue === "light")
      ) {
        setThemeState(event.newValue);
        applyThemeToDOM(event.newValue);
      }
    };
    window.addEventListener(THEME_EVENT, handleSync);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener(THEME_EVENT, handleSync);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const setTheme = useCallback((nextTheme) => {
    const normalized = nextTheme === "dark" ? "dark" : "light";
    setThemeState(normalized);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, normalized);
      window.dispatchEvent(
        new CustomEvent(THEME_EVENT, { detail: normalized })
      );
    }
    applyThemeToDOM(normalized);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [theme, setTheme]);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        isDark: theme === "dark",
        setTheme,
        toggleTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  const [fallbackTheme, setFallbackTheme] = useState(getInitialTheme);

  useEffect(() => {
    if (ctx) return;
    applyThemeToDOM(fallbackTheme);
    const handleSync = (event) => {
      if (event?.detail === "dark" || event?.detail === "light") {
        setFallbackTheme(event.detail);
        applyThemeToDOM(event.detail);
      }
    };
    window.addEventListener(THEME_EVENT, handleSync);
    return () => window.removeEventListener(THEME_EVENT, handleSync);
  }, [ctx, fallbackTheme]);

  if (ctx) return ctx;

  const toggleFallback = () => {
    const next = fallbackTheme === "dark" ? "light" : "dark";
    setFallbackTheme(next);
    window.localStorage.setItem(STORAGE_KEY, next);
    window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: next }));
    applyThemeToDOM(next);
  };

  return {
    theme: fallbackTheme,
    isDark: fallbackTheme === "dark",
    setTheme: (next) => {
      const normalized = next === "dark" ? "dark" : "light";
      setFallbackTheme(normalized);
      window.localStorage.setItem(STORAGE_KEY, normalized);
      window.dispatchEvent(
        new CustomEvent(THEME_EVENT, { detail: normalized })
      );
      applyThemeToDOM(normalized);
    },
    toggleTheme: toggleFallback,
  };
}

export function ThemeToggleButton({ style = {} }) {
  const { isDark, toggleTheme } = useTheme();

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className="theme-toggle"
      title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
      aria-label={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 7,
        padding: "6px 12px",
        borderRadius: 999,
        border: "1px solid var(--tp-border-strong)",
        background: "var(--tp-control)",
        color: "var(--tp-text)",
        fontSize: 12.5,
        fontWeight: 700,
        cursor: "pointer",
        transition: "all 0.18s ease",
        boxShadow: isDark
          ? "0 2px 6px rgba(0, 0, 0, 0.25)"
          : "0 1px 3px rgba(15, 23, 42, 0.06)",
        ...style,
      }}
    >
      <span style={{ fontSize: 14, lineHeight: 1 }}>
        {isDark ? "☀️" : "🌙"}
      </span>
      <span className="theme-toggle-label">{isDark ? "Light Mode" : "Dark Mode"}</span>
    </button>
  );
}