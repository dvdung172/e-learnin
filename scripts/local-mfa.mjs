const browser = 'elearn-browser';
const otp = 'elearn-otp';
const base = '/elearn/authentication';

async function configure(admin, path, body, method = 'POST') {
  const result = await admin(base + path, method, body);
  if (!result.ok) throw new Error('Cannot configure local MFA ' + path + ' HTTP ' + result.status);
}

async function requireStep(admin, parent, provider) {
  const path = '/flows/' + parent + '/executions';
  await configure(admin, path + '/execution', { provider });
  const response = await admin(base + path);
  if (!response.ok) throw new Error('Cannot inspect local authentication steps.');
  const step = (await response.json()).find((entry) => entry.providerId === provider);
  if (!step) throw new Error('Missing authentication step ' + provider);
  await configure(admin, path, { ...step, requirement: 'REQUIRED' }, 'PUT');
  return step.id;
}

export async function createBrowserFlow(admin) {
  await configure(admin, '/flows', {
    alias: browser,
    providerId: 'basic-flow',
    topLevel: true,
    builtIn: false,
  });
  await requireStep(admin, browser, 'auth-username-password-form');
  const path = '/flows/' + browser + '/executions';
  await configure(admin, path + '/flow', {
    alias: otp,
    type: 'basic-flow',
    provider: 'registration-page-form',
  });
  const steps = await admin(base + path);
  if (!steps.ok) throw new Error('Cannot read local browser flow.');
  const conditional = (await steps.json()).find((step) => step.displayName === otp);
  if (!conditional) throw new Error('Missing OTP subflow.');
  await configure(admin, path, { ...conditional, requirement: 'CONDITIONAL' }, 'PUT');
  await requireStep(admin, otp, 'conditional-user-configured');
  const level = await requireStep(admin, otp, 'conditional-level-of-authentication');
  await configure(admin, '/executions/' + level + '/config', {
    alias: 'elearn-level-two',
    config: { 'loa-condition-level': '2', 'loa-max-age': '0' },
  });
  await requireStep(admin, otp, 'auth-otp-form');
  const result = await admin('/elearn', 'PUT', { browserFlow: browser });
  if (!result.ok) throw new Error('Cannot activate local browser flow.');
}
