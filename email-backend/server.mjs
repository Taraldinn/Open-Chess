import nodemailer from 'nodemailer';
import { createApp, loadConfig } from './app.mjs';

const config = loadConfig(process.env);

const transporter = nodemailer.createTransport({
  host: config.smtp.host,
  port: config.smtp.port,
  secure: config.smtp.secure,
  auth: config.smtp.user && config.smtp.pass ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
  pool: true,
  maxConnections: 3,
  connectionTimeout: 8000,
  greetingTimeout: 8000,
  socketTimeout: 10000,
});

const SEND_TIMEOUT_MS = 12000;

function withTimeout(promise) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('SMTP server did not respond in time')), SEND_TIMEOUT_MS);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function sendWithTimeout(message) {
  return withTimeout(transporter.sendMail(message));
}

const server = createApp({
  secret: config.secret,
  smtpFrom: config.smtpFrom,
  sendMail: sendWithTimeout,
  verify: () => withTimeout(transporter.verify()),
  rateLimitPerMinute: config.rateLimitPerMinute,
  trustProxy: config.trustProxy,
});

server.listen(config.port, '0.0.0.0', () => {
  console.log(`email-backend listening on :${config.port} (smtp ${config.smtp.host}:${config.smtp.port})`);
});

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
