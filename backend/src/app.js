import path from "node:path";
import { fileURLToPath } from "node:url";

import cors from "cors";
import express from "express";

import { env } from "./config/env.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import healthRoutes from "./routes/health.routes.js";
import liveVoiceRoutes from "./routes/liveVoice.routes.js";
import produceRoutes from "./routes/produce.routes.js";
import routeRoutes from "./routes/route.routes.js";
import authRoutes from "./routes/auth.routes.js";
import businessRoutes from "./routes/business.routes.js";
import imagesRoutes from "./routes/images.routes.js";

const appDirectory = path.dirname(fileURLToPath(import.meta.url));
const frontendDirectory = path.resolve(appDirectory, "../../frontend");

const app = express();

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || env.allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      const error = new Error("Origin is not allowed");
      error.status = 403;
      error.code = "ORIGIN_NOT_ALLOWED";
      callback(error);
    },
    credentials: true,
  }),
);
app.use(express.json({ limit: "1mb" }));

app.use("/api/health", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/business/images", imagesRoutes);
app.use("/api/business", businessRoutes);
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
