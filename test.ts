const process = Bun.spawn(["bash", "-c", "git log"], {
  async onExit(subprocess, exitCode, signalCode) {
    console.log(await subprocess.stdout.text());
  },
});

const result = await process.exited;
