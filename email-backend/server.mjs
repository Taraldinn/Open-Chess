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
});

const server = createApp({
  secret: config.secret,
  smtpFrom: config.smtpFrom,
  sendMail: (message) => transporter.sendMail(message),
  rateLimitPerMinute: config.rateLimitPerMinute,
  trustProxy: config.trustProxy,
});

server.listen(config.port, '0.0.0.0', () => {
  console.log(`email-backend listening on :${config.port} (smtp ${config.smtp.host}:${config.smtp.port})`);
});

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
