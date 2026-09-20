// @ts-expect-error TS5097: Node's native TypeScript loader resolves .ts specifiers at runtime.
import { formatStartupError, startLocalServer } from "./server.ts";

try {
  const { context } = await startLocalServer();
  console.log(`bragger local listening at ${context.config.publicUrl}`);
  console.log(`database: ${context.config.databasePath}`);
  console.log(`setup: ${context.config.publicUrl}/setup`);
} catch (error) {
  console.error(`Unable to start bragger local: ${formatStartupError(error)}`);
  process.exitCode = 1;
}
