'use strict';
/* Correo de confirmación de reservas.
   Configuración en backend/.env:
     SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS
     MAIL_FROM   (opcional, por defecto "Once Catorce <SMTP_USER>")
     MAIL_REPLY_TO / MAIL_BCC (opcionales)
   Si no hay SMTP configurado, el correo se guarda en data/emails.log
   para poder revisarlo sin enviar nada. */

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const SIMULADOS = path.join(DATA_DIR, 'emails.log');

let transporte = null;

function config() {
  const puerto = Number(process.env.SMTP_PORT || 465);
  return {
    host: String(process.env.SMTP_HOST || '').trim(),
    port: puerto,
    secure: String(process.env.SMTP_SECURE || (puerto === 465 ? 'true' : 'false')) === 'true',
    user: String(process.env.SMTP_USER || '').trim(),
    pass: String(process.env.SMTP_PASS || ''),
    from: String(process.env.MAIL_FROM || '').trim(),
    replyTo: String(process.env.MAIL_REPLY_TO || '').trim(),
    bcc: String(process.env.MAIL_BCC || '').trim(),
  };
}

function haySmtp() {
  const c = config();
  return !!(c.host && c.user && c.pass);
}

function getTransporte() {
  if (transporte) return transporte;
  const c = config();
  const nodemailer = require('nodemailer');
  transporte = nodemailer.createTransport({
    host: c.host,
    port: c.port,
    secure: c.secure,
    auth: { user: c.user, pass: c.pass },
    connectionTimeout: 10000,
    greetingTimeout: 8000,
    socketTimeout: 15000,
  });
  return transporte;
}

function escapar(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function filas(datos) {
  const f = [
    ['Código', datos.codigo],
    ['Local', datos.local],
    ['Fecha', datos.fechaLinda],
    ['Hora', datos.hora],
    ['Personas', datos.personas],
  ];
  if (datos.ninos) f.push(['Sillas altas', datos.sillasAltas]);
  f.push(['Dirección', datos.direccion]);
  if (datos.mensaje) f.push(['Comentario', datos.mensaje]);
  return f;
}

function textoPlano(datos) {
  return [
    `Hola ${datos.nombre},`,
    '',
    `Tu reserva en ${datos.local} quedó confirmada.`,
    '',
    ...filas(datos).map(([k, v]) => `${k}: ${v}`),
    '',
    'Guardá este correo con tu código de reserva.',
    'Si necesitás cambiarla o cancelarla, escribinos por WhatsApp al 099 268 333.',
    '',
    'Once Catorce',
  ].join('\n');
}

function textoHtml(datos) {
  const cuerpo = filas(datos).map(([k, v]) =>
    `<tr><td style="padding:8px 14px 8px 0;color:#9a8f86;font-size:12px;letter-spacing:.12em;text-transform:uppercase;white-space:nowrap">${escapar(k)}</td>` +
    `<td style="padding:8px 0;color:#f4efe9;font-size:15px">${escapar(v)}</td></tr>`
  ).join('');
  return `<!doctype html><html lang="es"><body style="margin:0;background:#0b0908;padding:28px 12px">
  <div style="max-width:560px;margin:0 auto;background:#151110;border:1px solid #2b2320;border-radius:12px;overflow:hidden;font-family:Arial,Helvetica,sans-serif">
    <div style="padding:26px 28px;border-bottom:1px solid #2b2320">
      <p style="margin:0;color:#e79a3c;font-size:12px;letter-spacing:.22em;text-transform:uppercase">Once Catorce</p>
      <h1 style="margin:8px 0 0;color:#f4efe9;font-size:24px;font-weight:600">Reserva confirmada</h1>
    </div>
    <div style="padding:22px 28px 26px">
      <p style="margin:0 0 16px;color:#d8cfc7;font-size:15px">Hola ${escapar(datos.nombre)}, tu reserva en <b style="color:#f4efe9">${escapar(datos.local)}</b> quedó confirmada.</p>
      <p style="margin:0 0 18px;color:#e79a3c;font-size:14px;letter-spacing:.08em">CÓDIGO <b style="color:#f4efe9;font-size:18px">${escapar(datos.codigo)}</b></p>
      <table style="width:100%;border-collapse:collapse">${cuerpo}</table>
      <p style="margin:22px 0 0;color:#9a8f86;font-size:13px;line-height:1.6">Guardá este correo con tu código. Si necesitás cambiarla o cancelarla, escribinos por WhatsApp al <a href="https://wa.me/59899268333" style="color:#e79a3c">099 268 333</a>.</p>
    </div>
    <div style="padding:16px 28px;border-top:1px solid #2b2320;color:#6f655e;font-size:11px">Once Catorce Parrillada</div>
  </div></body></html>`;
}

function guardarSimulado(datos) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const linea = JSON.stringify({
      fecha: new Date().toISOString(),
      para: datos.para,
      asunto: datos.asunto,
      texto: textoPlano(datos),
    });
    fs.appendFileSync(SIMULADOS, linea + '\n');
  } catch (e) {
    console.error('[mail] no pude guardar el correo simulado:', e.message);
  }
}

async function enviarConfirmacion(datos) {
  const c = config();
  const asunto = `Reserva confirmada · ${datos.local} · ${datos.codigo}`;
  const contenido = {
    ...datos,
    para: datos.email,
    asunto,
  };

  if (!haySmtp()) {
    guardarSimulado(contenido);
    console.warn('[mail] SMTP sin configurar: confirmación guardada en data/emails.log');
    return { enviado: false, simulado: true };
  }

  try {
    await getTransporte().sendMail({
      from: c.from || `Once Catorce <${c.user}>`,
      to: datos.email,
      replyTo: c.replyTo || undefined,
      bcc: c.bcc || undefined,
      subject: asunto,
      text: textoPlano(datos),
      html: textoHtml(datos),
    });
    console.log(`[mail] confirmación enviada a ${datos.email} (${datos.codigo})`);
    return { enviado: true };
  } catch (e) {
    console.error('[mail] no pude enviar la confirmación:', e.message);
    guardarSimulado(contenido);
    return { enviado: false, error: 'No se pudo enviar el correo' };
  }
}

module.exports = { enviarConfirmacion, haySmtp };
