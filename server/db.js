import { DatabaseSync } from 'node:sqlite';
import { mkdirSync,readFileSync } from 'node:fs';
import { dirname } from 'node:path';
export function openDb(path){
 if(path!==':memory:') mkdirSync(dirname(path),{recursive:true,mode:0o700});
 const db=new DatabaseSync(path); db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
 db.exec(readFileSync(new URL('../database/schema.sql',import.meta.url),'utf8')); return db;
}
