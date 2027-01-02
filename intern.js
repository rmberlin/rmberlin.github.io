// The private stats page (/intern.html): decrypts its content with the password typed in. Nothing is sent or stored;
// the browser's own password manager can remember the password.
const form = document.getElementById('unlock');
const content = document.getElementById('content');
const bytes = (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

const decrypt = async ({ salt, iv, data, iterations }, password) => {
  const secret = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: bytes(salt), iterations }, secret, { name: 'AES-GCM', length: 256 }, false, ['decrypt'],
  );
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(iv) }, key, bytes(data)));
};

// When the page was built. A failed run deploys nothing, so an old page is itself the alarm.
const showBuilt = () => {
  const el = document.querySelector('[data-built]');
  const at = Date.parse(el.dataset.built);
  const hours = Math.floor((Date.now() - at) / 36e5);
  const when = new Date(at).toLocaleString('es', { timeZone: 'Europe/Berlin', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  el.textContent = hours >= 30 ? `✕ El sitio no se actualiza desde ${when} (hace ${hours} horas)` : `Actualizado ${when}`;
  el.classList.toggle('old', hours >= 30);
  el.hidden = false;
};

form?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const message = document.getElementById('message');
  const button = form.querySelector('button');
  button.disabled = true;
  message.textContent = 'Abriendo…';
  try {
    // Safe as HTML: only the build knows the password, so only its own markup decrypts
    content.innerHTML = await decrypt(JSON.parse(form.dataset.vault), form.elements.password.value);
    form.hidden = true;
    form.reset();
    content.hidden = false;
    document.getElementById('lock').hidden = false;
    message.textContent = '';
    showBuilt();
  } catch {
    message.textContent = 'Contraseña incorrecta.';
    form.elements.password.select();
  }
  button.disabled = false;
});
document.getElementById('lock').addEventListener('click', () => location.reload());

// Tooltips for the charts: hover, tap and keyboard focus. Placed through the CSSOM, which the page's policy allows.
const tip = Object.assign(document.createElement('div'), { className: 'tip', hidden: true });
document.body.append(tip);
const show = (e) => {
  const el = e.target.closest?.('[data-tip]');
  tip.hidden = !el;
  if (!el) return;
  tip.textContent = el.dataset.tip;
  const r = el.getBoundingClientRect();
  tip.style.left = `${Math.min(Math.max(r.left + r.width / 2 - tip.offsetWidth / 2, 8), document.documentElement.clientWidth - tip.offsetWidth - 8)}px`;
  tip.style.top = `${Math.max(r.top - tip.offsetHeight - 6, 8)}px`;
};
for (const type of ['pointerover', 'click', 'focusin']) document.addEventListener(type, show);
addEventListener('scroll', () => { tip.hidden = true; }, { passive: true, capture: true });
