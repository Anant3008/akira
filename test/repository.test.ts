import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { inspectRepository } from '../src/repository.js';

test('repository inventory records Compose dependencies without including configuration secrets or following symlinks', async () => {
  const root = await mkdtemp(join(tmpdir(), 'akira-repository-'));
  try {
    const secret = 'fixture-private-value';
    await writeFile(join(root, '.env'), `TOKEN=${secret}\n`);
    await writeFile(join(root, 'compose.yaml'), [
      'services:', '  api:', '    depends_on:', '      worker:', '        condition: service_started',
      '    environment:', `      TOKEN: ${secret}`, '  worker:', '    image: worker',
    ].join('\n'));
    await symlink(join(root, 'compose.yaml'), join(root, 'docker-compose.yaml'));
    const inventory = inspectRepository(root);
    expect(inventory).toMatchObject({ evidence: 'static_repository_analysis', files: ['compose.yaml'],
      compose: [{ path: 'compose.yaml', services: [{ name: 'api', dependsOn: ['worker'] }, { name: 'worker', dependsOn: [] }] }],
    });
    expect(JSON.stringify(inventory)).not.toContain(secret);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
