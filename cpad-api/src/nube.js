'use strict';
// HU15 · Preparación de la base en la nube. El esquema y los datos maestros son idempotentes
// (CREATE ... IF NOT EXISTS, ON CONFLICT DO NOTHING), así que se pueden aplicar en cada arranque.
const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');

const DB = path.join(__dirname, '../db');

async function prepararBase(pool) {
  for (const f of ['schema.sql', 'seed.sql']) await pool.query(fs.readFileSync(path.join(DB, f), 'utf8'));
}

/** Pool para un entorno sin servidor: pocas conexiones y SSL salvo que se desactive (pruebas locales). */
function poolNube(env = process.env) {
  if (!env.DATABASE_URL) throw new Error('Falta la variable de entorno DATABASE_URL');
  return new Pool({
    connectionString: env.DATABASE_URL,
    ssl: env.DATABASE_SSL === 'false' ? undefined : { rejectUnauthorized: false },
    max: 3,
    idleTimeoutMillis: 10000,
  });
}

module.exports = { prepararBase, poolNube };
