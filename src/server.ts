import { createApp } from "./app.js";
import { connectDatabase } from "./config/db.js";
import { env } from "./config/env.js";
import { seedInitialDataIfEmpty } from "./services/seed.service.js";

async function bootstrap() {
  await connectDatabase();
  await seedInitialDataIfEmpty();

  const app = createApp();
  app.listen(env.PORT, () => {
    console.log(`[Server] MADIG FOODS API listening on http://localhost:${env.PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error("[Fatal] Failed to start MADIG FOODS backend:", err);
  process.exit(1);
});
