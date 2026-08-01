import { useEffect, useState } from "react";
import { listModels } from "../api/client";
import type { SDKModel } from "../types";

export function useModels() {
  const [models, setModels] = useState<SDKModel[]>([]);
  const [defaultModel, setDefaultModel] = useState<string>("composer-2.5");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    listModels()
      .then(({ models, defaultModel }) => {
        if (cancelled) return;
        setModels(models);
        setDefaultModel(defaultModel);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return { models, defaultModel, loading, error };
}
