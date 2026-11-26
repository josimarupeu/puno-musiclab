// Puno MusicLab · Autor: JYHH · 2026
// Fase 1.0 — Prueba de compatibilidad de better-sqlite3 (no forma parte de la aplicación).
// Usa una base TEMPORAL en el directorio temporal del sistema; nunca userData.
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

/**
 * @param {Function} Database constructor de better-sqlite3 resuelto desde el entorno probado
 * @param {string} bindingFile ruta del .node que se espera cargar (informativa)
 */
async function runProbe(Database, bindingFile) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pml-sqlite-probe-'));
  const dbFile = path.join(dir, 'probe.sqlite');
  const backupFile = path.join(dir, 'probe-backup.sqlite');
  const r = { runtime: {}, checks: {} };
  r.runtime = {
    node: process.versions.node,
    electron: process.versions.electron ?? null,
    modules: process.versions.modules,
    napi: process.versions.napi,
    platform: `${process.platform}-${process.arch}`,
    bindingFile,
    bindingExists: bindingFile ? fs.existsSync(bindingFile) : null,
  };

  let db;
  try {
    db = new Database(dbFile);
    r.checks.sqliteVersion = db.prepare('select sqlite_version() as v').get().v;
    r.checks.journalMode = db.pragma('journal_mode = WAL', { simple: true });
    db.pragma('foreign_keys = ON');
    db.pragma('synchronous = FULL');
    r.checks.foreignKeys = db.pragma('foreign_keys', { simple: true });
    r.checks.synchronous = db.pragma('synchronous', { simple: true });

    db.exec(`
      create table parent (id text primary key, name text not null);
      create table child (id text primary key, parent_id text not null references parent(id), data text check (json_valid(data)));
    `);
    const insParent = db.prepare('insert into parent (id, name) values (?, ?)');
    insParent.run('p1', "valor con 'comillas'; drop table parent;--");
    r.checks.parameterizedRoundTrip = db.prepare('select name from parent where id = ?').get('p1').name;

    // Restricción de clave foránea
    try {
      db.prepare('insert into child (id, parent_id, data) values (?, ?, ?)').run('c1', 'no-existe', '{}');
      r.checks.foreignKeyEnforced = false;
    } catch (e) {
      r.checks.foreignKeyEnforced = e.code === 'SQLITE_CONSTRAINT_FOREIGNKEY';
    }

    // JSON1
    r.checks.json1 = db.prepare("select json_valid('{\"a\":[1,2]}') as ok").get().ok === 1;

    // Transacción: todo o nada
    const tx = db.transaction(() => {
      insParent.run('p2', 'dentro de la transacción');
      insParent.run('p1', 'duplicado provoca error');
    });
    try {
      tx();
    } catch {
      /* esperado */
    }
    r.checks.transactionRolledBack = db.prepare('select count(*) as n from parent where id = ?').get('p2').n === 0;

    // Copia en caliente y verificación de integridad de la copia
    await db.backup(backupFile);
    const copy = new Database(backupFile, { readonly: true });
    r.checks.backupIntegrity = copy.pragma('integrity_check', { simple: true });
    r.checks.backupRows = copy.prepare('select count(*) as n from parent').get().n;
    copy.close();

    db.close();
    db = null;

    // Persistencia: reabrir el archivo
    const reopened = new Database(dbFile, { readonly: true });
    r.checks.persistedAfterReopen = reopened.prepare('select count(*) as n from parent').get().n === 1;
    reopened.close();

    r.ok =
      r.checks.journalMode === 'wal' &&
      r.checks.foreignKeys === 1 &&
      r.checks.synchronous === 2 &&
      r.checks.foreignKeyEnforced === true &&
      r.checks.json1 === true &&
      r.checks.parameterizedRoundTrip === "valor con 'comillas'; drop table parent;--" &&
      r.checks.transactionRolledBack === true &&
      r.checks.backupIntegrity === 'ok' &&
      r.checks.backupRows === 1 &&
      r.checks.persistedAfterReopen === true;
  } catch (e) {
    r.ok = false;
    r.error = `${e && e.code ? e.code + ': ' : ''}${e && e.message ? e.message : String(e)}`;
  } finally {
    try {
      if (db) db.close();
    } catch {
      /* ignorar */
    }
    fs.rmSync(dir, { recursive: true, force: true });
    r.tempCleaned = !fs.existsSync(dir);
  }
  return r;
}

module.exports = { runProbe };
