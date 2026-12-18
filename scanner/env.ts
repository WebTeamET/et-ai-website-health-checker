// Loads .env.local and .env for the scanner worker. Next.js does this for the web
// app only; without it the worker would miss the email and Google settings.
// Values already set are never overwritten, so the order is: shell, .env.local, .env.
for (const file of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(file);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err; // a missing file is fine
  }
}
