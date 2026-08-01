import { Router } from "express";
import { Cursor, type SDKModel } from "@cursor/sdk";
import { config } from "../config.js";
import { toErrorMessage } from "../utils.js";

export const modelsRouter = Router();

const CACHE_TTL_MS = 5 * 60 * 1000;
let cache: { models: SDKModel[]; fetchedAt: number } | null = null;

modelsRouter.get("/", async (_req, res) => {
  try {
    if (!cache || Date.now() - cache.fetchedAt > CACHE_TTL_MS) {
      const models = await Cursor.models.list({ apiKey: config.apiKey });
      cache = { models, fetchedAt: Date.now() };
    }
    res.json({ models: cache.models, defaultModel: config.defaultModel });
  } catch (err) {
    res.status(502).json({ error: toErrorMessage(err) });
  }
});
