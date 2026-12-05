import { existsSync, writeFileSync } from 'node:fs';
import { randomBytes, scryptSync } from 'node:crypto';
if (existsSync('.env')) { console.log('.env already exists; not overwritten.'); process.exit(0); }
const password=randomBytes(18).toString('base64url');
const salt=randomBytes(16).toString('hex');
const hash=salt+':'+scryptSync(password,salt,64).toString('hex');
writeFileSync('.env',`HOST=127.0.0.1\nPORT=3000\nPUBLIC_ORIGIN=http://127.0.0.1:3000\nADMIN_USER=admin\nADMIN_PASSWORD_HASH=${hash}\nDB_PATH=./data/criticbill.sqlite\nSECURE_COOKIES=false\n`,{mode:0o600,flag:'wx'});
console.log('Local admin username: admin\nPassword (save securely; shown once): '+password);
