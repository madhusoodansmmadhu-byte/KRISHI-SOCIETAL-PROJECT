import path from "node:path";
import { fileURLToPath } from "node:url";

import cors from "cors";
import express from "express";

import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import healthRoutes from "./routes/health.routes.js";
import liveVoiceRoutes from "./routes/liveVoice.routes.js";
import produceRoutes from "./routes/produce.routes.js";
import routeRoutes from "./routes/route.routes.js";

const appDirectory = path.dirname(fileURLToPath(import.meta.url));
const frontendDirectory = path.resolve(appDirectory, "../../frontend");

const app = express();

app.use(cors());
app.use(express.json({ limit: "1mb" }));

app.use("/api/health", healthRoutes);
app.use("/api/produce", produceRoutes);
app.use("/api/voice", liveVoiceRoutes);
app.use("/api/route", routeRoutes);

// Serve the entire KrishiConnect frontend (Welcome, Onboarding, Small Farmer, Farmer, Buyer)
// from the same unified localhost origin so everything runs on a single URL.
app.use(
  express.static(frontendDirectory, {
    setHeaders: (res, filePath) => {
      if (filePath.endsWith(".mjs") || filePath.endsWith(".js")) {
        res.setHeader("Content-Type", "application/javascript; charset=utf-8");
      } else if (filePath.endsWith(".json")) {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
      }
    },
  }),
);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
