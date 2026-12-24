import { Check, Monitor, Moon, Sun } from "lucide-react";

import { useTheme } from "@/lib/theme";

const themes = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
] as const;

export function AppearanceSettings() {
  const { preference, setPreference } = useTheme();

  return (
    <div className="settings-block">
      <div className="mb-3">
        <h3 id="settings-color-theme" className="text-sm font-semibold">
          Color theme
        </h3>
        <p className="settings-copy" id="settings-theme-description">
          System follows your device’s light or dark appearance.
        </p>
      </div>
      <div
        role="radiogroup"
        aria-labelledby="settings-color-theme"
        aria-describedby="settings-theme-description"
        className="grid grid-cols-3 gap-2.5 sm:gap-3"
      >
        {themes.map(({ value, label, icon: Icon }) => (
          <label key={value} className="settings-theme-choice">
            <input
              type="radio"
              name="settings-theme"
              className="sr-only"
              value={value}
              checked={preference === value}
              onChange={() => setPreference(value)}
            />
            <span
              aria-hidden="true"
              className="settings-theme-preview"
              data-theme={value}
            >
              <span className="settings-preview-window">
                <span />
              </span>
            </span>
            <span className="settings-theme-label">
              <Icon aria-hidden="true" className="size-3.5 shrink-0" />
              {label}
            </span>
            {preference === value && (
              <span className="settings-theme-tick">
                <Check aria-hidden="true" className="size-3" />
              </span>
            )}
          </label>
        ))}
      </div>
    </div>
  );
}
