"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { RECIPE_IMAGE_PLACEHOLDER } from "@/lib/recipes/recipe-image-manifest";
import { useCallback, useEffect, useState } from "react";

interface AdminJob {
  id: number;
  recipeId: number;
  recipeName: string;
  status: string;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  model: string | null;
  imageUrl: string | null;
  updatedAt: string;
}

interface AdminStatus {
  ok: boolean;
  providerConfigured: boolean;
  model: string;
  storage: string;
  stats: { total: number; pending: number; processing: number; completed: number; failed: number; retryable: number };
  totals: { recipes: number; withImage: number; remaining: number };
  remaining: Array<{ id: number; name: string }>;
  jobs: AdminJob[];
}

export function RecipeImageAdmin() {
  const [token, setToken] = useState("");
  const [connected, setConnected] = useState(false);
  const [status, setStatus] = useState<AdminStatus | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const TOKEN_KEY = "sk-image-admin-token";

  const call = useCallback(
    async (path: string, init?: RequestInit) => {
      const response = await fetch(path, {
        ...init,
        headers: { "Content-Type": "application/json", "x-image-admin-token": token, ...(init?.headers ?? {}) },
      });
      const data = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string } & Record<string, unknown>;
      if (!response.ok || data.ok === false) {
        throw new Error(typeof data.error === "string" ? data.error : `Request failed (${response.status})`);
      }
      return data;
    },
    [token],
  );

  const refresh = useCallback(async () => {
    setError(null);
    try {
      const data = (await call("/api/admin/recipe-images/status")) as unknown as AdminStatus;
      setStatus(data);
      setConnected(true);
    } catch (e) {
      setConnected(false);
      throw e;
    }
  }, [call]);

  useEffect(() => {
    const saved = sessionStorage.getItem(TOKEN_KEY);
    if (saved) setToken(saved);
  }, []);

  useEffect(() => {
    if (!token) return;
    sessionStorage.setItem(TOKEN_KEY, token);
    void refresh().catch((e: Error) => setError(e.message));
  }, [token, refresh]);

  async function run(label: string, fn: () => Promise<unknown>) {
    setBusy(label);
    setError(null);
    try {
      await fn();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 lg:px-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#F06424]">Admin</p>
        <h1 className="mt-1 text-3xl font-semibold text-[#30231D]">Recipe Image Management</h1>
        <p className="mt-1 text-sm text-[#76675D]">
          Inspect recipe image coverage. Images are sourced from the local
          photo library in public/images/recipes/. No AI generation is used.
        </p>
      </div>

      <Card>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label htmlFor="admin-token" className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-[#76675D]">
              Admin token
            </label>
            <Input
              id="admin-token"
              type="password"
              autoComplete="off"
              placeholder="IMAGE_ADMIN_TOKEN"
              value={token}
              onChange={(e) => setToken(e.target.value)}
            />
          </div>
          <Button onClick={() => void run("connect", refresh)} disabled={busy !== null}>
            {busy === "connect" ? "Connecting…" : "Connect"}
          </Button>
        </CardContent>
      </Card>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {connected && status && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: "Total recipes", value: status.totals.recipes },
              { label: "With image", value: status.totals.withImage },
              { label: "Remaining", value: status.totals.remaining },
              { label: "Failed jobs", value: status.stats.failed },
              { label: "Pending jobs", value: status.stats.pending },
              { label: "Processing", value: status.stats.processing },
              { label: "Completed jobs", value: status.stats.completed },
              { label: "Retryable", value: status.stats.retryable },
            ].map((stat) => (
              <Card key={stat.label}>
                <CardContent className="p-5">
                  <p className="text-2xl font-semibold text-[#30231D]">{stat.value}</p>
                  <p className="text-xs text-[#76675D]">{stat.label}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Jobs ({status.jobs.length})</CardTitle>
            </CardHeader>
            <CardContent>
              {status.jobs.length === 0 ? (
                <p className="text-sm text-[#76675D]">No image jobs. Run the sync endpoint to match all recipes to their local photos.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-left text-sm">
                    <thead>
                      <tr className="text-xs uppercase tracking-wide text-[#76675D]">
                        <th className="px-2 py-2">Recipe</th>
                        <th className="px-2 py-2">Status</th>
                        <th className="px-2 py-2">Attempts</th>
                        <th className="px-2 py-2">Image path</th>
                        <th className="px-2 py-2">Error</th>
                      </tr>
                    </thead>
                    <tbody>
                      {status.jobs.map((job) => (
                        <tr key={job.id} className="border-t border-[#EFE3D5]">
                          <td className="max-w-[220px] truncate px-2 py-2 font-medium text-[#30231D]" title={job.recipeName}>
                            {job.recipeName}
                          </td>
                          <td className="px-2 py-2">
                            <Badge variant={statusVariant(job.status)}>{job.status}</Badge>
                          </td>
                          <td className="px-2 py-2 text-[#76675D]">{job.attempts}/{3}</td>
                          <td className="max-w-[220px] truncate px-2 py-2 text-xs text-[#76675D]" title={job.imageUrl ?? ""}>
                            {job.imageUrl ?? "—"}
                          </td>
                          <td className="max-w-[260px] truncate px-2 py-2 text-xs text-rose-700" title={job.lastError ?? ""}>
                            {job.lastError ?? "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Missing Images</CardTitle>
            </CardHeader>
            <CardContent>
              {status.totals.remaining === 0 ? (
                <p className="text-sm text-[#76675D]">All recipes have a verified image.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-xs uppercase tracking-wide text-[#76675D]">
                        <th className="px-2 py-2">Recipe</th>
                        <th className="px-2 py-2">Expected image</th>
                      </tr>
                    </thead>
                    <tbody>
                      {status.remaining.map((recipe: { id: number; name: string }) => (
                        <tr key={recipe.id} className="border-t border-[#EFE3D5]">
                          <td className="max-w-[220px] truncate px-2 py-2 font-medium text-[#30231D]">{recipe.name}</td>
                          <td className="max-w-[220px] truncate px-2 py-2 text-xs text-rose-700">
                            {RECIPE_IMAGE_PLACEHOLDER}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

function statusVariant(status: string): "success" | "warning" | "danger" | "info" | "default" {
  if (status === "completed") return "success";
  if (status === "failed") return "danger";
  if (status === "processing") return "info";
  return "warning";
}
