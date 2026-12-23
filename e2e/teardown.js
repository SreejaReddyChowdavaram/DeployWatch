import mongoose from '../server/node_modules/mongoose/index.js';
import { E2E_DATABASE_URI } from '../playwright.config.js';

export default async function teardown() {
  await mongoose.connect(E2E_DATABASE_URI);
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
}
