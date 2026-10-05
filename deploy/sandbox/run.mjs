// Entry point of the sandbox container: reads one job as JSON on stdin ({ code, allowHosts?, timeoutMs?, memoryMb? }), runs it through runSandboxed with no
// tenant api (the host side of a real route binds the api and talks to this process; this entry is for the kernel-level probe and for code that needs none),
// and writes the answer as JSON on stdout. Inside the container the network does not exist (network_mode: none), so fetchText fails whatever allowHosts says.
import { runSandboxed } from './server/sandbox.mjs';
let raw = ''; for await (const c of process.stdin) raw += c;
const job = JSON.parse(raw || '{}');
const r = await runSandboxed({ code: String(job.code || ''), api: {}, allowHosts: Array.isArray(job.allowHosts) ? job.allowHosts : [], timeoutMs: Math.min(+job.timeoutMs || 2000, 10000), memoryMb: Math.min(+job.memoryMb || 64, 256) });
process.stdout.write(JSON.stringify(r));
