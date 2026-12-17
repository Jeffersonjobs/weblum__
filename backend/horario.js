'use strict';
/* Ventana de solicitudes online: todos los días de 00:00 a 19:00
   (hora de Uruguay). Fuera de ese horario no se aceptan reservas nuevas
   y el formulario vuelve a abrir a las 00:00 del día siguiente. */

const TZ = 'America/Montevideo';
const APERTURA = 0;       // 00:00
const CIERRE = 19 * 60;   // 19:00
// Excepción puntual: solo Las Grutas puede recibir reservas fuera de horario
// durante este día (hora Uruguay). Mañana vuelve a la regla normal.
const EXCEPCION_PUNTA_FECHA = '2026-12-17';

function minutosEnMontevideo(fecha = new Date()) {
  const partes = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(fecha);
  const hora = Number((partes.find(p => p.type === 'hour') || {}).value || 0) % 24;
  const minuto = Number((partes.find(p => p.type === 'minute') || {}).value || 0);
  return hora * 60 + minuto;
}

function fechaEnMontevideo(fecha = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(fecha);
}

function ventanaAbierta(fecha = new Date()) {
  const minutos = minutosEnMontevideo(fecha);
  return minutos >= APERTURA && minutos < CIERRE;
}

function mensajeVentana(fecha = new Date()) {
  if (ventanaAbierta(fecha)) return '';
  const minutos = minutosEnMontevideo(fecha);
  if (minutos < APERTURA) {
    return 'Las reservas online abren a las 00:00. Si necesitás algo urgente, escribinos por WhatsApp al 099 268 333.';
  }
  return 'Las reservas online se reciben hasta las 19:00. Volvé a partir de las 00:00 del día siguiente o escribinos por WhatsApp al 099 268 333.';
}

function estadoVentana(fecha = new Date()) {
  const abierto = ventanaAbierta(fecha);
  const excepcionPunta = !abierto && fechaEnMontevideo(fecha) === EXCEPCION_PUNTA_FECHA;
  let mensaje = '';
  if (!abierto && !excepcionPunta) mensaje = mensajeVentana(fecha);
  else if (excepcionPunta) {
    mensaje = 'Por hoy, las reservas online después de las 19:00 están habilitadas solo para Once Catorce Las Grutas (Punta Ballena). Pocitos vuelve a abrir a las 00:00.';
  }
  return { abierto, abiertoPunta: abierto || excepcionPunta, excepcionPunta, mensaje };
}

module.exports = { minutosEnMontevideo, fechaEnMontevideo, ventanaAbierta, mensajeVentana, estadoVentana, APERTURA, CIERRE, TZ };
