
import "dotenv/config";

import cookieParser from "cookie-parser";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import path from "node:path";

import { prisma } from "./config/prisma";
import authRoutes from "./routes/auth.routes";
import adminRoutes from "./routes/admin.routes";
import businessRoutes from "./routes/business.routes";
import { apiLimiter } from "./middleware/rate-limit";

const app = express();
const PORT = Number(process.env.PORT) || 5000;

app.use(helmet());
app.use(cookieParser());

if (process.env.TRUST_PROXY) {
  app.set("trust proxy", Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);
}

app.use(
  cors({
    origin: (process.env.CLIENT_ORIGIN ?? "http://localhost:5173")
      .split(",")
      .map((o) => o.trim()),
    credentials: true,
  })
);

app.use("/api", apiLimiter);
app.use(express.json({ limit: "1mb" }));

// Serve uploaded business logos and other uploaded files.
app.use(
  "/uploads",
  express.static(path.join(process.cwd(), "uploads"))
);

app.use("/api/auth", authRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/business", businessRoutes);

app.get("/", (_req, res) => {
  res.json({
    success: true,
    message: "MARKET OS API is running",
    version: "1.0.0",
  });
});

app.get("/api/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;

    res.json({
      success: true,
      message: "API and database are connected.",
      database: "connected",
    });
  } catch (error) {
    console.error("Database health check failed:", error);

    res.status(503).json({
      success: false,
      message: "Database connection failed.",
      database: "disconnected",
    });
  }
});

app.use((_req, res) => {
  res.status(404).json({ success: false, message: "Not found." });
});

app.use(
  (
    error: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    const status =
      typeof error === "object" &&
      error !== null &&
      "status" in error &&
      error.status === 400
        ? 400
        : 500;

    if (status === 500) console.error("Unhandled error:", error);

    res.status(status).json({
      success: false,
      message: status === 400 ? "Invalid request body." : "Something went wrong.",
    });
  }
);

app.listen(PORT, () => {
  console.log("------------------------------------");
  console.log("       MARKET OS BACKEND");
  console.log("------------------------------------");
  console.log(`API: http://localhost:${PORT}`);
  console.log(`Health: http://localhost:${PORT}/api/health`);
  console.log(`Auth: http://localhost:${PORT}/api/auth`);
  console.log(`Admin: http://localhost:${PORT}/api/admin`);
  console.log(`Business: http://localhost:${PORT}/api/business`);
  console.log("------------------------------------");
});
