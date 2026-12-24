import { closeSync, fstatSync, openSync, opendirSync, readSync, realpathSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';
import { parse } from 'yaml';
import { z } from 'zod';

const maxEntries = 4_000;
const maxDepth = 5;
const maxFiles = 300;
const maxComposeBytes = 64 * 1024;
const excludedDirs = new Set(['node_modules', 'dist', 'build', 'vendor', 'target', 'coverage', '__pycache__']);
const composeName = /^(?:docker-)?compose(?:\.[a-z0-9_-]+)?\.ya?ml$/i;
const manifestName = /^(?:package\.json|pyproject\.toml|requirements\.txt|go\.mod|Cargo\.toml|Dockerfile|Makefile|README(?:\.md)?|pom\.xml)$/i;
const sourceName = /\.(?:tsx?|jsx?|mjs|cjs|html?|css|scss|sass|less|vue|svelte|py|go|rs|java|sh|sql)$/i;
const privateName = /(?:credential|secret|private[-_]?key|^id_rsa|^id_ed25519)/i;

const servicesSchema = z.object({ services: z.record(z.string().max(100), z.object({
  depends_on: z.union([z.array(z.string().max(100)), z.record(z.string().max(100), z.unknown())]).optional(),
})) });

function composeServices(path: string) {
  const descriptor = openSync(path, 'r');
  try {
    const { size } = fstatSync(descriptor);
    if (size > maxComposeBytes) throw new Error('Compose file exceeds the scan limit.');
    const bytes = Buffer.alloc(maxComposeBytes + 1);
    const length = readSync(descriptor, bytes, 0, bytes.length, 0);
    if (length > maxComposeBytes) throw new Error('Compose file exceeds the scan limit.');
    const { services } = servicesSchema.parse(parse(bytes.toString('utf8', 0, length), { maxAliasCount: 25 }));
    return Object.entries(services).slice(0, 24).map(([name, service]) => ({
      name,
      dependsOn: (Array.isArray(service.depends_on) ? service.depends_on : Object.keys(service.depends_on ?? {}))
        .filter((dependency) => Object.hasOwn(services, dependency)).slice(0, 24),
    }));
  } finally {
    closeSync(descriptor);
  }
}

export function inspectRepository(projectRoot: string) {
  const root = realpathSync(projectRoot);
  const files: string[] = [];
  const compose: { path: string; services: ReturnType<typeof composeServices> }[] = [];
  const unreadable: string[] = [];
  let entries = 0;
  let truncated = false;
  const pending = [{ directory: root, depth: 0 }];

  while (pending.length && entries < maxEntries && files.length < maxFiles) {
    const { directory, depth } = pending.shift()!;
    const handle = opendirSync(directory);
    try {
      for (let entry = handle.readSync(); entry; entry = handle.readSync()) {
        entries += 1;
        if (entries > maxEntries || files.length >= maxFiles) { truncated = true; break; }
        if (entry.name.startsWith('.') || privateName.test(entry.name)) continue;
        const absolute = join(directory, entry.name);
        if (entry.isDirectory() && !excludedDirs.has(entry.name)) {
          if (depth < maxDepth) pending.push({ directory: absolute, depth: depth + 1 });
          else truncated = true;
        }
        if (!entry.isFile() || ![composeName, manifestName, sourceName].some((pattern) => pattern.test(entry.name))) continue;
        const path = relative(root, absolute).split(sep).join('/');
        if (path.length > 240) { truncated = true; continue; }
        files.push(path);
        if (!composeName.test(entry.name)) continue;
        if (compose.length + unreadable.length >= 12) { truncated = true; continue; }
        try {
          compose.push({ path, services: composeServices(absolute) });
        } catch {
          unreadable.push(path);
        }
      }
    } finally {
      handle.closeSync();
    }
  }

  return { project: basename(root), evidence: 'static_repository_analysis', files: files.sort(),
    compose, unreadable, truncated: truncated || pending.length > 0 };
}
