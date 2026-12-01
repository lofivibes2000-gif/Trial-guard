import type { FastifyInstance } from 'fastify';
import type { AppEnv } from './env.js';
import type { Db } from '@trialguard/db';
import type { InboundEmailAdapter } from './adapters/inbound-email.adapter.js';
import type { MailAdapter } from './adapters/mail.adapter.js';
import type { PushAdapter } from './adapters/push.adapter.js';
import type { IapAdapter } from './adapters/iap.adapter.js';
import { createInboundEmailAdapter } from './adapters/inbound-email.adapter.js';
import { createMailAdapter } from './adapters/mail.adapter.js';
import { createPushAdapter } from './adapters/push.adapter.js';
import { createIapAdapter } from './adapters/iap.adapter.js';
import { AccountService } from './services/account.service.js';
import { IngestionService } from './services/ingestion.service.js';
import { InstructionsService } from './services/instructions.service.js';
import { ReminderService } from './services/reminder.service.js';
import { SubscriptionService } from './services/subscription.service.js';
import { TrialService } from './services/trial.service.js';
import { UserService } from './services/user.service.js';

export interface AppContext {
  env: AppEnv;
  db: Db;
  users: UserService;
  trials: TrialService;
  reminders: ReminderService;
  subscriptions: SubscriptionService;
  account: AccountService;
  instructions: InstructionsService;
  ingestion: IngestionService;
  push: PushAdapter;
  mail: MailAdapter;
  iap: IapAdapter;
  inbound: InboundEmailAdapter;
  webAppUrl: string;
}

export function createContext(env: AppEnv, db: Db): AppContext {
  const users = new UserService(db);
  const instructions = new InstructionsService(db);
  const trials = new TrialService(db, instructions, { freeTrialLimit: env.freeTrialLimit });
  const push = createPushAdapter(env, db);
  const mail = createMailAdapter(env, db);
  const iap = createIapAdapter(env, db);
  const inbound = createInboundEmailAdapter(env);
  const webAppUrl = env.webOrigins[0] ?? 'http://localhost:3000';

  return {
    env,
    db,
    users,
    trials,
    instructions,
    push,
    mail,
    iap,
    inbound,
    webAppUrl,
    reminders: new ReminderService(db, push, mail, webAppUrl),
    subscriptions: new SubscriptionService(db, iap, users),
    account: new AccountService(db),
    ingestion: new IngestionService(db, users, trials, push, mail),
  };
}

export async function registerApp(
  app: FastifyInstance,
  ctx: AppContext,
): Promise<void> {
  const { registerAuthRoutes } = await import('./routes/auth.routes.js');
  const { registerTrialRoutes } = await import('./routes/trials.routes.js');
  const { registerServiceRoutes } = await import('./routes/services.routes.js');
  const { registerReminderRoutes } = await import('./routes/reminders.routes.js');
  const { registerWebhookRoutes } = await import('./routes/webhook.routes.js');
  const { registerCronRoutes } = await import('./routes/cron.routes.js');
  const { registerAccountRoutes } = await import('./routes/account.routes.js');
  const { registerSubscriptionRoutes } = await import('./routes/subscriptions.routes.js');
  const { registerPushRoutes } = await import('./routes/push.routes.js');
  const { registerAdRoutes } = await import('./routes/ads.routes.js');

  await registerAuthRoutes(app, ctx);
  await registerTrialRoutes(app, ctx);
  await registerServiceRoutes(app, ctx);
  await registerReminderRoutes(app, ctx);
  await registerWebhookRoutes(app, ctx);
  await registerCronRoutes(app, ctx);
  await registerAccountRoutes(app, ctx);
  await registerSubscriptionRoutes(app, ctx);
  await registerPushRoutes(app, ctx);
  await registerAdRoutes(app, ctx);
}
