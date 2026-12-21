const siteHead = document.getElementById('siteHead');
const navLinks = document.getElementById('navLinks');
const burger = document.getElementById('navBurger');

function onScroll() {
  if (!siteHead) return;
  siteHead.classList.toggle('scrolled', window.scrollY > 40);
}
window.addEventListener('scroll', onScroll, { passive: true });
onScroll();

if (burger && navLinks) {
  burger.addEventListener('click', () => {
    const open = navLinks.classList.toggle('open');
    burger.setAttribute('aria-expanded', String(open));
  });
  navLinks.addEventListener('click', e => {
    if (e.target.tagName === 'A') {
      navLinks.classList.remove('open');
      burger.setAttribute('aria-expanded', 'false');
    }
  });
}

const revealEls = document.querySelectorAll('.reveal');
if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12 });
  revealEls.forEach(el => observer.observe(el));
} else {
  revealEls.forEach(el => el.classList.add('visible'));
}

// chispas flotantes en el hero
const embers = document.getElementById('embers');
if (embers) {
  for (let i = 0; i < 16; i++) {
    const s = document.createElement('span');
    const size = 3 + Math.random() * 5;
    s.style.width = size + 'px';
    s.style.height = size + 'px';
    s.style.left = Math.random() * 100 + '%';
    s.style.setProperty('--dx', (Math.random() * 160 - 80) + 'px');
    s.style.animationDuration = 7 + Math.random() * 8 + 's';
    s.style.animationDelay = Math.random() * 9 + 's';
    embers.appendChild(s);
  }
}

const lightbox = document.getElementById('lightbox');
const lightboxImg = document.getElementById('lightboxImg');
const lightboxClose = document.getElementById('lightboxClose');
if (lightbox && lightboxImg) {
  document.querySelectorAll('.g-item').forEach(btn => {
    btn.addEventListener('click', () => {
      const im = btn.querySelector('img');
      lightboxImg.src = btn.dataset.full;
      lightboxImg.alt = im ? im.alt : '';
      lightbox.classList.remove('hidden');
    });
  });
  const closeLightbox = () => lightbox.classList.add('hidden');
  if (lightboxClose) lightboxClose.addEventListener('click', closeLightbox);
  lightbox.addEventListener('click', e => { if (e.target === lightbox) closeLightbox(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeLightbox(); });
}

const form = document.getElementById('formReserva');
if (form) {
const formFields = document.getElementById('formFields');
const reservaOk = document.getElementById('reservaOk');
const okCodigo = document.getElementById('okCodigo');
const okDatos = document.getElementById('okDatos');
const btnNueva = document.getElementById('btnNueva');
const formError = document.getElementById('formError');
const formCerrado = document.getElementById('formCerrado');
const fechaInput = document.getElementById('rFecha');
const horaSelect = document.getElementById('rHora');
const nombreInput = document.getElementById('rNombre');
const emailInput = document.getElementById('rEmail');
const telefonoInput = document.getElementById('rTelefono');
const personasSelect = document.getElementById('rPersonas');
const mensajeInput = document.getElementById('rMensaje');
const localInput = document.getElementById('rLocal');
const ninosSelect = document.getElementById('rNinos');
const sillasWrap = document.getElementById('sillasWrap');
const sillasSelect = document.getElementById('rSillas');
const okOverlay = document.getElementById('okOverlay');
const okVideo = document.getElementById('okVideo');
const ovCodigo = document.getElementById('ovCodigo');
const okCerrar = document.getElementById('okCerrar');
const okDireccion = document.getElementById('okDireccion');
let formEnviando = false;

const LOCALES = {
  montevideo: 'Once Catorce Pocitos (Montevideo)',
  punta: 'Once Catorce Las Grutas (Punta Ballena)',
};
const DIRECCIONES = {
  montevideo: 'Once Catorce Pocitos (Montevideo), Libertad 2436, 11300 Montevideo, Departamento de Montevideo',
  punta: 'Once Catorce Las Grutas (Punta Ballena)',
};
function localActual() { return localInput && localInput.value === 'punta' ? 'punta' : 'montevideo'; }
function localNombre(v) { return LOCALES[v] || LOCALES.montevideo; }
function localDireccion(v) { return DIRECCIONES[v] || DIRECCIONES.montevideo; }

function actualizarModoPocitos() {
  const esPocitos = localActual() === 'montevideo';
  const aviso = document.getElementById('avisoPocitosWa');
  if (aviso) aviso.hidden = !esPocitos;
  const btn = document.getElementById('btnReservar');
  if (btn) {
    btn.disabled = esPocitos;
    btn.style.opacity = esPocitos ? '.55' : '';
    btn.style.cursor = esPocitos ? 'not-allowed' : '';
  }
  const campos = ['rNombre', 'rTelefono', 'rEmail', 'rPersonas', 'rFecha', 'rHora', 'rNinos', 'rSillas', 'rMensaje'];
  campos.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.disabled = esPocitos;
  });
  if (formCerrado && esPocitos) { formCerrado.hidden = true; formCerrado.textContent = ''; }
  if (esPocitos) showError('');
}

// Horarios de reserva: martes a domingo a las 19:00, 19:30 y 20:00.
const HORAS_RESERVA = ['19:00', '19:30', '20:00'];
const MSG_LUNES = 'Los lunes estamos cerrados. Elegí de martes a domingo, por favor.';

function showError(msg) {
  if (!formError) return;
  formError.textContent = msg;
  formError.hidden = !msg;
}
[nombreInput, emailInput, fechaInput, horaSelect, personasSelect, ninosSelect].filter(Boolean)
  .forEach(el => el.addEventListener('input', () => showError('')));

/* Ventana de solicitudes: todos los días de 00:00 a 19:00 (hora de Uruguay).
   El servidor es quien manda; acá solo mostramos el aviso y desactivamos el botón. */
const estadoVentana = { abierto: true, abiertoPunta: true, excepcionPunta: false, mensaje: '' };
const btnReservarEl = document.getElementById('btnReservar');

function localAbiertoAhora() {
  return localActual() === 'punta' ? estadoVentana.abiertoPunta : estadoVentana.abierto;
}

function aplicarEstadoVentana() {
  const abierto = localAbiertoAhora();
  if (formCerrado) {
    formCerrado.textContent = estadoVentana.mensaje || '';
    formCerrado.hidden = abierto || !estadoVentana.mensaje;
  }
  if (btnReservarEl) {
    btnReservarEl.disabled = !abierto;
    btnReservarEl.title = abierto ? '' : (estadoVentana.mensaje || 'Las reservas online están cerradas ahora.');
  }
}

async function actualizarEstadoVentana() {
  try {
    const r = await fetch('/api/estado', { headers: { Accept: 'application/json' } });
    const d = await r.json().catch(() => ({}));
    if (typeof d.abierto !== 'boolean') return;
    estadoVentana.abierto = d.abierto;
    estadoVentana.abiertoPunta = typeof d.abiertoPunta === 'boolean' ? d.abiertoPunta : d.abierto;
    estadoVentana.excepcionPunta = !!d.excepcionPunta;
    estadoVentana.mensaje = d.mensaje || '';
    aplicarEstadoVentana();
  } catch (e) { /* sin conexión: el servidor vuelve a validar al guardar */ }
}

function diaDe(valor) { return new Date(valor + 'T12:00:00').getDay(); } // 0 dom, 1 lun
function horasDeDia(dia) {
  if (dia === 1) return []; // lunes cerrado
  return HORAS_RESERVA;
}

let consultaDispo = 0;

/* Pide al servidor las mesas libres de cada horario para la fecha, el local
   y la cantidad de personas elegidas. */
async function actualizarHoras() {
  if (!horaSelect) return;
  const fecha = fechaInput.value;
  if (!fecha) {
    horaSelect.innerHTML = '<option value="">Elegí la fecha</option>';
    horaSelect.disabled = true;
    return;
  }

  const horas = horasDeDia(diaDe(fecha));
  if (!horas.length) {
    horaSelect.innerHTML = '<option value="">Lunes cerrado</option>';
    horaSelect.disabled = true;
    showError(MSG_LUNES);
    return;
  }

  const personas = personasSelect ? (parseInt(personasSelect.value, 10) || 2) : 2;
  const anterior = horaSelect.value;
  const token = ++consultaDispo;
  horaSelect.disabled = true;
  horaSelect.innerHTML = '<option value="">Consultando disponibilidad…</option>';

  const mapa = {};
  try {
    const q = new URLSearchParams({ fecha, sucursal: localActual(), personas: String(personas) });
    const r = await fetch('/api/disponibilidad?' + q.toString(), { headers: { Accept: 'application/json' } });
    const data = await r.json().catch(() => ({}));
    if (token !== consultaDispo) return;
    (data.horas || []).forEach(h => { mapa[h.hora] = h; });
  } catch (e) { /* sin conexión: el servidor vuelve a validar al guardar */ }
  if (token !== consultaDispo) return;

  horaSelect.innerHTML = horas.map(h => {
    const d = mapa[h];
    const lleno = d && d.disponible === false;
    return `<option value="${h}"${lleno ? ' disabled' : ''}>${h}${lleno ? ' — sin mesas' : ''}</option>`;
  }).join('');

  const libres = horas.filter(h => !mapa[h] || mapa[h].disponible !== false);
  if (!libres.length) {
    horaSelect.innerHTML = '<option value="">Sin mesas para ese día</option>';
    horaSelect.disabled = true;
    showError('No quedan mesas para ese día para esa cantidad de personas. Probá otra fecha o escribinos por WhatsApp al 099 268 333.');
    return;
  }

  horaSelect.value = libres.includes(anterior) ? anterior : libres[0];
  horaSelect.disabled = false;
  showError('');
}

function actualizarNinos() {
  const conNinos = !!(ninosSelect && ninosSelect.value === 'si');
  if (sillasWrap) sillasWrap.hidden = !conNinos;
}

['input', 'change'].forEach(ev => fechaInput.addEventListener(ev, actualizarHoras));
if (personasSelect) personasSelect.addEventListener('change', actualizarHoras);
if (localInput) localInput.addEventListener('change', () => { actualizarModoPocitos(); aplicarEstadoVentana(); actualizarHoras(); });
if (ninosSelect) ninosSelect.addEventListener('change', actualizarNinos);
actualizarNinos();
actualizarHoras();
actualizarEstadoVentana();
actualizarModoPocitos();
setInterval(actualizarEstadoVentana, 60000);

function isoLocal(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function nuevoCodigoLocal(fecha) {
  const azar = Math.random().toString(36).slice(2, 6).toUpperCase();
  const sufijo = localActual() === 'punta' ? '-P' : '';
  return `OC-${azar}-${fecha.slice(5).replace('-', '')}${sufijo}`;
}

function textoWhats(reserva) {
  let msg = `Hola Once Catorce! Reserva ${reserva.codigo} (${localNombre(reserva.local)}): ${reserva.personas} para el ${reserva.fechaLinda} a las ${reserva.hora}. Nombre: ${reserva.nombre}. WhatsApp: ${reserva.telefono || '-'}.`;
  if (reserva.ninos && reserva.sillasAltas) msg += ` Sillas de bebé: ${reserva.sillasAltas}.`;
  if (reserva.mensaje) msg += ` Comentario: ${reserva.mensaje}.`;
  return msg;
}

/* ------------------------------------------------- cuadro "Reserva Completada" */
function cerrarOverlay() {
  if (!okOverlay) return;
  okOverlay.hidden = true;
  if (okVideo) { try { okVideo.pause(); okVideo.currentTime = 0; } catch (e) { /* noop */ } }
}

function mostrarOverlay(codigo) {
  if (!okOverlay) return;
  if (ovCodigo) ovCodigo.textContent = codigo || '';
  okOverlay.hidden = false;
  if (okVideo) {
    okVideo.muted = true;
    try { okVideo.currentTime = 0; } catch (e) { /* noop */ }
    const p = okVideo.play();
    if (p && typeof p.catch === 'function') p.catch(() => { /* sin autoplay: queda el primer cuadro */ });
  }
}

if (okVideo) {
  // cuando termina se queda quieto en el último cuadro (no se reinicia)
  okVideo.addEventListener('ended', () => { try { okVideo.pause(); } catch (e) { /* noop */ } });
}
if (okCerrar) okCerrar.addEventListener('click', cerrarOverlay);
if (okOverlay) {
  okOverlay.addEventListener('click', e => { if (e.target === okOverlay) cerrarOverlay(); });
}

function mostrarConfirmacion(reserva) {
  if (okCodigo) okCodigo.textContent = reserva.codigo;
  if (okDireccion) {
    let aviso = 'Te esperamos en ' + localDireccion(reserva.local) +
      '. Guardá el código: si querés cambiar o cancelar la reserva, escribinos por WhatsApp y mencionalo.';
    if (reserva.correo && reserva.correo.enviado) {
      aviso += ' Te enviamos la confirmación a ' + reserva.email + '.';
    } else if (reserva.correo && !reserva.correo.simulado) {
      aviso += ' No pudimos enviar el correo de confirmación; tu reserva igual quedó guardada.';
    }
    okDireccion.textContent = aviso;
  }
  if (okDatos) {
    const filas = [
      ['Local', localNombre(reserva.local)],
      ['Nombre', reserva.nombre],
      ['WhatsApp', reserva.telefono || '-'],
      ['Correo', reserva.email],
      ['Personas', reserva.personas],
      ['Fecha', reserva.fechaLinda],
      ['Hora', reserva.hora],
    ];
    if (reserva.ninos && reserva.sillasAltas) filas.push(['Sillas de bebé', reserva.sillasAltas]);
    if (reserva.mensaje) filas.push(['Detalle', reserva.mensaje]);
    okDatos.innerHTML = filas
      .map(([k, v]) => `<li><span>${k}</span><b>${String(v).replace(/</g, '&lt;')}</b></li>`)
      .join('');
  }
  const okWhats = document.getElementById('okWhats');
  if (okWhats) okWhats.href = 'https://wa.me/59899268333?text=' + encodeURIComponent(textoWhats(reserva));
  if (formFields) formFields.hidden = true;
  if (reservaOk) reservaOk.hidden = false;
  form.scrollIntoView({ behavior: 'smooth', block: 'center' });
  mostrarOverlay(reserva.codigo);
}

form.addEventListener('submit', async e => {
  e.preventDefault();
  if (localActual() === 'montevideo') {
    showError('Pocitos se reserva por WhatsApp al 099 560 402.');
    const aviso = document.getElementById('avisoPocitosWa');
    if (aviso) aviso.hidden = false;
    return;
  }
  if (formEnviando) return; // evita doble clic / doble Enter
  if (!localAbiertoAhora()) {
    showError(estadoVentana.mensaje || 'Las reservas online están cerradas ahora. Volvé a partir de las 00:00.');
    return;
  }
  const nombre = nombreInput.value.trim();
  const fecha = fechaInput.value;
  if (nombre.length < 2) { showError('Contanos tu nombre para la reserva.'); nombreInput.focus(); return; }
  const telefono = (telefonoInput ? telefonoInput.value : '').trim();
  const telDigitos = telefono.replace(/\D/g, '');
  if (telDigitos.length < 8 || telDigitos.length > 15) {
    showError('Escribí un número de WhatsApp válido para poder contactarte.');
    if (telefonoInput) telefonoInput.focus();
    return;
  }
  const email = emailInput.value.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    showError('Escribí un correo válido para enviarte la confirmación.'); emailInput.focus(); return;
  }
  if (!fecha) { showError('Elegí la fecha para reservar.'); fechaInput.focus(); return; }

  const fechaObj = new Date(fecha + 'T12:00:00');
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  if (fechaObj < hoy) { showError('La fecha ya pasó. Elegí hoy o un día futuro.'); return; }

  const dia = fechaObj.getDay();
  const horasDia = horasDeDia(dia);
  if (!horasDia.length) { showError(MSG_LUNES); fechaInput.focus(); return; }

  const hora = horaSelect.value;
  if (!hora || !horasDia.includes(hora)) {
    showError('Elegí uno de los horarios disponibles: 19:00, 19:30 o 20:00.');
    horaSelect.focus();
    return;
  }

  const personas = personasSelect.value;
  const conNinos = !!(ninosSelect && ninosSelect.value === 'si');
  const sillasAltas = conNinos && sillasSelect ? parseInt(sillasSelect.value, 10) : 0;
  const mensaje = mensajeInput.value.trim();
  const sucursal = localActual();
  const fechaLinda = fechaObj.toLocaleDateString('es-UY', { weekday: 'long', day: 'numeric', month: 'long' });
  const payload = {
    nombre, telefono, email, personas, fecha, hora, mensaje, sucursal,
    ninos: conNinos ? 'si' : 'no', sillasAltas,
  };

  showError('');
  const btn = document.getElementById('btnReservar');
  const btnTexto = btn ? btn.innerHTML : '';
  formEnviando = true;
  if (btn) { btn.disabled = true; btn.textContent = 'Guardando tu reserva…'; }

  try {
    const r = await fetch('/api/reservas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.ok) {
      throw new Error(data.error || 'No pudimos guardar la reserva. Probá de nuevo o escribinos por WhatsApp.');
    }
    mostrarConfirmacion({
      codigo: data.codigo || nuevoCodigoLocal(fecha),
      nombre, telefono, email, personas, fechaLinda, hora, mensaje,
      ninos: conNinos, sillasAltas,
      local: data.sucursal || sucursal,
      correo: data.correo || null,
    });
  } catch (err) {
    showError(err.message || 'No pudimos guardar la reserva. Probá de nuevo o escribinos por WhatsApp.');
  } finally {
    formEnviando = false;
    if (btn) { btn.disabled = false; btn.innerHTML = btnTexto; }
  }
});

if (btnNueva) {
  btnNueva.addEventListener('click', () => {
    cerrarOverlay();
    form.reset();
    showError('');
    if (reservaOk) reservaOk.hidden = true;
    if (formFields) formFields.hidden = false;
    actualizarNinos();
    actualizarHoras();
    actualizarEstadoVentana();
    nombreInput.focus();
    form.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });
}

const hoyISO = isoLocal(new Date());
const maxDate = new Date(); maxDate.setDate(maxDate.getDate() + 60);
fechaInput.min = hoyISO;
fechaInput.max = isoLocal(maxDate);
}

const anioEl = document.getElementById('anio');
if (anioEl) anioEl.textContent = new Date().getFullYear();
