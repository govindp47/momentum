import { ArrowUpRight, LoaderCircle, LogOut } from "lucide-react";
import { Link } from "@tanstack/react-router";

import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  useAuth,
  useLogout,
  useSetDeveloperMode,
} from "@/hooks/queries/use-auth";

export function SessionSettings() {
  const auth = useAuth();
  const logout = useLogout();
  const developerMode = useSetDeveloperMode();

  return (
    <>
      {auth.developerAuthorized && (
        <div className="settings-block">
          <div className="settings-row">
            <div className="min-w-0">
              <label
                htmlFor="settings-developer-mode"
                className="text-sm font-semibold"
              >
                Developer mode
              </label>
              <p id="settings-developer-description" className="settings-copy">
                Show Route Atlas, Data Vault, and Signal Desk for this session.
              </p>
            </div>
            <Switch
              id="settings-developer-mode"
              aria-describedby="settings-developer-description"
              checked={auth.developerModeEnabled}
              disabled={developerMode.isPending}
              onCheckedChange={(enabled) => developerMode.mutate(enabled)}
              className="settings-switch"
            />
          </div>
          {auth.developerModeEnabled && (
            <Link
              to="/developer/atlas"
              className="settings-text-action mt-2 inline-flex items-center gap-1.5"
            >
              Open Control Room{" "}
              <ArrowUpRight aria-hidden="true" className="size-3.5" />
            </Link>
          )}
          {developerMode.isError && (
            <p role="alert" className="mt-2 text-xs text-destructive">
              Developer mode couldn’t be updated. Please try again.
            </p>
          )}
        </div>
      )}
      <div className="settings-block">
        <div className="settings-row">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold">This browser</h3>
            <p className="settings-copy">End your current Momentum session.</p>
          </div>
          <Button
            type="button"
            variant="outline"
            className="rounded-[0.55rem] text-destructive hover:text-destructive"
            disabled={logout.isPending}
            onClick={() => logout.mutate()}
          >
            {logout.isPending ? (
              <LoaderCircle aria-hidden="true" className="animate-spin" />
            ) : (
              <LogOut aria-hidden="true" />
            )}
            {logout.isPending ? "Logging out…" : "Log out"}
          </Button>
        </div>
        {logout.isError && (
          <p role="alert" className="mt-2 text-xs text-destructive">
            Momentum couldn’t log out. Please try again.
          </p>
        )}
      </div>
    </>
  );
}
