const apps = ['web', 'api', 'processing-api', 'background', 'media-job', 'media-edge'];
const boundary = (name, path, target) => ({
  name,
  severity: 'error',
  from: { path },
  to: { path: target },
});

module.exports = {
  forbidden: [
    { name: 'no-cycles', severity: 'error', from: {}, to: { circular: true } },
    { name: 'no-unresolved', severity: 'error', from: {}, to: { couldNotResolve: true } },
    ...apps.map((app) =>
      boundary('isolate-' + app, '^apps/' + app + '/', '^apps/(?!' + app + '/)'),
    ),
    boundary('no-app-in-package', '^packages/', '^apps/'),
    boundary('pure-domain', '^packages/domain/', '^(?!packages/domain/)'),
    boundary('no-ui-on-server', '^(apps/(?!web/)|packages/(?!ui/))', '^packages/ui/'),
    boundary('no-domain-in-media', '^apps/media-(job|edge)/', '^packages/domain/'),
    {
      name: 'no-database-outside-backend',
      severity: 'error',
      from: {
        path: '^(apps/(web|media-job|media-edge)/|packages/(contracts|config|observability|ui)/)',
      },
      to: { path: '(^packages/persistence/|(^|/)(pg|kysely|postgres|@elearn/persistence)(/|$))' },
    },
    boundary('no-storage-sdk-in-web', '^apps/web/', '(^|/)@aws-sdk/'),
  ],
  options: {
    doNotFollow: { path: '(^|/)node_modules/' },
    exclude: { path: '(^|/)(dist|build|coverage|[.]turbo)/' },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      conditionNames: ['types', 'import', 'require', 'node', 'default'],
      exportsFields: ['exports'],
    },
  },
};
