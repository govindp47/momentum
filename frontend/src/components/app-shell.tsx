import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  Activity,
  BarChart3,
  CalendarDays,
  CircleDot,
  Database,
  LayoutDashboard,
  ListChecks,
  LoaderCircle,
  LogOut,
  Map,
  Menu,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Route,
  Trophy,
  X,
} from "lucide-react";
import {
  APPLICATION_IDENTITIES,
  ApplicationIcon,
  type ApplicationId,
} from "@/components/application-identity";
import { Button } from "@/components/ui/button";
import userIcon from "@/assets/identities/user.webp";
import { AppIcon } from "@/components/ui/app-icon";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MomentsAmount } from "@/components/ui/moments-amount";
import { Switch } from "@/components/ui/switch";
import {
  useAuth,
  useLogout,
  useSetDeveloperMode,
} from "@/hooks/queries/use-auth";
import { useMomentsBalance } from "@/hooks/queries/use-moments";
import { MOMENTS_THEME } from "@/lib/moments-theme";
import { useSidebarPreference } from "@/lib/sidebar-preference";
import { ThemeProvider } from "@/lib/theme";
import { cn } from "@/lib/utils";

// ─── Types ────────────────────────────────────────────────────────────────────

export type SubApp =
  Exclude<ApplicationId, "momentum"> | "dashboard" | "settings";

type NavItem = {
  label: string;
  to: string;
  icon: ComponentType<{ className?: string; size?: number }>;
};

type ApplicationNavItem = {
  application: Exclude<ApplicationId, "momentum">;
};

// ─── Sidebar application-level navigation (Level 1) ──────────────────────────

const appNavItems: ApplicationNavItem[] = [
  { application: "ledger" },
  { application: "stride" },
  { application: "developer" },
];

// ─── Sub-application navigation (Level 2) ────────────────────────────────────

const ledgerNavItems: NavItem[] = [
  { label: "Today", to: "/ledger/today", icon: CircleDot },
  { label: "Insights", to: "/ledger/insights", icon: BarChart3 },
  { label: "Commitments", to: "/ledger/commitments", icon: ListChecks },
  { label: "History", to: "/ledger/history", icon: CalendarDays },
];

const strideNavItems: NavItem[] = [
  { label: "Today", to: "/stride/today", icon: CircleDot },
  { label: "Journeys", to: "/stride/journeys", icon: Map },
  { label: "Insights", to: "/stride/insights", icon: BarChart3 },
  { label: "Achievements", to: "/stride/achievements", icon: Trophy },
  { label: "Activity", to: "/stride/history", icon: CalendarDays },
];

const developerNavItems: NavItem[] = [
  { label: "Route Atlas", to: "/developer/atlas", icon: Route },
  { label: "Data Vault", to: "/developer/vault", icon: Database },
  { label: "Signal Desk", to: "/developer/events", icon: Activity },
];

const applicationHeaderNavItems: Record<ApplicationId, NavItem[]> = {
  momentum: [],
  ledger: ledgerNavItems,
  stride: strideNavItems,
  developer: developerNavItems,
};

function UserMenu({
  collapsed,
  onNavigate,
}: {
  collapsed: boolean;
  onNavigate: () => void;
}) {
  const auth = useAuth();
  const logout = useLogout();
  const developerMode = useSetDeveloperMode();
  const user = auth.currentUser;

  if (!user) return null;

  const momentumTheme = APPLICATION_IDENTITIES.momentum.theme;
  const error = developerMode.error
    ? "Developer mode couldn't be updated."
    : logout.error
      ? "Momentum couldn't log out. Please try again."
      : null;

  const avatar = (
    <span
      className={cn(
        "relative flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border",
        momentumTheme.surface,
        momentumTheme.border,
        momentumTheme.foreground,
        momentumTheme.glow,
      )}
    >
      <img src={userIcon} alt="" className="size-5" />
      <span
        className={cn(
          "absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border border-sidebar",
          momentumTheme.dot,
        )}
      />
    </span>
  );

  return (
    <DropdownMenu>
      {collapsed ? (
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Open menu for ${user.name}`}
            title={user.name}
            className="size-9 rounded-lg"
          >
            {avatar}
          </Button>
        </DropdownMenuTrigger>
      ) : (
        <div className="relative z-10 flex items-center gap-2.5">
          {avatar}
          <div className="min-w-0 flex-1">
            <p className="truncate text-[11px] font-semibold text-foreground">
              {user.name}
            </p>
            <p className="truncate text-[9px] font-medium text-muted-foreground">
              @{user.username}
            </p>
          </div>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Open menu for ${user.name}`}
              className={cn(
                "h-7 w-7 shrink-0 rounded-2xl text-muted-foreground transition-[color,background-color]",
                momentumTheme.foreground,
                momentumTheme.hover,
              )}
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </Button>
          </DropdownMenuTrigger>
        </div>
      )}

      <DropdownMenuContent
        side="top"
        align="end"
        className="rounded-xl"
        sideOffset={24}
      >
        <DropdownMenuLabel className="-mx-1 -mt-1 rounded-t-lg bg-muted-foreground/10 font-normal shadow-sm">
          <span className="block truncate text-xs font-semibold text-muted-foreground">
            @{user.username}
          </span>
        </DropdownMenuLabel>

        <DropdownMenuItem asChild className="py-2 mt-2 rounded-2xl text-sm font-semibold">
          <Link to="/settings" onClick={onNavigate}>
            <AppIcon name="settings" className="size-5" /> Settings
          </Link>
        </DropdownMenuItem>

        {auth.developerAuthorized && (
          <>
            <div className="flex items-center justify-between gap-3 px-2 py-2">
              <label
                htmlFor="developer-mode-switch"
                className="min-w-0 text-sm font-semibold"
              >
                Developer mode
                <span className="block text-[11px] font-normal text-muted-foreground">
                  Show diagnostics tools
                </span>
              </label>
              {developerMode.isPending ? (
                <LoaderCircle className="h-4 w-4 animate-spin text-muted-foreground" />
              ) : (
                <Switch
                  id="developer-mode-switch"
                  aria-label="Developer mode"
                  checked={auth.developerModeEnabled}
                  disabled={developerMode.isPending}
                  onCheckedChange={(enabled) => {
                    developerMode.reset();
                    developerMode.mutate(enabled);
                  }}
                />
              )}
            </div>
          </>
        )}

        {error && (
          <p className="px-2 py-1 text-xs text-destructive" role="alert">
            {error}
          </p>
        )}

        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={logout.isPending}
          className="text-destructive focus:text-destructive"
          onSelect={() => {
            logout.reset();
            logout.mutate();
          }}
        >
          {logout.isPending ? (
            <LoaderCircle className="animate-spin" />
          ) : (
            <LogOut />
          )}
          {logout.isPending ? "Logging out…" : "Log out"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MomentsBalanceLink({ active }: { active: boolean }) {
  const balance = useMomentsBalance();
  const amount = balance.data?.balance;
  const label =
    amount !== undefined
      ? `Moments balance: ${amount.toLocaleString()}`
      : balance.isPending
        ? "Moments balance loading"
        : "Moments balance unavailable";

  return (
    <Button
      asChild
      variant="ghost"
      className={cn(
        "shrink-0 rounded-full bg-transparent px-4.5 hover:bg-transparent hover:brightness-110",
        MOMENTS_THEME.foreground,
      )}
    >
      <Link
        to="/moments"
        aria-label={label}
        aria-current={active ? "page" : undefined}
      >
        {amount !== undefined ? (
          <MomentsAmount amount={amount} />
        ) : (
          <span className="inline-flex items-center gap-1.5">
            <AppIcon name="moments" />
            <span aria-hidden="true">{balance.isPending ? "…" : "—"}</span>
          </span>
        )}
      </Link>
    </Button>
  );
}

// ─── Shared application header ───────────────────────────────────────────────

function ApplicationHeader({
  application,
  pageActions,
}: {
  application: ApplicationId;
  pageActions?: ReactNode;
}) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navItems = applicationHeaderNavItems[application];
  const identity = APPLICATION_IDENTITIES[application];

  const isActive = (to: string) => {
    if (to === "/stride/journeys") {
      return (
        pathname === "/stride/journeys" ||
        pathname.startsWith("/stride/journeys/")
      );
    }

    return pathname === to;
  };

  return (
    <header
      className={cn(
        "sticky top-0 z-30 mx-3 overflow-hidden rounded-b-4xl border-x border-b bg-card/90 shadow-md backdrop-blur-xl sm:mx-12",
        identity.theme.border,
      )}
    >
      <div
        className={cn(
          "grid min-h-14 grid-cols-[minmax(min(7rem,20%),1fr)_minmax(0,max-content)_minmax(max-content,1fr)] items-center gap-2 px-2 sm:gap-4 sm:px-4",
          application === "developer" &&
            "max-lg:grid-cols-[minmax(0,1fr)_auto] max-lg:gap-y-1 max-lg:py-2",
        )}
      >
        {/* ── Left: Application identity ─────────────────────────────── */}
        <div className="@container/identity flex min-w-0 items-center gap-3">
          {/* Application icon */}
          <ApplicationIcon application={application} size="sm" />

          {/* Application identity */}
          <div className="min-w-0 overflow-hidden">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-base font-bold tracking-tight sm:text-[17px]">
                {identity.label}
              </h1>

              <span
                className={cn(
                  "hidden rounded-full border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em] lg:@min-[9.5rem]/identity:inline-flex",
                  identity.theme.surface,
                  identity.theme.border,
                  identity.theme.foreground,
                )}
              >
                {identity.badge}
              </span>
            </div>

            <p className="truncate text-[11px] font-medium text-muted-foreground sm:text-xs">
              {identity.description}
            </p>
          </div>
        </div>

        {/* ── Center: Application navigation ─────────────────────────── */}
        <nav
          className={cn(
            "momentum-subapp-nav flex min-w-0 items-center gap-1.5 overflow-x-auto [scrollbar-width:none]",
            application === "developer" &&
              "max-lg:col-span-2 max-lg:row-start-2",
          )}
          aria-label={`${identity.label} navigation`}
        >
          {navItems.map(({ label, to, icon: Icon }) => {
            const active = isActive(to);

            return (
              <Link
                key={to}
                to={to as "/"}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "group relative flex h-7 shrink-0 items-center gap-1.5 rounded-2xl border px-2.5 text-xs font-medium transition-all duration-150 sm:px-3 sm:text-sm",
                  application === "developer" &&
                    "max-[360px]:min-w-0 max-[360px]:flex-1 max-[360px]:justify-center max-[360px]:px-1 max-[360px]:text-[11px]",
                  active
                    ? [
                        identity.theme.surface,
                        identity.theme.border,
                        identity.theme.foreground,
                        identity.theme.glow,
                      ]
                    : [
                        "border-transparent text-muted-foreground",
                        identity.theme.hover,
                      ],
                )}
              >
                <Icon
                  size={14}
                  className={cn(
                    "shrink-0 transition-colors",
                    application === "developer" && "max-[360px]:hidden",
                    active
                      ? identity.theme.foreground
                      : "text-muted-foreground group-hover:text-current",
                  )}
                />

                <span>{label}</span>

                {active && (
                  <span
                    className={cn(
                      "absolute inset-x-3 -bottom-0.5 h-0.5 rounded-full",
                      identity.theme.dot,
                    )}
                  />
                )}
              </Link>
            );
          })}
        </nav>

        {/* ── Right: Application actions ─────────────────────────────── */}
        <div className="flex items-center justify-end gap-1.5">
          {pageActions}
          <MomentsBalanceLink active={pathname === "/moments"} />
        </div>
      </div>
    </header>
  );
}

// ─── Main AppShell inner (renders sidebar + content) ─────────────────────────

function AppShellInner({
  children,
  subApp = "dashboard",
  pageActions,
}: {
  children: ReactNode;
  subApp?: SubApp;
  pageActions?: ReactNode;
}) {
  const auth = useAuth();
  const [mobileMenu, setMobileMenu] = useState(false);

  useEffect(() => {
    if (!mobileMenu) return;
    const desktop = window.matchMedia("(min-width: 48rem)");
    const closeMenu = () => setMobileMenu(false);
    desktop.addEventListener("change", closeMenu);
    return () => desktop.removeEventListener("change", closeMenu);
  }, [mobileMenu]);

  const { collapsed: sidebarCollapsed, setCollapsed } = useSidebarPreference();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const headerApplication =
    subApp === "dashboard" || subApp === "settings" ? "momentum" : subApp;
  const compact = sidebarCollapsed && !mobileMenu;
  const canUseDeveloper = auth.developerAuthorized && auth.developerModeEnabled;

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* ── Sidebar ─────────────────────────────────────────────────────── */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex flex-col overflow-hidden rounded-r-4xl border-y border-r border-sidebar-border bg-sidebar shadow-md transition-[width,transform] duration-[250ms] ease-out will-change-[width,transform] md:translate-x-0 ${
          mobileMenu ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        } ${compact ? "w-14" : "w-56"}`}
      >
        {/* Brand + collapse button */}
        <div
          className={`relative flex h-16 shrink-0 items-center border-b border-sidebar-border bg-sidebar shadow-sm transition-[padding] duration-[250ms] ease-out ${
            compact ? "justify-center px-2" : "px-3"
          }`}
        >
          <Button
            variant="ghost"
            size="icon"
            className={`group absolute left-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-3xl p-0 transition-[opacity,transform] duration-200 ease-out ${
              compact
                ? "scale-100 opacity-100"
                : "pointer-events-none scale-90 opacity-0"
            }`}
            inert={!compact}
            aria-label="Expand sidebar"
            onClick={() => setCollapsed(false)}
          >
            <ApplicationIcon
              application="momentum"
              className="transition-all duration-200 group-hover:scale-75 group-hover:opacity-0"
            />

            <PanelLeftOpen
              className={cn(
                "absolute h-[17px] w-[17px] scale-75 opacity-0 transition-all duration-200 group-hover:scale-100 group-hover:opacity-100",
                APPLICATION_IDENTITIES.momentum.theme.foreground,
              )}
            />
          </Button>

          <div
            inert={compact}
            className={`flex min-w-0 flex-1 items-center transition-[opacity,transform] duration-200 ease-out ${
              compact
                ? "pointer-events-none -translate-x-2 opacity-0"
                : "translate-x-0 opacity-100"
            }`}
          >
            <div className="group flex min-w-0 flex-1 items-center gap-2.5">
              <Link
                to="/"
                aria-label="Go to Momentum dashboard"
                className="rounded-2xl transition-transform duration-200 hover:scale-105"
              >
                <ApplicationIcon application="momentum" size="sm" />
              </Link>

              <div className="min-w-0">
                <h1 className="truncate text-[15px] font-bold tracking-tight text-foreground">
                  {APPLICATION_IDENTITIES.momentum.label}
                </h1>

                <p className="truncate text-[9px] font-medium tracking-tight text-muted-foreground">
                  {APPLICATION_IDENTITIES.momentum.description}
                </p>
              </div>
            </div>

            {/* Collapse button */}
            <Button
              variant="ghost"
              size="icon"
              className={cn(
                "ml-2 hidden h-9 w-9 shrink-0 rounded-3xl bg-transparent md:inline-flex transition-[color,background-color] duration-200",
                APPLICATION_IDENTITIES.momentum.theme.foreground,
                APPLICATION_IDENTITIES.momentum.theme.hover,
              )}
              aria-label="Collapse sidebar"
              onClick={() => setCollapsed(true)}
            >
              <PanelLeftClose className="h-[17px] w-[17px]" />
            </Button>
          </div>

          {/* Mobile close */}
          <Button
            variant="ghost"
            size="icon"
            className="ml-auto h-9 w-9 shrink-0 rounded-lg md:hidden"
            aria-label="Close menu"
            onClick={() => setMobileMenu(false)}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <nav
          className="flex flex-1 flex-col overflow-y-auto px-2 py-3"
          aria-label="Primary navigation"
        >
          <div className="mb-2 h-4 px-2">
            <span
              aria-hidden={compact}
              className={`block text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground/60 transition-[opacity,transform] duration-150 ease-out ${
                compact
                  ? "-translate-x-1 opacity-0"
                  : "translate-x-0 opacity-100"
              }`}
            >
              Applications
            </span>
          </div>

          <div className="flex flex-1 flex-col gap-1.5">
            {appNavItems
              .filter(
                ({ application }) =>
                  application !== "developer" || canUseDeveloper,
              )
              .map(({ application }) => {
                const identity = APPLICATION_IDENTITIES[application];
                const { label, route: to } = identity;
                const active = pathname.startsWith(`/${application}/`);

                return (
                  <div
                    key={to}
                    className={
                      application === "developer"
                        ? "mt-auto border-t border-sidebar-border pt-4"
                        : undefined
                    }
                  >
                    {application === "developer" && (
                      <div className="mb-2 h-4 px-2">
                        <span
                          aria-hidden={compact}
                          className={`block text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground/60 transition-[opacity,transform] duration-150 ease-out ${
                            compact
                              ? "-translate-x-1 opacity-0"
                              : "translate-x-0 opacity-100"
                          }`}
                        >
                          Developer
                        </span>
                      </div>
                    )}
                    <Link
                      to={to as "/"}
                      onClick={() => setMobileMenu(false)}
                      title={compact ? label : undefined}
                      aria-label={compact ? label : undefined}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "group relative flex h-10 items-center overflow-hidden rounded-2xl border transition-[gap,padding,background-color,border-color,color,box-shadow,filter] duration-[250ms] ease-out",
                        compact ? "justify-center" : "gap-2.5 px-2.5",
                        active
                          ? [
                              identity.theme.surface,
                              identity.theme.border,
                              identity.theme.foreground,
                              identity.theme.glow,
                            ]
                          : [
                              "border-transparent text-muted-foreground",
                              identity.theme.hover,
                            ],
                      )}
                    >
                      {active && (
                        <>
                          <span
                            className={cn(
                              "absolute inset-y-2 left-0 w-0.5 rounded-full",
                              identity.theme.dot,
                              identity.theme.glow,
                            )}
                          />
                          <span
                            className={cn(
                              "absolute inset-0 bg-gradient-to-r opacity-40",
                              identity.theme.gradient,
                            )}
                          />
                        </>
                      )}

                      <ApplicationIcon
                        application={application}
                        size="xs"
                        className={`relative z-10 transition-all duration-200 group-hover:scale-105 ${
                          active
                            ? "opacity-100"
                            : "opacity-75 group-hover:opacity-100"
                        }`}
                      />

                      <span
                        aria-hidden={compact}
                        className={`relative z-10 flex min-w-0 flex-1 items-center justify-between overflow-hidden whitespace-nowrap transition-[max-width,opacity,transform] duration-200 ease-out ${
                          compact
                            ? "max-w-0 -translate-x-1 opacity-0"
                            : "max-w-40 translate-x-0 opacity-100"
                        }`}
                      >
                        <span
                          className={`truncate text-[13px] ${
                            active ? "font-semibold" : "font-medium"
                          }`}
                        >
                          {label}
                        </span>

                        {active && (
                          <span
                            className={cn(
                              "ml-2 h-1.5 w-1.5 shrink-0 rounded-full",
                              identity.theme.dot,
                              identity.theme.glow,
                            )}
                          />
                        )}
                      </span>
                    </Link>
                  </div>
                );
              })}
          </div>
        </nav>

        <div
          className={cn(
            "group relative overflow-hidden rounded-lg border border-sidebar-border bg-sidebar-accent/30 shadow-lg",
            APPLICATION_IDENTITIES.momentum.theme.hover,
            compact ? "flex h-12 items-center justify-center" : "px-3 py-2",
          )}
        >
          <div
            className={cn(
              "pointer-events-none absolute inset-0 bg-gradient-to-br opacity-0 transition-opacity duration-200 group-hover:opacity-20",
              APPLICATION_IDENTITIES.momentum.theme.gradient,
            )}
          />
          <UserMenu
            collapsed={compact}
            onNavigate={() => setMobileMenu(false)}
          />
        </div>
      </aside>

      {/* ── Mobile overlay ──────────────────────────────────────────────── */}
      {mobileMenu && (
        <div
          className="fixed inset-0 z-30 bg-overlay md:hidden"
          onClick={() => setMobileMenu(false)}
          aria-hidden="true"
        />
      )}

      {/* ── Main content area ───────────────────────────────────────────── */}
      <main
        className={`min-w-0 flex-1 transition-[padding-left] duration-[250ms] ease-out will-change-[padding-left] ${
          sidebarCollapsed ? "md:pl-14" : "md:pl-56"
        }`}
      >
        {/* Mobile menu button */}
        <div className="flex h-16 items-center border-b border-border bg-card px-3 md:hidden">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Open menu"
            onClick={() => setMobileMenu(true)}
            className="h-10 w-10 rounded-xl border border-border/70 bg-background/60 text-muted-foreground shadow-sm hover:bg-secondary-accent/10 hover:text-secondary-accent"
          >
            <Menu className="h-[18px] w-[18px]" />
          </Button>
        </div>

        <ApplicationHeader
          application={headerApplication}
          pageActions={pageActions}
        />

        {/* Page content */}
        <div
          className={cn(
            "min-h-[calc(100vh-4rem)] p-4 md:p-6",
            subApp !== "settings" && "bg-dot-pattern",
          )}
        >
          {children}
        </div>
      </main>
    </div>
  );
}

// ─── Public AppShell export ───────────────────────────────────────────────────

export function AppShell(props: {
  children: ReactNode;
  subApp?: SubApp;
  /** Actions rendered in the right side of the sub-application header. */
  pageActions?: ReactNode;
}) {
  return (
    <ThemeProvider>
      <AppShellInner
        subApp={props.subApp ?? "dashboard"}
        pageActions={props.pageActions}
      >
        {props.children}
      </AppShellInner>
    </ThemeProvider>
  );
}

// ─── PageIntro (unchanged) ────────────────────────────────────────────────────

export function PageIntro({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="animate-fade-up flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && (
          <p className="text-sm font-medium text-secondary-accent">{eyebrow}</p>
        )}
        <h2 className="text-xl font-bold tracking-tight md:text-2xl">
          {title}
        </h2>
        <p className="mt-2 max-w-xl text-sm text-muted-foreground">
          {description}
        </p>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
