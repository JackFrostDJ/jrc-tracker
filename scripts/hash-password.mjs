// Prompts for your owner password and prints the value for OWNER_PASSWORD_HASH_B64.
// The password itself is never stored anywhere.
import bcrypt from 'bcryptjs';
import { createInterface } from 'node:readline';

const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
const ask = (q) =>
  new Promise((resolve) => {
    rl.stdoutMuted = true;
    rl.question(q, (a) => resolve(a));
    rl._writeToOutput = (s) => {
      if (rl.stdoutMuted && !s.startsWith(q)) rl.output.write('*');
      else rl.output.write(s);
    };
  });

const pw = await ask('Owner password: ');
rl.close();
process.stdout.write('\n');
if (!pw || pw.length < 10) {
  console.error('Use at least 10 characters.');
  process.exit(1);
}
const hash = await bcrypt.hash(pw, 12);
console.log('\nOWNER_PASSWORD_HASH_B64=' + Buffer.from(hash).toString('base64'));
