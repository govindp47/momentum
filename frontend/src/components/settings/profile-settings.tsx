import { LoaderCircle } from "lucide-react";
import { useState, type FormEvent } from "react";

import { ApiError } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth, useUpdateProfile } from "@/hooks/queries/use-auth";
import type { AuthenticatedUser } from "@/types/auth";

import { PasswordSettings } from "./password-settings";

export function ProfileSettings() {
  const { currentUser } = useAuth();
  if (!currentUser) return null;

  return (
    <>
      <DisplayNameSettings key={currentUser.id} user={currentUser} />
      <PasswordSettings username={currentUser.username} />
    </>
  );
}

function DisplayNameSettings({ user }: { user: AuthenticatedUser }) {
  const profile = useUpdateProfile();
  const [draft, setDraft] = useState<string | null>(null);
  const name = draft ?? user.name;
  const changed = name.trim() !== user.name;
  const error =
    profile.error instanceof ApiError && profile.error.status === 422
      ? profile.error.message
      : profile.error &&
        "Momentum couldn’t save your display name. Please try again.";

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (profile.isPending || !changed || !name.trim()) return;
    profile.mutate({ name: name.trim() }, { onSuccess: () => setDraft(null) });
  }

  return (
    <div className="settings-block">
      <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-xs text-muted-foreground">Sign-in username</span>
        <code className="font-mono text-sm font-semibold wrap-anywhere">
          @{user.username}
        </code>
      </div>
      <form onSubmit={save}>
        <Label htmlFor="settings-display-name" className="mb-2 block">
          Display name
        </Label>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            id="settings-display-name"
            name="name"
            autoComplete="name"
            maxLength={100}
            required
            value={name}
            disabled={profile.isPending}
            onChange={(event) => {
              setDraft(event.target.value);
              if (profile.isError || profile.isSuccess) profile.reset();
            }}
            className="min-w-0 flex-[1_1_14rem] rounded-[0.55rem] bg-background/60"
          />
          <Button
            type="submit"
            disabled={!name.trim() || !changed || profile.isPending}
            className="settings-primary"
          >
            {profile.isPending && (
              <LoaderCircle aria-hidden="true" className="animate-spin" />
            )}
            {profile.isPending ? "Saving…" : "Save name"}
          </Button>
        </div>
        <p className="settings-copy mt-2">
          Shown in the Momentum sidebar and account menu.
        </p>
        {error && (
          <p className="mt-2 text-xs text-destructive" role="alert">
            {error}
          </p>
        )}
        {profile.isSuccess && (
          <p className="mt-2 text-xs text-(--settings-accent)" role="status">
            Display name saved.
          </p>
        )}
      </form>
    </div>
  );
}
