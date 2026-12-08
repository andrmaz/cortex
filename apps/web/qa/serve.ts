import { startFixture } from "./fixture.ts";

try {
  const port = Number(process.env.CORTEX_QA_PORT ?? 4400);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("CORTEX_QA_PORT must be an integer from 1 to 65535");
  }
  const fixture = await startFixture({ mode: process.env.NODE_ENV, port });
  console.log(`Offline QA fixture listening at ${fixture.url}`);
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      void fixture.close();
    });
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
