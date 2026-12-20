#!/usr/bin/env node
/* ============================================================================
   Once Catorce Parrillada — servidor único
   - Sirve el sitio  (oncecatorce.com)
   - API de reservas (POST /api/reservas, pública)
   - Panel           (panel.oncecatorce.com  o  /panel en el dominio principal)
       login: credenciales en backend/.env (PANEL_USER / PANEL_PASS)
   Uso:  node server.js          (PORT por env, default 3106)
   ========================================================================== */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { enviarConfirmacion, hayResend, haySmtp } = require('./mailer');
const { estadoVentana, mensajeVentana } = require('./horario');

const ROOT = __dirname;                              // backend/
const FRONTEND = path.join(ROOT, '..', 'frontend');  // sitio + panel (archivos estáticos)
const DATA_DIR = path.join(ROOT, 'data');
const RESERVAS_FILE = path.join(DATA_DIR, 'reservas.json');
const SECRET_FILE = path.join(DATA_DIR, 'session.key');

const PORT = Number(process.env.PORT || process.argv[2] || 3106);
const SESSION_MS = 12 * 60 * 60 * 1000; // 12 horas de sesión
const MAX_BODY = 64 * 1024;
const MAX_DIAS_ADELANTO = 60;

const HORAS_RESERVA = ['19:00', '19:30', '20:00'];
const MAX_PERSONAS = 8;
const ESTADOS = ['pendiente', 'confirmada', 'cancelada'];

/* Mesas por local y por horario (igual en Pocitos y Las Grutas). */
const MESAS = [
  { sillas: 2, total: 10 },
  { sillas: 4, total: 10 },
  { sillas: 6, total: 6 },
  { sillas: 8, total: 4 },
];

/* ------------------------------------------------------------------ datos */
let reservas = [];
let secret = crypto.randomBytes(32).toString('hex');

function ensureData() {
  try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) { /* ya existe */ }
  try {
    reservas = JSON.parse(fs.readFileSync(RESERVAS_FILE, 'utf8'));
    if (!Array.isArray(reservas)) reservas = [];
  } catch (e) { reservas = []; }
  try {
    const guardado = fs.readFileSync(SECRET_FILE, 'utf8').trim();
    if (guardado) secret = guardado;
  } catch (e) { /* primera vez */ }
  try { fs.writeFileSync(SECRET_FILE, secret, { mode: 0o600 }); } catch (e) { /* sin permiso de escritura: igual funciona */ }
}

function saveReservas() {
  try {
    const tmp = RESERVAS_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(reservas, null, 2));
    fs.renameSync(tmp, RESERVAS_FILE);
  } catch (e) { console.error('[reservas] no se pudo guardar:', e.message); }
}

/* ----------------------------------------------------------- configuración */
/* Credenciales del panel y de Supabase: backend/.env (y backend/data/.env).
   Las variables de entorno del sistema tienen prioridad sobre los archivos. */
const SUPA = { url: '', key: '' };

function leerEnv(archivo) {
  try {
    fs.readFileSync(archivo, 'utf8').split(/\r?\n/).forEach(linea => {
      const m = linea.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)$/);
      if (!m) return;
      const clave = m[1].toUpperCase();
      if (process.env[clave] !== undefined) return;
      process.env[clave] = m[2].trim().replace(/^["']|["']$/g, '');
    });
  } catch (e) { /* sin archivo: se usan las variables del entorno */ }
}

function cargarConfig() {
  leerEnv(path.join(DATA_DIR, '.env')); // Supabase (archivo histórico)
  leerEnv(path.join(ROOT, '.env'));     // panel y opciones generales
  SUPA.url = String(process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  SUPA.key = String(process.env.SUPABASE_KEY || '');
  return haySupabase();
}

function credencialesPanel() {
  return {
    usuario: String(process.env.PANEL_USER || ''),
    clave: String(process.env.PANEL_PASS || ''),
  };
}

function haySupabase() { return !!(SUPA.url && SUPA.key); }

async function supabase(ruta, opciones = {}) {
  const opcionesBase = {
    headers: Object.assign({
      apikey: SUPA.key,
      Authorization: 'Bearer ' + SUPA.key,
      'Content-Type': 'application/json',
    }, opciones.headers || {}),
  };
  Object.keys(opciones).forEach(k => { if (k !== 'headers') opcionesBase[k] = opciones[k]; });
  const r = await fetch(SUPA.url + ruta, opcionesBase);
  if (!r.ok) {
    const cuerpo = await r.text().catch(() => '');
    throw new Error(`Supabase ${r.status} ${cuerpo.slice(0, 160)}`);
  }
  return r.status === 204 ? null : r.json();
}

async function dbListar() {
  if (haySupabase()) {
    try {
      const filas = await supabase('/rest/v1/reservas?select=*&order=fecha.asc,hora.asc');
      if (Array.isArray(filas)) { reservas = filas; saveReservas(); }
      return reservas;
    } catch (e) { console.error('[db] no pude leer Supabase, uso el respaldo local:', e.message); }
  }
  return reservas;
}

async function dbInsertar(reserva) {
  if (haySupabase()) {
    let filas;
    try {
      filas = await supabase('/rest/v1/reservas', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(reserva),
      });
    } catch (e) {
      // compatibilidad: si la tabla no tiene la columna telefono, reintentar sin ella
      if (reserva && reserva.telefono && /telefono|column|schema|PGRST/i.test(String(e && e.message))) {
        const copia = { ...reserva };
        delete copia.telefono;
        filas = await supabase('/rest/v1/reservas', {
          method: 'POST',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify(copia),
        });
        const fila = Array.isArray(filas) ? filas[0] : filas;
        const guardada = Object.assign({}, fila || copia, { telefono: reserva.telefono });
        reservas = ordenar([...reservas.filter(r => r.id !== guardada.id), guardada]);
        saveReservas();
        return guardada;
      }
      throw e;
    }
    const fila = Array.isArray(filas) ? filas[0] : filas;
    reservas = ordenar([...reservas.filter(r => r.id !== reserva.id), fila || reserva]);
    saveReservas();
    return fila || reserva;
  }
  reservas.push(reserva);
  saveReservas();
  return reserva;
}

async function dbEstado(id, estado) {
  if (haySupabase()) {
    try {
      const filas = await supabase(`/rest/v1/reservas?id=eq.${encodeURIComponent(id)}&select=*`, {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ estado }),
      });
      const fila = Array.isArray(filas) ? filas[0] : null;
      if (!fila) return { error: 'Reserva inexistente' };
      const i = reservas.findIndex(r => r.id === id);
      if (i >= 0) reservas[i] = fila; else reservas.push(fila);
      reservas = ordenar(reservas);
      saveReservas();
      return { reserva: fila };
    } catch (e) {
      console.error('[db] no pude actualizar en Supabase, uso el respaldo:', e.message);
    }
  }
  const r = reservas.find(x => x.id === id);
  if (!r) return { error: 'Reserva inexistente' };
  r.estado = estado;
  saveReservas();
  return { reserva: r };
}

async function dbBorrar(id) {
  if (haySupabase()) {
    try {
      const filas = await supabase(`/rest/v1/reservas?id=eq.${encodeURIComponent(id)}&select=*`, {
        method: 'DELETE',
        headers: { Prefer: 'return=representation' },
      });
      const fila = Array.isArray(filas) ? filas[0] : null;
      if (!fila) return { error: 'Reserva inexistente' };
      reservas = reservas.filter(r => r.id !== id);
      saveReservas();
      return { reserva: fila };
    } catch (e) {
      console.error('[db] no pude borrar en Supabase, uso el respaldo:', e.message);
    }
  }
  const i = reservas.findIndex(x => x.id === id);
  if (i < 0) return { error: 'Reserva inexistente' };
  const borrada = reservas.splice(i, 1)[0];
  saveReservas();
  return { reserva: borrada };
}

/* --------------------------------------------------------------- sesiones */
function firmar(exp) {
  return crypto.createHmac('sha256', secret).update('oc-panel:' + exp).digest('base64url');
}
function crearSesion() {
  const exp = Date.now() + SESSION_MS;
  return exp + '.' + firmar(exp);
}
function leerCookies(req) {
  const out = {};
  String(req.headers.cookie || '').split(';').forEach(par => {
    const i = par.indexOf('=');
    if (i > 0) out[par.slice(0, i).trim()] = decodeURIComponent(par.slice(i + 1).trim());
  });
  return out;
}
function autenticado(req) {
  const c = leerCookies(req).oc_session;
  if (!c) return false;
  const i = c.indexOf('.');
  if (i < 0) return false;
  const exp = Number(c.slice(0, i));
  const sig = c.slice(i + 1);
  if (!Number.isFinite(exp) || exp < Date.now()) return false;
  const esperado = Buffer.from(firmar(exp));
  const recibido = Buffer.from(sig);
  if (esperado.length !== recibido.length) return false;
  return crypto.timingSafeEqual(esperado, recibido);
}

/* --------------------------------------------- limitador de intentos login */
const intentos = new Map(); // ip -> {fallos, bloqueadoHasta}
function ipDe(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || req.socket.remoteAddress || 'desconocida';
}
function loginBloqueado(ip) {
  const reg = intentos.get(ip);
  return !!(reg && reg.bloqueadoHasta > Date.now());
}
function loginFallido(ip) {
  const reg = intentos.get(ip) || { fallos: 0, bloqueadoHasta: 0 };
  reg.fallos += 1;
  if (reg.fallos >= 8) { reg.bloqueadoHasta = Date.now() + 10 * 60 * 1000; reg.fallos = 0; }
  intentos.set(ip, reg);
}
function loginOk(ip) { intentos.delete(ip); }

/* --------------------------------------------------------------- utilidades */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
};

function responder(res, status, cuerpo, headers = {}) {
  res.writeHead(status, Object.assign({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  }, headers));
  res.end(cuerpo);
}

function json(res, status, obj, headers = {}) {
  responder(res, status, JSON.stringify(obj), Object.assign({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  }, headers));
}

function cuerpoJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const partes = [];
    req.on('data', c => {
      size += c.length;
      if (size > MAX_BODY) { reject(new Error('cuerpo demasiado grande')); req.destroy(); return; }
      partes.push(c);
    });
    req.on('end', () => {
      try {
        const texto = Buffer.concat(partes).toString('utf8');
        resolve(texto ? JSON.parse(texto) : {});
      } catch (e) { reject(new Error('JSON inválido')); }
    });
    req.on('error', reject);
  });
}

function cuerpoForm(req) {
  return cuerpoJson(req).catch(() => ({}));
}

function servirArchivo(res, rutaAbs) {
  fs.stat(rutaAbs, (err, st) => {
    if (err || !st.isFile()) { responder(res, 404, 'No encontrado', { 'Content-Type': 'text/plain; charset=utf-8' }); return; }
    const ext = path.extname(rutaAbs).toLowerCase();
    const tipo = MIME[ext] || 'application/octet-stream';
    const cache = ext === '.html' ? 'no-cache' : 'public, max-age=3600';
    res.writeHead(200, { 'Content-Type': tipo, 'Content-Length': st.size, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' });
    fs.createReadStream(rutaAbs).pipe(res);
  });
}

function statico(res, p) {
  let rel = decodeURIComponent(p);
  if (rel === '/' || rel === '') rel = '/index.html';
  const abs = path.normalize(path.join(FRONTEND, rel));
  if (abs !== FRONTEND && !abs.startsWith(FRONTEND + path.sep)) {
    responder(res, 403, 'Prohibido', { 'Content-Type': 'text/plain; charset=utf-8' });
    return;
  }
  fs.stat(abs, (err, st) => {
    if (!err && st.isDirectory()) { servirArchivo(res, path.join(abs, 'index.html')); return; }
    servirArchivo(res, abs);
  });
}

/* --------------------------------------------------------------- reservas */
function esFechaValida(fecha) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
  const d = new Date(fecha + 'T12:00:00');
  if (Number.isNaN(d.getTime())) return false;
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  if (d < hoy) return false;
  const max = new Date(hoy); max.setDate(max.getDate() + MAX_DIAS_ADELANTO);
  return d <= max;
}

function horasDeFecha(fecha) {
  const dia = new Date(fecha + 'T12:00:00').getDay(); // 0 dom … 6 sáb
  if (dia === 1) return []; // lunes cerrado
  return HORAS_RESERVA;
}

function limpiarTexto(v, max) {
  return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
}

function nuevoCodigo(fecha) {
  const azar = crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 4);
  return `OC-${azar}-${fecha.slice(5).replace('-', '')}`;
}

/* --------------------------------------------------------------- sucursales
   La tabla en Supabase no tiene columna propia para el local, así que la
   sucursal viaja en el código de la reserva: Las Grutas guarda el sufijo
   "-P" y Pocitos queda sin sufijo (como las reservas viejas). */
const SUCURSALES = {
  montevideo: 'Once Catorce Pocitos (Montevideo)',
  punta: 'Once Catorce Las Grutas (Punta Ballena)',
};
const ALIAS_PUNTA = [
  'punta', 'punta del este', 'puntadeleste',
  'las grutas', 'lasgrutas', 'las-grutas', 'punta ballena', 'puntaballena', 'grutas',
];

function normalizarSucursal(v) {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  if (ALIAS_PUNTA.includes(s)) return 'punta';
  return 'montevideo';
}

function sucursalDe(reserva) {
  return /-P$/i.test(String((reserva && reserva.codigo) || '')) ? 'punta' : 'montevideo';
}

function filtrarPorSucursal(lista, sucursal) {
  if (!sucursal) return lista;
  const s = normalizarSucursal(sucursal);
  return lista.filter(r => sucursalDe(r) === s);
}

const DIRECCIONES = {
  montevideo: 'Libertad 2436, 11300 Montevideo, Departamento de Montevideo',
  punta: 'Punta Ballena, Maldonado',
};

function esEmailValido(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || ''));
}

function fechaLarga(fecha) {
  return new Date(fecha + 'T12:00:00')
    .toLocaleDateString('es-UY', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

/* ------------------------------------------------------- disponibilidad
   Cada reserva ocupa una mesa de su categoría (2, 4, 6 u 8 sillas) y la
   disponibilidad se controla por separado para cada local, fecha y hora. */
function gruposDeHora(lista, fecha, hora, sucursal) {
  return lista.filter(r =>
    r.fecha === fecha && r.hora === hora &&
    sucursalDe(r) === sucursal && r.estado !== 'cancelada');
}

function sillasDeReserva(r) {
  const n = Number(r.sillasAltas);
  if (Number.isFinite(n) && n > 0) return Math.min(2, Math.max(0, Math.floor(n)));
  const msg = String(r.mensaje || '');
  const m = msg.match(/Sillas (?:altas|de bebé):\s*(\d+)/i);
  if (m) return Math.min(2, Math.max(0, parseInt(m[1], 10) || 0));
  if (/Niños\/bebés:\s*sí/i.test(msg)) return 1;
  return 0;
}

/* Cada grupo usa la mesa de su tamaño: 1-2 → mesa de 2, 3-4 → de 4,
   5-6 → de 6 y 7-8 → de 8. No se gastan mesas grandes en grupos chicos. */
function categoriaDe(personas) {
  const p = Math.max(1, Math.min(MAX_PERSONAS, Number(personas) || 1));
  if (p <= 2) return 0;
  if (p <= 4) return 1;
  if (p <= 6) return 2;
  return 3;
}

function stockMesas(usadas) {
  const libres = MESAS.map(m => m.total);
  usadas.forEach(r => {
    const i = categoriaDe(r.personas);
    if (libres[i] > 0) libres[i] -= 1;
  });
  return libres;
}

function hayLugar(usadas, personas) {
  const i = categoriaDe(personas);
  return usadas.filter(r => categoriaDe(r.personas) === i).length < MESAS[i].total;
}

function disponibilidadDe(lista, fecha, sucursal, personas) {
  const n = Math.max(1, Math.min(MAX_PERSONAS, Number(personas) || 2));
  const cat = categoriaDe(n);
  return HORAS_RESERVA.map(hora => {
    const usadas = gruposDeHora(lista, fecha, hora, sucursal);
    const ocupadas = usadas.filter(r => categoriaDe(r.personas) === cat).length;
    const libres = stockMesas(usadas);
    return {
      hora,
      disponible: ocupadas < MESAS[cat].total,
      mesasLibres: libres.reduce((a, b) => a + b, 0),
    };
  });
}
/* Serializa las altas: dos envíos simultáneos no pueden quedarse con la misma mesa. */
let colaAltas = Promise.resolve();
function crearReserva(datos) {
  const tarea = colaAltas.then(
    () => crearReservaInterna(datos),
    () => crearReservaInterna(datos)
  );
  colaAltas = tarea.then(() => undefined, () => undefined);
  return tarea;
}

async function crearReservaInterna(datos) {
  const nombre = limpiarTexto(datos.nombre, 80);
  const telefono = normalizarTelefono(datos.telefono || datos.whatsapp || datos.celular);
  const email = limpiarTexto(datos.email, 120).toLowerCase();
  const fecha = limpiarTexto(datos.fecha, 10);
  const hora = limpiarTexto(datos.hora, 5);
  const mensaje = String(datos.mensaje == null ? '' : datos.mensaje).replace(/\s+/g, ' ').trim().slice(0, 200);
  const personasNum = parseInt(String(datos.personas).replace(/\D/g, ''), 10);
  const sucursal = normalizarSucursal(datos.sucursal);
  const conNinos = datos.ninos === true ||
    ['si', 'sí', 'true', '1', 'yes'].includes(String(datos.ninos || '').trim().toLowerCase());
  let sillasAltas = parseInt(String(datos.sillasAltas == null ? '' : datos.sillasAltas).replace(/\D/g, ''), 10);

  if (nombre.length < 2) return { error: 'Contanos tu nombre para la reserva.' };
  if (!telefono) return { error: 'Necesitamos un número de WhatsApp válido para poder contactarte.' };
  if (!esEmailValido(email)) return { error: 'Necesitamos un correo válido para enviarte la confirmación.' };
  if (!esFechaValida(fecha)) return { error: 'Elegí una fecha válida (hoy en adelante, hasta 60 días).' };
  const horasDia = horasDeFecha(fecha);
  if (!horasDia.length) return { error: 'Los lunes estamos cerrados. Elegí de martes a domingo.' };
  if (!horasDia.includes(hora)) return { error: 'Elegí uno de los horarios disponibles: 19:00, 19:30 o 20:00.' };
  if (!Number.isFinite(personasNum) || personasNum < 1 || personasNum > MAX_PERSONAS) {
    return { error: 'Las reservas online son para grupos de hasta 8 personas. Para más de 8, escribinos por WhatsApp al 099 560 402.' };
  }
  if (conNinos) {
    if (!Number.isFinite(sillasAltas) || sillasAltas < 1) sillasAltas = 1;
    if (sillasAltas > 2) sillasAltas = 2;
  } else {
    sillasAltas = 0;
  }

  const ventana = estadoVentana();
  const abierto = sucursal === 'punta' ? ventana.abiertoPunta : ventana.abierto;
  if (!abierto) return { error: mensajeVentana() };

  const lista = await dbListar();

  // evita doble clic / doble envío del mismo cliente
  const reciente = Date.now() - 30 * 1000;
  const duplicada = lista.find(r =>
    String(r.nombre || '').toLowerCase() === nombre.toLowerCase() && r.fecha === fecha && r.hora === hora &&
    sucursalDe(r) === sucursal &&
    (Date.parse(r.creada) || 0) > reciente);
  if (duplicada) return { reserva: duplicada, duplicada: true };

  const usadas = gruposDeHora(lista, fecha, hora, sucursal);
  if (!hayLugar(usadas, personasNum)) {
    return { error: 'No quedan mesas para ese horario. Elegí otro horario o escribinos por WhatsApp al 099 268 333.' };
  }

  if (conNinos) {
    const sillasUsadas = usadas.reduce((n, r) => n + sillasDeReserva(r), 0);
    if (sillasUsadas + sillasAltas > 2) {
      return { error: 'En ese horario ya no quedan sillas de bebé disponibles (máximo 2 por local). Podés reservar igual sin silla de bebé o elegir otro horario.' };
    }
  }

  const detalle = [
    mensaje,
    `WhatsApp: ${telefono}`,
    `Correo: ${email}`,
    conNinos ? `Niños/bebés: sí · Sillas de bebé: ${sillasAltas}` : 'Niños/bebés: no',
  ].filter(Boolean).join(' · ').slice(0, 300);

  const reserva = {
    id: crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex'),
    codigo: nuevoCodigo(fecha) + (sucursal === 'punta' ? '-P' : ''),
    nombre,
    telefono,
    personas: personasNum,
    fecha,
    hora,
    mensaje: detalle,
    estado: 'pendiente',
    creada: new Date().toISOString(),
  };

  if (haySupabase()) {
    try {
      // segunda barrida contra dobles envíos, contra la base misma
      const desde = new Date(Date.now() - 30000).toISOString();
      const q = '/rest/v1/reservas?select=*&nombre=eq.' + encodeURIComponent(nombre) +
        '&fecha=eq.' + fecha + '&hora=eq.' + hora + '&creada=gt.' + encodeURIComponent(desde) + '&limit=1';
      const filas = await supabase(q);
      if (Array.isArray(filas) && filas.length) {
        reservas = ordenar([...reservas.filter(r => r.id !== filas[0].id), filas[0]]);
        saveReservas();
        return { reserva: filas[0], duplicada: true };
      }
    } catch (e) { console.error('[db] chequeo de doble envío:', e.message); }
  }

  let fila;
  try {
    fila = await dbInsertar(reserva);
  } catch (e) {
    console.error('[db] no pude guardar en Supabase, uso el respaldo local:', e.message);
    fila = reserva;
    if (!reservas.some(r => r.id === reserva.id)) { reservas.push(reserva); saveReservas(); }
  }

  let correo = { enviado: false };
  try {
    correo = await enviarConfirmacion({
      email,
      nombre,
      telefono,
      codigo: fila.codigo,
      local: SUCURSALES[sucursal],
      fechaLinda: fechaLarga(fecha),
      hora,
      personas: personasNum,
      ninos: conNinos,
      sillasAltas,
      direccion: DIRECCIONES[sucursal],
      mensaje,
    });
  } catch (e) {
    console.error('[mail] error inesperado:', e.message);
  }

  return { reserva: fila, correo };
}

function ordenar(lista) {
  return lista.slice().sort((a, b) =>
    a.fecha === b.fecha ? a.hora.localeCompare(b.hora) : a.fecha.localeCompare(b.fecha));
}

function validarId(id) { return /^[0-9a-fA-F-]{8,64}$/.test(String(id || '')); }

/* ------------------------------------------------------------------ panel */
function panelHtml(res) {
  servirArchivo(res, path.join(FRONTEND, 'panel.html'));
}

function rutaPanel(req, res, p, u) {
  if (p === '/login') {
    if (req.method !== 'POST') { json(res, 405, { ok: false, error: 'Método no permitido' }); return; }
    const ip = ipDe(req);
    if (loginBloqueado(ip)) { json(res, 429, { ok: false, error: 'Demasiados intentos. Probá de nuevo en unos minutos.' }); return; }
    cuerpoForm(req).then(datos => {
      const usuario = limpiarTexto(datos.usuario, 60);
      const clave = String(datos.clave == null ? '' : datos.clave);
      const cred = credencialesPanel();
      const a = Buffer.from(usuario);
      const b = Buffer.from(cred.usuario);
      const c = Buffer.from(clave);
      const d = Buffer.from(cred.clave);
      const userOk = a.length === b.length && crypto.timingSafeEqual(a, b);
      const passOk = c.length === d.length && crypto.timingSafeEqual(c, d);
      if (!userOk || !passOk) {
        loginFallido(ip);
        json(res, 401, { ok: false, error: 'Usuario o contraseña incorrectos.' });
        return;
      }
      loginOk(ip);
      json(res, 200, { ok: true }, {
        'Set-Cookie': `oc_session=${crearSesion()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MS / 1000}`,
      });
    }).catch(e => json(res, 400, { ok: false, error: e.message }));
    return;
  }

  if (p === '/logout') {
    json(res, 200, { ok: true }, {
      'Set-Cookie': 'oc_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0',
    });
    return;
  }

  if (p.startsWith('/api/')) {
    rutaApi(req, res, p, u).catch(e => {
      if (!res.headersSent) json(res, 500, { ok: false, error: e.message }); else res.end();
    });
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    json(res, 405, { ok: false, error: 'Método no permitido' }); return;
  }
  panelHtml(res);
}

/* -------------------------------------------------------------------- api */
function requiereAuth(req, res) {
  if (autenticado(req)) return true;
  json(res, 401, { ok: false, error: 'Sesión no autorizada. Ingresá al panel.' });
  return false;
}

async function rutaApi(req, res, p, u) {
  // POST /api/reservas -> público (lo usa el formulario del sitio)
  if (p === '/api/reservas' && req.method === 'POST') {
    cuerpoJson(req)
      .then(datos => crearReserva(datos || {}))
      .then(r => {
        if (r.error) { json(res, 400, { ok: false, error: r.error }); return; }
        json(res, r.duplicada ? 200 : 201, {
          ok: true,
          codigo: r.reserva.codigo,
          sucursal: sucursalDe(r.reserva),
          reserva: r.reserva,
          correo: r.correo || null,
        });
      })
      .catch(e => json(res, 500, { ok: false, error: e.message }));
    return;
  }

  if (p === '/api/disponibilidad' && req.method === 'GET') {
    const fecha = limpiarTexto(u.searchParams.get('fecha'), 10);
    const sucursal = normalizarSucursal(u.searchParams.get('sucursal'));
    const personas = parseInt(u.searchParams.get('personas'), 10);
    if (!esFechaValida(fecha)) { json(res, 400, { ok: false, error: 'Fecha inválida' }); return; }
    if (!Number.isFinite(personas) || personas < 1 || personas > MAX_PERSONAS) {
      json(res, 400, { ok: false, error: 'Cantidad de personas inválida' }); return;
    }
    const horasDia = horasDeFecha(fecha);
    if (!horasDia.length) {
      json(res, 200, { ok: true, fecha, sucursal, personas, cerrado: true, horas: [] });
      return;
    }
    try {
      const lista = await dbListar();
      json(res, 200, {
        ok: true, fecha, sucursal, personas,
        horas: disponibilidadDe(lista, fecha, sucursal, personas),
      });
    } catch (e) {
      json(res, 500, { ok: false, error: e.message });
    }
    return;
  }

  if (p === '/api/estado' && req.method === 'GET') {
    const estado = estadoVentana();
    json(res, 200, { ok: true, ...estado, ahora: new Date().toISOString() });
    return;
  }

  if (p === '/api/yo' && req.method === 'GET') {
    json(res, autenticado(req) ? 200 : 401, { ok: autenticado(req) });
    return;
  }

  if (!requiereAuth(req, res)) return;

  if (p === '/api/reservas' && req.method === 'GET') {
    try {
      const lista = filtrarPorSucursal(await dbListar(), u.searchParams.get('sucursal'));
      json(res, 200, { ok: true, reservas: ordenar(lista) });
    } catch (e) { json(res, 500, { ok: false, error: e.message }); }
    return;
  }

  if (p === '/api/reservas.csv' && req.method === 'GET') {
    let lista;
    try { lista = await dbListar(); } catch (e) { lista = reservas; }
    lista = filtrarPorSucursal(lista, u.searchParams.get('sucursal'));
    const filas = [['codigo', 'sucursal', 'fecha', 'hora', 'personas', 'nombre', 'whatsapp', 'mensaje', 'estado', 'creada']];
    ordenar(lista).forEach(r => filas.push([
      r.codigo, SUCURSALES[sucursalDe(r)], r.fecha, r.hora, r.personas, r.nombre, telefonoDeReserva(r), r.mensaje || '', r.estado, r.creada,
    ]));
    const csv = '\uFEFF' + filas.map(f => f.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n');
    responder(res, 200, csv, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="reservas-once-catorce-${new Date().toISOString().slice(0, 10)}.csv"`,
      'Cache-Control': 'no-store',
    });
    return;
  }

  const mEstado = p.match(/^\/api\/reservas\/([^/]+)\/estado$/);
  if (mEstado && req.method === 'POST') {
    if (!validarId(mEstado[1])) { json(res, 400, { ok: false, error: 'ID inválido' }); return; }
    cuerpoJson(req)
      .then(async datos => {
        const estado = limpiarTexto(datos.estado, 20);
        if (!ESTADOS.includes(estado)) { json(res, 400, { ok: false, error: 'Estado inválido' }); return; }
        const r = await dbEstado(mEstado[1], estado);
        if (r.error) { json(res, 404, { ok: false, error: r.error }); return; }
        json(res, 200, { ok: true, reserva: r.reserva });
      })
      .catch(e => json(res, 500, { ok: false, error: e.message }));
    return;
  }

  const mBorrar = p.match(/^\/api\/reservas\/([^/]+)$/);
  if (mBorrar && req.method === 'DELETE') {
    if (!validarId(mBorrar[1])) { json(res, 400, { ok: false, error: 'ID inválido' }); return; }
    dbBorrar(mBorrar[1])
      .then(r => {
        if (r.error) { json(res, 404, { ok: false, error: r.error }); return; }
        json(res, 200, { ok: true, reserva: r.reserva });
      })
      .catch(e => json(res, 500, { ok: false, error: e.message }));
    return;
  }

  json(res, 404, { ok: false, error: 'Ruta inexistente' });
}

/* ---------------------------------------------------------------- handler */
function manejar(req, res) {
  let u;
  try { u = new URL(req.url, 'http://localhost'); } catch (e) {
    responder(res, 400, 'URL inválida', { 'Content-Type': 'text/plain; charset=utf-8' }); return;
  }
  const host = String(req.headers.host || '').toLowerCase().split(':')[0];
  const p = u.pathname;

  // panel por subdominio
  if (host.startsWith('panel.')) {
    if (req.method === 'GET' && p === '/favicon.ico') { servirArchivo(res, path.join(FRONTEND, 'assets', 'img', 'logo-blanco.png')); return; }
    rutaPanel(req, res, p, u);
    return;
  }

  // panel por ruta /panel en el dominio principal
  if (p === '/panel' || p === '/panel/') { rutaPanel(req, res, '/', u); return; }
  if (p.startsWith('/panel/')) { rutaPanel(req, res, p.slice('/panel'.length) || '/', u); return; }

  // API en el dominio principal
  if (p === '/api/reservas' || p === '/api/yo' || p === '/api/disponibilidad' || p === '/api/estado' || p.startsWith('/api/reservas/') || p === '/api/reservas.csv') {
    rutaApi(req, res, p, u).catch(e => {
      if (!res.headersSent) json(res, 500, { ok: false, error: e.message }); else res.end();
    });
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    responder(res, 405, 'Método no permitido', { 'Content-Type': 'text/plain; charset=utf-8' });
    return;
  }
  statico(res, p);
}

ensureData();
cargarConfig();
const servidor = http.createServer((req, res) => {
  try { manejar(req, res); } catch (e) {
    console.error('[error]', e);
    if (!res.headersSent) json(res, 500, { ok: false, error: 'Error interno' });
    else res.end();
  }
});
servidor.listen(PORT, async () => {
  console.log(`[oncecatorce] escuchando en http://localhost:${PORT}  (sitio + /panel + API)`);
  const cred = credencialesPanel();
  if (!cred.usuario || !cred.clave) console.warn('[panel] falta PANEL_USER o PANEL_PASS en backend/.env');
  if (haySupabase()) {
    console.log(`[db] Supabase: ${SUPA.url}`);
    const n = await dbListar();
    console.log(`[db] ${n.length} reserva(s) en la base (espejo local en data/reservas.json)`);
  } else {
    console.log('[db] sin Supabase: usando el respaldo local data/reservas.json');
  }
  if (hayResend()) console.log('[mail] Resend configurado: se envían confirmaciones por correo');
  else if (haySmtp()) console.log('[mail] SMTP configurado: se envían confirmaciones por correo');
  else console.warn('[mail] correo sin configurar: las confirmaciones se guardan en data/emails.log');
});
