import { Readable, Writable } from 'node:stream';
import Docker from 'dockerode';
import { z } from 'zod';

const maxDockerBytes = 64 * 1024;
const logsTail = 30;
const eventActions = ['create', 'start', 'stop', 'die', 'restart', 'kill', 'oom', 'pause', 'unpause'] as const;
const lifecycle = z.object({
  Type: z.literal('container'), Action: z.enum(eventActions),
  Actor: z.object({ ID: z.string() }), time: z.number().int(),
});

async function readDockerStream(stream: NodeJS.ReadableStream): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of stream) {
    const bytes = Buffer.from(chunk);
    size += bytes.length;
    if (size > maxDockerBytes) throw new Error('Docker output exceeds the 64 KiB capture limit.');
    chunks.push(bytes);
  }
  return Buffer.concat(chunks);
}

export async function captureDocker(
  name: string, kind: 'docker_inspect' | 'docker_logs' | 'docker_events', lookbackSeconds: number, signal: AbortSignal,
) {
  const socketPath = process.env.AKIRA_DOCKER_SOCKET || '/var/run/docker.sock';
  const docker = new Docker({ socketPath });
  const container = docker.getContainer(name);
  const state = await container.inspect({ abortSignal: signal });
  const containerName = state.Name.replace(/^\//, '');
  if (kind === 'docker_inspect') {
    const fields: Record<string, string | number | boolean | null> = {
      state: state.State.Status, running: state.State.Running, restartCount: state.RestartCount, exitCode: state.State.ExitCode,
    };
    return { container: containerName, fields };
  }

  const now = Math.floor(Date.now() / 1000);
  if (kind === 'docker_events') {
    const options = { since: now - lookbackSeconds, until: now, filters: {
      type: ['container' as const], container: [state.Id], event: [...eventActions],
    }, abortSignal: signal };
    const records = (await readDockerStream(await docker.getEvents(options))).toString('utf8');
    const events = records.split('\n').filter(Boolean).flatMap((line) => {
      const parsed = lifecycle.safeParse(JSON.parse(line));
      return parsed.success && parsed.data.Actor.ID === state.Id
        ? [{ action: parsed.data.Action, timestampSeconds: parsed.data.time }] : [];
    });
    const fields: Record<string, string | number | boolean | null> = {
      eventCount: events.length, lastAction: events.at(-1)?.action ?? null,
    };
    return { container: containerName, fields, events };
  }

  // Stream the finite response so the byte cap applies before Dockerode can buffer it.
  const stream = await new Promise<NodeJS.ReadableStream>((resolveStream, reject) => {
    docker.modem.dial({ path: `/containers/${encodeURIComponent(state.Id)}/logs?`, method: 'GET',
      options: { stdout: true, stderr: true, tail: logsTail, follow: false }, abortSignal: signal, isStream: true,
      statusCodes: { 200: true, 404: 'no such container', 500: 'server error' },
    }, (error, response) => {
      if (error) reject(error);
      else if (response instanceof Readable) resolveStream(response);
      else reject(new Error('Docker did not return a readable log stream.'));
    });
  });
  const data = await readDockerStream(stream);
  const output: { stdout: Buffer[]; stderr: Buffer[] } = { stdout: [], stderr: [] };
  if (state.Config.Tty) output.stdout.push(data);
  else {
    const sink = (target: Buffer[]) => new Writable({ write(chunk: Buffer, _encoding, callback) {
      target.push(chunk);
      callback();
    } });
    const source = Readable.from([data]);
    await new Promise<void>((done, reject) => {
      source.once('end', done).once('error', reject);
      docker.modem.demuxStream(source, sink(output.stdout), sink(output.stderr));
    });
  }
  const logs = Object.entries(output).flatMap(([stream, chunks]) => (
    Buffer.concat(chunks).toString('utf8').split('\n').filter(Boolean).map((text) => ({ stream, text }))
  ));
  return { container: containerName, logs };
}
