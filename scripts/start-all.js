const net = require("node:net");
const path = require("node:path");
const { spawn } = require("node:child_process");

const projectRoot = path.resolve(__dirname, "..");
const backendDirectory = path.join(projectRoot, "backend");
const browserUrl = "http://localhost:4173";
const port = 4173;

function assertPortAvailable() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();

    probe.once("error", (error) => {
      if (error.code === "EADDRINUSE") {
        reject(
          new Error(
            `Port ${port} is already in use. Stop the existing process and run npm run start:all again.`,
          ),
        );
        return;
      }
      reject(error);
    });

    probe.listen({ port }, () => {
      probe.close(resolve);
    });
  });
}

function waitForFrontend(timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;

  return new Promise((resolve, reject) => {
    const check = async () => {
      if (Date.now() >= deadline) {
        reject(new Error(`Frontend did not become ready at ${browserUrl}`));
        return;
      }

      try {
        const response = await fetch(browserUrl);
        if (response.ok) {
          resolve();
          return;
        }
      } catch {
        // The backend may still be starting.
      }

      setTimeout(check, 250);
    };

    check();
  });
}

function openExternalBrowser() {
  if (process.platform === "win32") {
    const browser = spawn(
      "cmd.exe",
      ["/d", "/s", "/c", "start", "", browserUrl],
      {
        stdio: "ignore",
        windowsHide: true,
      },
    );
    browser.once("error", (error) => {
      console.error(`Could not open the external browser: ${error.message}`);
    });
    return;
  }

  const command = process.platform === "darwin" ? "open" : "xdg-open";
  const browser = spawn(command, [browserUrl], {
    stdio: "ignore",
    detached: true,
  });
  browser.once("error", (error) => {
    console.error(`Could not open the external browser: ${error.message}`);
  });
  browser.unref();
}

async function start() {
  await assertPortAvailable();

  console.log(`Starting KrishiConnect on ${browserUrl}...`);

  const backend = spawn(process.execPath, ["src/server.js"], {
    cwd: backendDirectory,
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: process.env.NODE_ENV ?? "development",
    },
    stdio: "inherit",
  });

  let shuttingDown = false;
  let shutdownTimer;

  const shutdown = () => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    console.log("\nStopping KrishiConnect...");
    backend.kill("SIGTERM");
    shutdownTimer = setTimeout(() => {
      backend.kill("SIGKILL");
      process.exit(0);
    }, 3000);
  };

  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);

  backend.once("error", (error) => {
    console.error(`Could not start the backend: ${error.message}`);
    process.exitCode = 1;
  });

  backend.once("exit", (code, signal) => {
    clearTimeout(shutdownTimer);
    if (!shuttingDown) {
      console.error(
        `KrishiConnect backend stopped unexpectedly (${signal ?? `exit ${code}`}).`,
      );
      process.exitCode = code ?? 1;
    }
  });

  await waitForFrontend();
  console.log(`KrishiConnect is ready at ${browserUrl}`);
  openExternalBrowser();
}

start().catch((error) => {
  console.error(`Startup failed: ${error.message}`);
  process.exitCode = 1;
});
