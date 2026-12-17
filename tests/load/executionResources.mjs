import { spawn } from 'node:child_process';
import { stripVTControlCharacters } from 'node:util';

export function memoryMiB(text) {
  const match = /^([\d.]+)([KMGT]?i?B)/.exec(text.trim());
  if (!match) return 0;
  return Number(match[1]) * ({ B: 1 / 1048576, kB: 1 / 1024, KB: 1 / 1024, KiB: 1 / 1024, MB: 1, MiB: 1, GB: 1024, GiB: 1024 }[match[2]] ?? 1);
}

export function resourceStream(redisName) {
  let pending = '';
  const samples = [];
  const child = spawn('docker', ['stats', '--format', '{{json .}}'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  child.stdout.on('data', chunk => {
    pending += chunk.toString();
    const lines = pending.split('\n');
    pending = lines.pop();
    for (let line of lines) {
      line = stripVTControlCharacters(line);
      try {
        const s = JSON.parse(line);
        if (!s.Name.startsWith('arena-sample-') && s.Name !== redisName) continue;
        samples.push({ at: Date.now(), container: s.Name, cpuCorePercent: Number(s.CPUPerc.replace('%', '')),
          memoryMiB: memoryMiB(s.MemUsage.split('/')[0]) });
      } catch { /* A partial terminal refresh can precede a stats row. */ }
    }
  });
  child.on('error', () => {});
  return { samples, stop: () => child.kill() };
}
