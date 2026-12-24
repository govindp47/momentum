import { AppIcon } from "@/components/ui/app-icon";
import { Link, useRouterState } from "@tanstack/react-router";
import { Download, Palette, ShieldCheck, UserRound } from "lucide-react";

import { AppearanceSettings } from "./appearance-settings";
import { DataSettings } from "./data-settings";
import { ProfileSettings } from "./profile-settings";
import { SessionSettings } from "./session-settings";
import "./settings.css";

const sections = [
  {
    id: "appearance",
    label: "Appearance",
    title: "Appearance",
    description: "Choose a color theme for this browser.",
    icon: Palette,
    Component: AppearanceSettings,
  },
  {
    id: "profile",
    label: "Profile",
    title: "Owner profile",
    description: "Manage your display name and password.",
    icon: UserRound,
    Component: ProfileSettings,
  },
  {
    id: "session",
    label: "Session",
    title: "Session",
    description: "Manage access in this browser.",
    icon: ShieldCheck,
    Component: SessionSettings,
  },
  {
    id: "data",
    label: "Data",
    title: "Data exports",
    description: "Download a copy of your Stride data from this workspace.",
    icon: Download,
    Component: DataSettings,
  },
] as const;

export function SettingsPage() {
  const hash = useRouterState({ select: (state) => state.location.hash });
  const {
    id,
    title,
    description,
    icon: SectionIcon,
    Component,
  } = sections.find((section) => section.id === hash) ?? sections[0];

  return (
    <div className="settings-page mx-auto w-full max-w-5xl pb-12">
      <header className="settings-header">
        <span className="settings-header-mark">
          <AppIcon name="settings" className="size-6" />
        </span>
        <h1>Settings</h1>
      </header>
      <div className="settings-layout">
        <nav aria-label="Settings sections" className="settings-nav">
          {sections.map(({ id: sectionId, label, icon: Icon }) => (
            <Link
              key={sectionId}
              to="/settings"
              hash={sectionId}
              hashScrollIntoView={false}
              activeOptions={{ exact: true, includeHash: true }}
              aria-current={sectionId === id ? "page" : undefined}
              className="settings-nav-link"
            >
              <Icon aria-hidden="true" className="size-4 shrink-0" />
              {label}
            </Link>
          ))}
        </nav>
        <section
          id={id}
          aria-labelledby="settings-section-heading"
          className="settings-section"
        >
          <header className="settings-section-header">
            <span className="settings-section-icon">
              <SectionIcon aria-hidden="true" className="size-4" />
            </span>
            <div>
              <h2
                id="settings-section-heading"
                className="font-semibold tracking-tight"
              >
                {title}
              </h2>
              <p className="settings-copy">{description}</p>
            </div>
          </header>
          <Component />
        </section>
      </div>
    </div>
  );
}
