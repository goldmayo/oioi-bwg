import { execFile } from "node:child_process";

export function runInTerminal(command: string[], input: [string, string][]) {
  const program = `
import json, os, pty, select, signal, time
data=json.load(__import__('sys').stdin)
pid, fd=pty.fork()
if pid == 0: os.execv(data['command'][0], data['command'])
output=b''
reaped=False
finished=False
deadline=time.monotonic()+15
try:
    for prompt, answer in zip(data['prompts'], data['answers']):
        prompt=prompt.encode()
        while prompt not in output:
            if time.monotonic()>deadline: raise TimeoutError('TTY prompt timeout')
            if select.select([fd], [], [], 0.1)[0]: output+=os.read(fd, 65536)
        os.write(fd, answer.encode()+b'\\n')
    while time.monotonic()<deadline:
        if select.select([fd], [], [], 0.1)[0]:
            try: chunk=os.read(fd, 65536)
            except OSError: finished=True; break
            if not chunk: finished=True; break
            output+=chunk
    if not finished: raise TimeoutError('TTY process timeout')
    _, status=os.waitpid(pid, 0)
    reaped=True
    print(json.dumps({'exit': os.waitstatus_to_exitcode(status), 'output': output.decode()}))
finally:
    if not reaped:
        try: os.kill(pid, signal.SIGKILL)
        except ProcessLookupError: pass
        try: os.waitpid(pid, 0)
        except ChildProcessError: pass
    os.close(fd)
`;
  return new Promise<{ exit: number; output: string }>((resolve, reject) => {
    const child = execFile(
      "python3",
      ["-I", "-c", program],
      { timeout: 20_000, env: { PATH: process.env.PATH } },
      (error, stdout) => (error ? reject(error) : resolve(JSON.parse(stdout))),
    );
    child.stdin!.end(
      JSON.stringify({
        command,
        prompts: input.map(([label]) => label),
        answers: input.map(([, value]) => value),
      }),
    );
  });
}
