import {openDb} from '../server/db.js';
import {mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {backup} from 'node:sqlite';
mkdirSync('backups',{recursive:true,mode:0o700});const db=openDb(process.env.DB_PATH||'./data/criticbill.sqlite');const destination=resolve('backups',`criticbill-${new Date().toISOString().replace(/[:.]/g,'-')}.sqlite`);try{await backup(db,destination);console.log('Local database backup:',destination);}finally{db.close();}
