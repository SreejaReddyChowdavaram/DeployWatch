// Import this first in every test that uses the database. It replaces the settings from
// server/.env so tests run against a disposable local database, never the real one.
import { after } from 'node:test';
import mongoose from 'mongoose';

const uri = new URL(process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017');
uri.pathname = `/deploywatch_test_${process.pid}`;

Object.assign(process.env, {
  NODE_ENV: 'test',
  MONGODB_URI: uri.toString(),
  JWT_SECRET: 'test-only-secret-not-used-outside-the-test-suite',
  RUN_EMBEDDED_WORKER: 'false',
  LOG_LEVEL: 'error',
  SMTP_HOST: '',
});

let used = false;
mongoose.connection.on('connected', () => {
  used = true;
});

after(async () => {
  if (!used) return;
  if (mongoose.connection.readyState !== 1) await mongoose.connect(uri.toString());
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
