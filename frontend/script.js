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
const fechaInput = document.getElementById('rFecha');
const horaSelect = document.getElementById('rHora');
const nombreInput = document.getElementById('rNombre');
const personasSelect = document.getElementById('rPersonas');
const mensajeInput = document.getElementById('rMensaje');
const localInput = document.getElementById('rLocal');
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

// Horarios de atención: mar a vie de cena, sáb y dom solo al mediodía, lunes cerrado.
const HORAS_CENA = ['19:00','19:30','20:00','20:30','21:00','21:30','22:00','22:30','23:00'];
const HORAS_ALMUERZO = ['12:00','12:30','13:00','13:30','14:00'];
const MSG_LUNES = 'Los lunes estamos cerrados. Elegí de martes a domingo, por favor.';
const MSG_NOCHE_FINDE = 'Los sábados y domingos de noche estamos cerrados: solo atendemos de 12:00 a 16:00.';
const MSG_NOCHE_SEMANA = 'De martes a viernes atendemos de 19:00 a 00:00. Elegí una hora de cena.';

function showError(msg) {
  if (!formError) return;
  formError.textContent = msg;
  formError.hidden = !msg;
}
[nombreInput, fechaInput, horaSelect, personasSelect].filter(Boolean).forEach(el => el.addEventListener('input', () => showError('')));

function setHoras(horas) {
  if (!horaSelect) return;
  horaSelect.innerHTML = horas.length
    ? horas.map(h => `<option>${h}</option>`).join('')
    : '<option value="">No hay turnos este día</option>';
  horaSelect.disabled = horas.length === 0;
}

function diaDe(valor) { return new Date(valor + 'T12:00:00').getDay(); } // 0 dom, 1 lun
function esFinde(dia) { return dia === 0 || dia === 6; }
function horasDeDia(dia) {
  if (dia === 1) return [];            // lunes cerrado
  if (esFinde(dia)) return HORAS_ALMUERZO; // sáb y dom: solo mediodía
  return HORAS_CENA;
}

function actualizarHoras() {
  if (!fechaInput.value) { setHoras([...HORAS_ALMUERZO, ...HORAS_CENA]); return true; }
  const horas = horasDeDia(diaDe(fechaInput.value));
  setHoras(horas);
  if (!horas.length) { showError(MSG_LUNES); return false; }
  showError('');
  return true;
}
['input', 'change'].forEach(ev => fechaInput.addEventListener(ev, actualizarHoras));
actualizarHoras();

function isoLocal(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function nuevoCodigoLocal(fecha) {
  const azar = Math.random().toString(36).slice(2, 6).toUpperCase();
  const sufijo = localActual() === 'punta' ? '-P' : '';
  return `OC-${azar}-${fecha.slice(5).replace('-', '')}${sufijo}`;
}

function textoWhats(reserva) {
  let msg = `Hola Once Catorce! Reserva ${reserva.codigo} (${localNombre(reserva.local)}): ${reserva.personas} para el ${reserva.fechaLinda} a las ${reserva.hora}. Nombre: ${reserva.nombre}.`;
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
    okDireccion.textContent = 'Te esperamos en ' + localDireccion(reserva.local) +
      '. Guardá el código: si querés cambiar o cancelar la reserva, escribinos por WhatsApp y mencionalo.';
  }
  if (okDatos) {
    const filas = [
      ['Local', localNombre(reserva.local)],
      ['Nombre', reserva.nombre],
      ['Personas', reserva.personas],
      ['Fecha', reserva.fechaLinda],
      ['Hora', reserva.hora],
    ];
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
  if (formEnviando) return; // evita doble clic / doble Enter
  const nombre = nombreInput.value.trim();
  const fecha = fechaInput.value;
  if (nombre.length < 2) { showError('Contanos tu nombre para la reserva.'); nombreInput.focus(); return; }
  if (!fecha) { showError('Elegí la fecha para reservar.'); fechaInput.focus(); return; }

  const fechaObj = new Date(fecha + 'T12:00:00');
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  if (fechaObj < hoy) { showError('La fecha ya pasó. Elegí hoy o un día futuro.'); return; }

  const dia = fechaObj.getDay();
  const horasDia = horasDeDia(dia);
  if (!horasDia.length) { showError(MSG_LUNES); fechaInput.focus(); return; }

  const hora = horaSelect.value;
  if (!hora || !horasDia.includes(hora)) {
    showError(esFinde(dia) ? MSG_NOCHE_FINDE : MSG_NOCHE_SEMANA);
    horaSelect.focus();
    return;
  }

  const personas = personasSelect.value;
  const mensaje = mensajeInput.value.trim();
  const sucursal = localActual();
  const fechaLinda = fechaObj.toLocaleDateString('es-UY', { weekday: 'long', day: 'numeric', month: 'long' });
  const payload = { nombre, personas, fecha, hora, mensaje, sucursal };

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
      nombre, personas, fechaLinda, hora, mensaje, local: data.sucursal || sucursal,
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
    actualizarHoras();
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
