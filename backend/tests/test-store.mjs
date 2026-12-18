import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
export class TestStore {
  constructor() {
    this.db=new DatabaseSync(':memory:');
    this.db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
    if(!this.one("SELECT name FROM sqlite_master WHERE name='patients'")) {
      const ddl=readFileSync(new URL('../db/migrations/V2__triage.sql',import.meta.url),'utf8')
        // Demo identities are supplied by the local session, not Module 2 tables.
        .replace(', FOREIGN KEY (zone_id) REFERENCES zones(id), FOREIGN KEY (nurse_id) REFERENCES users(id)', '')
        .replaceAll(' ENGINE=InnoDB','')
        .replaceAll('BIGINT AUTO_INCREMENT PRIMARY KEY','INTEGER PRIMARY KEY')
        .replaceAll("FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Append only'", "BEGIN SELECT RAISE(ABORT,'Append only'); END");
      this.db.exec('BEGIN;'+ddl+'COMMIT;');
    }
  }
  one(sql,...args){return this.db.prepare(sql.replace(/ FOR UPDATE$/,"")).get(...args)}
  all(sql,...args){return this.db.prepare(sql.replace(/ FOR UPDATE$/,"")).all(...args)}
  run(sql,...args){return this.db.prepare(sql.replace(" ON DUPLICATE KEY UPDATE identifier=VALUES(identifier)", " ON CONFLICT(identifier) DO NOTHING")).run(...args)}
  async tx(fn){this.db.exec('BEGIN IMMEDIATE');try{const r=await fn();this.db.exec('COMMIT');return r}catch(e){this.db.exec('ROLLBACK');throw e}}
}
