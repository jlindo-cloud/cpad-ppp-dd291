'use strict';
// HU15 · Punto de entrada de la API en Vercel (función sin servidor).
// La interfaz se publica como sitio estático (cpad-web/dist) y las rutas /api/* llegan a esta función.
const { createApp } = require('../cpad-api/src/app');
const { asegurarAdmin } = require('../cpad-api/src/auth');
const { prepararBase, poolNube } = require('../cpad-api/src/nube');

let app = null;
let listo = null;

/** Primer arranque de la instancia: crea o actualiza las tablas y el usuario administrador. */
function arrancar() {
  if (!listo) {
    listo = (async () => {
      const pool = poolNube();
      await prepararBase(pool);
      const generada = await asegurarAdmin(pool, process.env.CPAD_ADMIN_CLAVE);
      if (generada) console.log(`Usuario inicial creado → usuario: admin · clave: ${generada} (cámbiela al ingresar)`);
      app = createApp(pool);
    })().catch((e) => { listo = null; throw e; });
  }
  return listo;
}

module.exports = async function handler(req, res) {
  try {
    await arrancar();
  } catch (e) {
    console.error('No se pudo preparar la base de datos:', e.message);
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ error: 'El servicio no pudo conectarse con la base de datos' }));
  }
  return app(req, res);
};
