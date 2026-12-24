import { ChevronRight, KeyRound, LoaderCircle } from "lucide-react";
import { useState, type FormEvent } from "react";

import { ApiError } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useChangePassword } from "@/hooks/queries/use-auth";

export function PasswordSettings({ username }: { username: string }) {
  const change = useChangePassword();
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (change.isPending) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const currentPassword = String(fields.get("current_password"));
    const newPassword = String(fields.get("new_password"));
    if (newPassword !== fields.get("confirmation")) {
      setError("The new passwords don’t match.");
      return;
    }
    if (newPassword === currentPassword) {
      setError("Choose a password different from your current one.");
      return;
    }

    setError(null);
    try {
      await change.mutateAsync({
        current_password: currentPassword,
        new_password: newPassword,
      });
      form.reset();
      setSaved(true);
    } catch (reason) {
      setError(
        reason instanceof ApiError && [403, 422].includes(reason.status)
          ? reason.message
          : "Momentum couldn’t change your password. Please try again.",
      );
    } finally {
      // Release the submitted credentials from the mutation cache.
      change.reset();
    }
  }

  return (
    <details className="settings-block group">
      <summary className="flex min-h-9 cursor-pointer list-none items-center gap-2 rounded-md text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--settings-accent) [&::-webkit-details-marker]:hidden">
        <KeyRound
          aria-hidden="true"
          className="size-4 text-(--settings-accent)"
        />
        Change password
        <ChevronRight
          aria-hidden="true"
          className="ml-auto size-4 group-open:rotate-90"
        />
      </summary>
      <form
        method="post"
        onSubmit={submit}
        onChange={() => {
          setError(null);
          setSaved(false);
        }}
        className="mt-2 space-y-3"
      >
        <p className="settings-copy" id="password-help">
          Use 12–128 characters. Changing your password signs you out of other
          sessions.
        </p>
        <input
          type="hidden"
          name="username"
          autoComplete="username"
          value={username}
        />
        <fieldset
          disabled={change.isPending}
          className="grid min-w-0 gap-3 sm:grid-cols-2"
        >
          <div className="min-w-0 sm:col-span-2">
            <Label htmlFor="current-password" className="mb-1.5 block">
              Current password
            </Label>
            <Input
              id="current-password"
              type="password"
              name="current_password"
              required
              maxLength={128}
              autoComplete="current-password"
              className="rounded-[0.55rem] bg-background/60"
            />
          </div>
          <div className="min-w-0">
            <Label htmlFor="new-password" className="mb-1.5 block">
              New password
            </Label>
            <Input
              id="new-password"
              type="password"
              name="new_password"
              required
              minLength={12}
              maxLength={128}
              autoComplete="new-password"
              aria-describedby="password-help"
              className="rounded-[0.55rem] bg-background/60"
            />
          </div>
          <div className="min-w-0">
            <Label htmlFor="confirm-password" className="mb-1.5 block">
              Confirm new password
            </Label>
            <Input
              id="confirm-password"
              type="password"
              name="confirmation"
              required
              minLength={12}
              maxLength={128}
              autoComplete="new-password"
              className="rounded-[0.55rem] bg-background/60"
            />
          </div>
        </fieldset>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="submit"
            disabled={change.isPending}
            className="settings-primary"
          >
            {change.isPending && (
              <LoaderCircle aria-hidden="true" className="animate-spin" />
            )}
            {change.isPending ? "Updating…" : "Update password"}
          </Button>
          {error && (
            <p className="text-xs text-destructive" role="alert">
              {error}
            </p>
          )}
          {saved && (
            <p className="text-xs text-(--settings-accent)" role="status">
              Password changed.
            </p>
          )}
        </div>
      </form>
    </details>
  );
}
