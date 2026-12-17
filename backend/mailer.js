'use strict';
/* Correo de confirmación de reservas.
   Dos modos, en este orden:
   1. Resend API: RESEND_API_KEY + MAIL_FROM (recomendado).
   2. SMTP: SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS + MAIL_FROM.
   MAIL_REPLY_TO / MAIL_BCC son opcionales.
   Si no hay ningún proveedor configurado, el correo se guarda en
   data/emails.log para poder revisarlo sin enviar nada. */

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const SIMULADOS = path.join(DATA_DIR, 'emails.log');
const RESEND_API = 'https://api.resend.com/emails';
const FROM_POR_DEFECTO = 'Once Catorce <reservas@oncecatorce.com>';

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

function resendKey() {
  return String(process.env.RESEND_API_KEY || '').trim();
}

function hayResend() {
  return !!resendKey();
}

function hayCorreo() {
  return hayResend() || haySmtp();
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
  if (datos.ninos) f.push(['Sillas de bebé', datos.sillasAltas]);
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

async function enviarResend({ from, to, subject, text, html, replyTo, bcc }) {
  const payload = { from, to: [to], subject, text, html };
  if (replyTo) payload.reply_to = replyTo;
  if (bcc) payload.bcc = [bcc];

  const r = await fetch(RESEND_API, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + resendKey(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const detalle = data.message || data.error || data.name || ('HTTP ' + r.status);
    throw new Error(detalle);
  }
  return data.id || null;
}

async function enviarConfirmacion(datos) {
  const c = config();
  const asunto = `Reserva confirmada · ${datos.local} · ${datos.codigo}`;
  const contenido = {
    ...datos,
    para: datos.email,
    asunto,
  };
  const texto = textoPlano(datos);
  const html = textoHtml(datos);

  if (!hayCorreo()) {
    guardarSimulado(contenido);
    console.warn('[mail] sin proveedor configurado: confirmación guardada en data/emails.log');
    return { enviado: false, simulado: true };
  }

  if (hayResend()) {
    try {
      const id = await enviarResend({
        from: c.from || FROM_POR_DEFECTO,
        to: datos.email,
        subject: asunto,
        text: texto,
        html,
        replyTo: c.replyTo || undefined,
        bcc: c.bcc || undefined,
      });
      console.log(`[mail] confirmación enviada por Resend a ${datos.email} (${datos.codigo}) id=${id || '—'}`);
      return { enviado: true, proveedor: 'resend', id };
    } catch (e) {
      console.error('[mail] Resend no pudo enviar:', e.message);
      if (!haySmtp()) {
        guardarSimulado(contenido);
        return { enviado: false, proveedor: 'resend', error: 'No se pudo enviar el correo' };
      }
    }
  }

  try {
    await getTransporte().sendMail({
      from: c.from || `Once Catorce <${c.user}>`,
      to: datos.email,
      replyTo: c.replyTo || undefined,
      bcc: c.bcc || undefined,
      subject: asunto,
      text: texto,
      html,
    });
    console.log(`[mail] confirmación enviada por SMTP a ${datos.email} (${datos.codigo})`);
    return { enviado: true, proveedor: 'smtp' };
  } catch (e) {
    console.error('[mail] no pude enviar la confirmación:', e.message);
    guardarSimulado(contenido);
    return { enviado: false, error: 'No se pudo enviar el correo' };
  }
}

module.exports = { enviarConfirmacion, haySmtp, hayResend, hayCorreo };
