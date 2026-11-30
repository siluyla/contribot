const { createContext, loadEnvFile } = require("./src/context");
const { createBot } = require("./src/bot");

async function main() {
  loadEnvFile();
  const bot = createBot(createContext());
  await bot.start();
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
