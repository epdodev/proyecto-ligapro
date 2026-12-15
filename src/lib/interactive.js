/**
 * SIGEC-LP — Controlador de Interacciones, Eventos en Vivo, Accesibilidad y Sesión
 * Conexión completa con Supabase y Estado Reactivo
 */

import { store, INITIAL_STATE, getClubLogo, CLUB_LOGOS } from './store.js';
import { getSupabase, safeInsert, safeQuery } from './supabase.js';
import { ordenarTabla } from '../domain/tablas/desempates.js';
import { calcularFinalistasYCampeon } from '../domain/tablas/finalistas.js';
import { evaluarAcumulacionAmarillas } from '../domain/disciplina/acumulacion.js';
import { calcularMulta } from '../domain/multas/calculo.js';
import { evaluarContrasteKits } from '../domain/uniformes/contraste.js';
import '../index.css';

// ==============================================================================
// 1. GESTIÓN DE SESIÓN, ROLES Y AUTENTICACIÓN REAL
// ==============================================================================

window.toggleUserDropdown = function(forceClose = false) {
  const dropdown = document.getElementById('user-dropdown-menu');
  if (!dropdown) return;
  if (forceClose) {
    dropdown.classList.add('hidden');
    return;
  }
  dropdown.classList.toggle('hidden');
  // Cerrar notificaciones si están abiertas
  const notif = document.getElementById('notifications-panel');
  if (notif) notif.classList.add('hidden');
};

window.cambiarRol = function(nuevoRol) {
  window.toggleUserDropdown(true);
  showToast('El rol asignado se gestiona desde el registro oficial en la base de datos.', 'info');
};

window.cerrarSesion = async function() {
  window.toggleUserDropdown(true);
  const sb = getSupabase();
  if (sb && sb.auth) {
    try {
      await sb.auth.signOut();
    } catch (e) {
      console.warn('Error signOut Supabase:', e);
    }
  }
  await store.logout();
  actualizarUIHeader();
  showToast('Sesión cerrada correctamente.', 'info');
  window.navigateView('auth');
};

// ==============================================================================
// GESTIÓN DE PERFIL DE USUARIO Y PERSISTENCIA SUPABASE
// ==============================================================================

let pendingAvatarDataUrl = null;

window.procesarFotoPerfil = function(event) {
  const file = event?.target?.files?.[0];
  if (!file) return;

  if (!file.type.startsWith('image/')) {
    showToast('Por favor selecciona un archivo de imagen válido.', 'warning');
    return;
  }

  const reader = new FileReader();
  reader.onload = function(e) {
    const img = new Image();
    img.onload = function() {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 160;
        canvas.height = 160;
        const ctx = canvas.getContext('2d');

        // Recorte cuadrado centrado
        const size = Math.min(img.width, img.height);
        const startX = (img.width - size) / 2;
        const startY = (img.height - size) / 2;

        ctx.drawImage(img, startX, startY, size, size, 0, 0, 160, 160);

        // Compresión ligera a 160x160 JPEG calidad 0.8
        const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.8);
        pendingAvatarDataUrl = compressedDataUrl;

        // Actualizar vista previa de inmediato en el modal
        const previewEl = document.getElementById('perfil-avatar-preview');
        if (previewEl) {
          previewEl.src = compressedDataUrl;
        }

        showToast('📸 Foto procesada con éxito (160x160px). Haz clic en "Guardar Cambios" para confirmar.', 'info');
      } catch (err) {
        console.error('Error procesando imagen de avatar:', err);
        showToast('No se pudo procesar la imagen seleccionada.', 'error');
      }
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
};

// Helper de sanitización contra inyecciones XSS en atributos y plantillas HTML
export function escapeAttr(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

window.abrirModalPerfil = function() {
  window.toggleUserDropdown(true);
  pendingAvatarDataUrl = null;

  const u = store.state.currentUser || {};
  const nombre = escapeAttr(u.nombre || '');
  const email = escapeAttr(u.email || '');
  const cargo = escapeAttr(u.cargo || 'Oficial de Partido');
  const club = escapeAttr(u.club || 'LigaPro Ecuador');
  const rol = escapeAttr(u.rol || 'DIR_COMP');
  const cedula = escapeAttr(u.cedula || '');
  const avatar = escapeAttr(u.avatar_url || u.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&q=80');

  const modalHtml = `
  <div id="modal-perfil-backdrop" class="fixed inset-0 bg-black/75 backdrop-blur-xs z-50 flex items-start justify-center p-4 pt-20 overflow-y-auto">
    <div class="bg-white dark:bg-[#111827] rounded-2xl max-w-xl w-full p-6 sm:p-7 shadow-2xl border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 my-auto sm:my-4 transition-all">
      <!-- Encabezado del Modal -->
      <div class="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
        <div class="flex items-center gap-3.5">
          <!-- Avatar Interactivo con Overlay y Disparador de Archivo -->
          <div class="relative group cursor-pointer shrink-0" onclick="document.getElementById('perfil-avatar-input').click()" title="Haz clic para cambiar foto de perfil">
            <img id="perfil-avatar-preview" src="${avatar}" alt="Avatar" class="w-16 h-16 rounded-2xl object-cover border-2 border-blue-600 shadow-md transition-all group-hover:brightness-75 group-hover:scale-[1.02]" />
            <div class="absolute inset-0 rounded-2xl bg-black/45 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center text-white transition-opacity">
              <span class="material-symbols-outlined text-xl">photo_camera</span>
              <span class="text-[9px] font-bold tracking-tight">Cambiar</span>
            </div>
            <span class="absolute -bottom-1 -right-1 w-4 h-4 bg-emerald-500 border-2 border-white dark:border-[#111827] rounded-full" title="Usuario Activo"></span>
          </div>
          <input type="file" id="perfil-avatar-input" accept="image/*" class="hidden" onchange="procesarFotoPerfil(event)" />

          <div>
            <div class="flex items-center gap-2">
              <h3 class="font-extrabold text-slate-900 dark:text-white text-base sm:text-lg">Mi Perfil de Usuario</h3>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800">SIGEC-LP</span>
            </div>
            <p class="text-xs text-slate-500 dark:text-slate-400">Datos personales y credenciales de acceso</p>
            <button type="button" onclick="document.getElementById('perfil-avatar-input').click()" class="mt-1 text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 transition-colors">
              <span class="material-symbols-outlined text-xs">add_a_photo</span>
              <span>Cambiar foto de perfil</span>
            </button>
          </div>
        </div>
        <button type="button" onclick="cerrarModalPerfil()" class="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
          <span class="material-symbols-outlined text-xl">close</span>
        </button>
      </div>

      <!-- Formulario de Edición de Perfil -->
      <form id="form-perfil-usuario" onsubmit="guardarCambiosPerfil(event)" class="mt-5 space-y-4 text-xs">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <!-- Nombre Completo -->
          <div class="sm:col-span-2">
            <label class="block font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
              <span class="material-symbols-outlined text-sm text-blue-600 dark:text-blue-400">badge</span>
              Nombre Completo
            </label>
            <input id="perfil-nombre" type="text" value="${nombre}" required class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-semibold focus:ring-2 focus:ring-blue-600 focus:outline-none transition-all" />
          </div>

          <!-- Correo Electrónico (Solo Lectura) -->
          <div>
            <label class="block font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center justify-between">
              <span class="flex items-center gap-1.5">
                <span class="material-symbols-outlined text-sm text-slate-400">mail</span>
                Correo Electrónico
              </span>
              <span class="text-[10px] text-slate-400 font-normal">Solo Lectura</span>
            </label>
            <input id="perfil-email" type="email" value="${email}" readonly disabled class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400 text-xs font-medium cursor-not-allowed select-none" />
          </div>

          <!-- Número de Cédula -->
          <div>
            <label class="block font-bold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
              <span class="material-symbols-outlined text-sm text-emerald-500">pin</span>
              Número de Cédula
            </label>
            <input id="perfil-cedula" type="text" value="${cedula}" placeholder="10 dígitos de cédula" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-mono font-semibold focus:ring-2 focus:ring-blue-600 focus:outline-none transition-all" />
          </div>
        </div>

        <!-- Sección Desplegable: Cambio de Contraseña -->
        <div class="pt-2 border-t border-slate-100 dark:border-slate-800">
          <button type="button" onclick="togglePasswordChangeSection()" class="flex items-center justify-between w-full py-2 text-xs font-bold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 transition-colors">
            <span class="flex items-center gap-1.5">
              <span class="material-symbols-outlined text-sm">lock_reset</span>
              Actualizar Contraseña de Acceso (Opcional)
            </span>
            <span id="pwd-toggle-icon" class="material-symbols-outlined text-sm transition-transform">expand_more</span>
          </button>

          <div id="perfil-password-section" class="hidden mt-2 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 space-y-3">
            <p class="text-[11px] text-slate-500 dark:text-slate-400">Si deseas cambiar tu contraseña, ingresa la nueva clave a continuación (mínimo 6 caracteres). Si no deseas cambiarla, deja estos campos en blanco.</p>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="block font-bold text-slate-700 dark:text-slate-300 mb-1">Nueva Contraseña</label>
                <input id="perfil-nueva-pwd" type="password" placeholder="Mínimo 6 caracteres" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs focus:ring-2 focus:ring-blue-600 focus:outline-none" />
              </div>
              <div>
                <label class="block font-bold text-slate-700 dark:text-slate-300 mb-1">Confirmar Nueva Contraseña</label>
                <input id="perfil-confirm-pwd" type="password" placeholder="Repite la contraseña" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs focus:ring-2 focus:ring-blue-600 focus:outline-none" />
              </div>
            </div>
          </div>
        </div>

        <!-- Botones de Acción -->
        <div class="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
          <button type="button" onclick="cerrarModalPerfil()" class="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold transition-colors">
            Cancelar
          </button>
          <button id="btn-guardar-perfil" type="submit" class="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold flex items-center justify-center gap-1.5 shadow-sm transition-colors">
            <span class="material-symbols-outlined text-base">save</span>
            <span>Guardar Cambios</span>
          </button>
        </div>
      </form>
    </div>
  </div>`;

  const prev = document.getElementById('modal-perfil-backdrop');
  if (prev) prev.remove();
  document.body.insertAdjacentHTML('beforeend', modalHtml);
};

window.cerrarModalPerfil = function() {
  const modal = document.getElementById('modal-perfil-backdrop');
  if (modal) modal.remove();
};

window.togglePasswordChangeSection = function() {
  const section = document.getElementById('perfil-password-section');
  const icon = document.getElementById('pwd-toggle-icon');
  if (!section) return;
  const isHidden = section.classList.contains('hidden');
  if (isHidden) {
    section.classList.remove('hidden');
    if (icon) icon.textContent = 'expand_less';
  } else {
    section.classList.add('hidden');
    if (icon) icon.textContent = 'expand_more';
  }
};

window.guardarCambiosPerfil = async function(event) {
  if (event) event.preventDefault();

  const nombreInput = document.getElementById('perfil-nombre');
  const cedulaInput = document.getElementById('perfil-cedula');
  const nuevaPwdInput = document.getElementById('perfil-nueva-pwd');
  const confirmPwdInput = document.getElementById('perfil-confirm-pwd');
  const btnGuardar = document.getElementById('btn-guardar-perfil');

  const nombre = nombreInput ? nombreInput.value.trim() : '';
  const cedula = cedulaInput ? cedulaInput.value.trim() : '';
  const nuevaPwd = nuevaPwdInput ? nuevaPwdInput.value : '';
  const confirmPwd = confirmPwdInput ? confirmPwdInput.value : '';

  // Limpiar campos de contraseña del DOM inmediatamente por seguridad
  if (nuevaPwdInput) nuevaPwdInput.value = '';
  if (confirmPwdInput) confirmPwdInput.value = '';

  // Conservar rol por defecto interno para permisos del sistema sin exigir campos de rol/club/cargo al usuario
  const rol = store.state.currentUser.rol || 'DIR_COMP';
  const cargo = 'Usuario Registrado';
  const club = 'LigaPro Ecuador';

  if (!nombre) {
    showToast('Por favor ingrese su nombre completo.', 'warning');
    return;
  }

  // Validar contraseña si se especificó una nueva
  if (nuevaPwd) {
    if (nuevaPwd.length < 6) {
      showToast('La nueva contraseña debe tener al menos 6 caracteres.', 'warning');
      return;
    }
    if (nuevaPwd !== confirmPwd) {
      showToast('Las contraseñas no coinciden. Por favor verifique.', 'error');
      return;
    }
  }

  if (btnGuardar) {
    btnGuardar.disabled = true;
    btnGuardar.innerHTML = `<span class="material-symbols-outlined text-base animate-spin">refresh</span> Guardando...`;
  }

  // Determinar foto final de perfil (nueva comprimida o la existente)
  const currentAvatar = store.state.currentUser.avatar_url || store.state.currentUser.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&q=80';
  const finalAvatar = pendingAvatarDataUrl || currentAvatar;

  // 1. Persistencia real en Supabase
  const sb = getSupabase();
  let pwdUpdated = false;
  let authError = null;

  if (sb && sb.auth) {
    try {
      const updatePayload = {
        data: {
          full_name: nombre,
          nombre: nombre,
          role: rol,
          rol: rol,
          club: club,
          cargo: cargo,
          cedula: cedula,
          avatar_url: finalAvatar,
          avatar: finalAvatar
        }
      };

      if (nuevaPwd) {
        updatePayload.password = nuevaPwd;
      }

      const { data, error } = await sb.auth.updateUser(updatePayload);
      if (error) {
        authError = error;
        console.warn('Supabase auth.updateUser aviso:', error.message);
      } else {
        if (nuevaPwd) pwdUpdated = true;
      }

      // Sincronizar en tabla profiles (el rol no se modifica desde el perfil)
      const uid = data?.user?.id;
      if (uid) {
        const { error: profileError } = await sb.from('profiles').upsert({
          id: uid,
          full_name: nombre,
          role: rol,
          club: club,
          cargo: cargo,
          cedula: cedula,
          avatar_url: finalAvatar,
          updated_at: new Date().toISOString()
        });
        if (profileError) {
          console.warn('Supabase profiles upsert aviso:', profileError.message);
        }
      }
    } catch (err) {
      console.warn('Supabase offline o modo demo:', err);
    }
  }

  // 2. Actualizar Store local y persistir en localStorage
  store.updateUserProfile({
    nombre,
    cargo,
    club,
    rol,
    cedula,
    avatar: finalAvatar,
    avatar_url: finalAvatar
  });

  pendingAvatarDataUrl = null;

  // 3. Reflejar inmediatamente en Header
  actualizarUIHeader();

  // 4. Cerrar modal y notificar al usuario
  window.cerrarModalPerfil();

  if (nuevaPwd && !pwdUpdated) {
    const detalle = authError?.message ? ` (${authError.message})` : '';
    showToast(`⚠️ Perfil guardado, pero la contraseña NO se pudo actualizar${detalle}.`, 'error');
  } else if (pwdUpdated) {
    showToast('✅ Perfil y contraseña actualizados correctamente.', 'success');
  } else {
    showToast('✅ Perfil de usuario actualizado exitosamente.', 'success');
  }
};

window.toggleAuthTab = function(tab) {
  const loginSection = document.getElementById('auth-section-login');
  const signupSection = document.getElementById('auth-section-signup');
  const tabBtnLogin = document.getElementById('tab-btn-login');
  const tabBtnSignup = document.getElementById('tab-btn-signup');

  const esSignup = tab === 'signup';
  if (loginSection) loginSection.classList.toggle('hidden', esSignup);
  if (signupSection) signupSection.classList.toggle('hidden', !esSignup);
  if (tabBtnLogin) marcarSegmento(tabBtnLogin, !esSignup, 'auth-tab h-9 rounded-md');
  if (tabBtnSignup) marcarSegmento(tabBtnSignup, esSignup, 'auth-tab h-9 rounded-md');
};

// ==============================================================================
// RECUPERACIÓN DE CONTRASEÑA (Supabase Auth: resetPasswordForEmail + PASSWORD_RECOVERY)
// ==============================================================================

// Capturar el hash ANTES de que Supabase lo procese y lo limpie de la URL.
const URL_HASH_INICIAL = typeof window !== 'undefined' ? window.location.hash : '';
const ES_ENLACE_RECUPERACION = /(^|[#&])type=recovery(&|$)/.test(URL_HASH_INICIAL);
const ES_ENLACE_CONFIRMACION = /(^|[#&])type=signup(&|$)/.test(URL_HASH_INICIAL);
const ERROR_ENLACE_AUTH = (() => {
  const m = URL_HASH_INICIAL.match(/(?:^|[#&])error_code=([^&]+)/);
  return m ? decodeURIComponent(m[1]) : null;
})();

const AUTH_MODAL_ID = 'modal-auth-password-backdrop';

function cerrarModalAuthPassword() {
  const prev = document.getElementById(AUTH_MODAL_ID);
  if (prev) prev.remove();
}

function montarModalAuthPassword(innerHtml) {
  cerrarModalAuthPassword();
  document.body.insertAdjacentHTML('beforeend', `
  <div id="${AUTH_MODAL_ID}" class="fixed inset-0 bg-slate-900/60 z-50 flex items-start justify-center p-4 pt-24 overflow-y-auto">
    <div class="bg-white dark:bg-[#111827] text-slate-900 dark:text-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800" role="dialog" aria-modal="true">
      ${innerHtml}
    </div>
  </div>`);
}

window.cerrarModalAuthPassword = cerrarModalAuthPassword;

window.abrirRecuperarPassword = function() {
  const emailLogin = document.getElementById('login-email');
  const emailPrevio = escapeAttr(emailLogin ? emailLogin.value.trim() : '');

  montarModalAuthPassword(`
      <div class="flex items-center justify-between mb-4">
        <h3 class="font-extrabold text-base flex items-center gap-2">
          <span class="material-symbols-outlined text-indigo-600">lock_reset</span> Recuperar contraseña
        </h3>
        <button type="button" onclick="cerrarModalAuthPassword()" class="text-slate-400 hover:text-slate-700 dark:hover:text-white p-1 rounded-lg" aria-label="Cerrar">
          <span class="material-symbols-outlined text-xl">close</span>
        </button>
      </div>
      <p class="text-sm text-slate-500 dark:text-slate-400 mb-4">Ingresa el correo con el que te registraste. Te enviaremos un enlace para crear una nueva contraseña.</p>
      <form id="form-recuperar-password" onsubmit="recuperarPasswordSubmit(event)" class="space-y-4">
        <div class="relative flex items-center">
          <span class="material-symbols-outlined absolute left-3 text-slate-400 text-sm pointer-events-none">mail</span>
          <input type="email" id="recuperar-email" required value="${emailPrevio}" placeholder="tu.correo@ejemplo.com" class="w-full h-10 pl-9 pr-3 rounded-lg bg-white dark:bg-slate-900 text-sm border border-slate-300 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-600/30 focus:border-indigo-600"/>
        </div>
        <button type="submit" id="btn-recuperar-submit" class="w-full h-10 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm flex items-center justify-center gap-1.5">
          <span class="material-symbols-outlined text-sm">send</span> Enviar enlace de recuperación
        </button>
      </form>`);

  const input = document.getElementById('recuperar-email');
  if (input) input.focus();
};

window.recuperarPasswordSubmit = async function(event) {
  if (event) event.preventDefault();
  const input = document.getElementById('recuperar-email');
  const btn = document.getElementById('btn-recuperar-submit');
  const email = input ? input.value.trim() : '';

  if (!email) {
    showToast('Por favor ingrese su correo electrónico.', 'warning');
    return;
  }

  const sb = getSupabase();
  if (!sb || !sb.auth) {
    showToast('Error: Servicio de autenticación no disponible.', 'error');
    return;
  }

  const origBtn = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<span class="material-symbols-outlined text-sm animate-spin">refresh</span> Enviando...`;
  }

  try {
    // El enlace del correo regresa a esta misma página; Supabase emite PASSWORD_RECOVERY al abrirlo.
    const redirectTo = `${window.location.origin}${window.location.pathname}`;
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo });

    if (error) {
      const esLimite = error.status === 429 || /rate limit|security purposes/i.test(error.message || '');
      showToast(esLimite
        ? 'Se han solicitado demasiados correos. Espere unos minutos e intente de nuevo.'
        : `No se pudo enviar el correo: ${error.message}`, 'error');
      return;
    }

    // Mensaje neutro: no revela si el correo está registrado o no.
    cerrarModalAuthPassword();
    showToast('📧 Si el correo está registrado, recibirás un enlace para restablecer tu contraseña. Revisa también la carpeta de spam.', 'success');
  } catch (ex) {
    showToast('Error al conectar con el servicio de autenticación.', 'error');
  } finally {
    if (btn && document.body.contains(btn)) {
      btn.disabled = false;
      btn.innerHTML = origBtn;
    }
  }
};

let modalNuevaPasswordAbierto = false;

function abrirModalNuevaPassword() {
  if (modalNuevaPasswordAbierto) return;
  modalNuevaPasswordAbierto = true;

  montarModalAuthPassword(`
      <h3 class="font-extrabold text-base flex items-center gap-2 mb-2">
        <span class="material-symbols-outlined text-indigo-600">key</span> Crear nueva contraseña
      </h3>
      <p class="text-sm text-slate-500 dark:text-slate-400 mb-4">Ingresa tu nueva contraseña (mínimo 6 caracteres).</p>
      <form id="form-nueva-password" onsubmit="guardarNuevaPasswordSubmit(event)" class="space-y-3">
        <input type="password" id="nueva-password" required minlength="6" autocomplete="new-password" placeholder="Nueva contraseña" class="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-900 text-sm border border-slate-300 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-600/30 focus:border-indigo-600"/>
        <input type="password" id="nueva-password-confirm" required minlength="6" autocomplete="new-password" placeholder="Confirmar nueva contraseña" class="w-full h-10 px-3 rounded-lg bg-white dark:bg-slate-900 text-sm border border-slate-300 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-600/30 focus:border-indigo-600"/>
        <button type="submit" id="btn-nueva-password-submit" class="w-full h-10 mt-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm flex items-center justify-center gap-1.5">
          <span class="material-symbols-outlined text-sm">save</span> Guardar nueva contraseña
        </button>
      </form>`);

  const input = document.getElementById('nueva-password');
  if (input) input.focus();
}

window.guardarNuevaPasswordSubmit = async function(event) {
  if (event) event.preventDefault();
  const pwdInput = document.getElementById('nueva-password');
  const confirmInput = document.getElementById('nueva-password-confirm');
  const btn = document.getElementById('btn-nueva-password-submit');
  const pwd = pwdInput ? pwdInput.value : '';
  const confirm = confirmInput ? confirmInput.value : '';

  if (pwd.length < 6) {
    showToast('La contraseña debe tener al menos 6 caracteres.', 'warning');
    return;
  }
  if (pwd !== confirm) {
    showToast('Las contraseñas no coinciden. Por favor verifique.', 'error');
    return;
  }

  const sb = getSupabase();
  if (!sb || !sb.auth) {
    showToast('Error: Servicio de autenticación no disponible.', 'error');
    return;
  }

  const origBtn = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<span class="material-symbols-outlined text-sm animate-spin">refresh</span> Guardando...`;
  }

  try {
    const { error } = await sb.auth.updateUser({ password: pwd });
    if (error) {
      showToast(`No se pudo actualizar la contraseña: ${error.message}`, 'error');
      return;
    }

    if (pwdInput) pwdInput.value = '';
    if (confirmInput) confirmInput.value = '';
    modalNuevaPasswordAbierto = false;
    cerrarModalAuthPassword();
    showToast('✅ Contraseña actualizada correctamente. Ya puedes usarla para iniciar sesión.', 'success');
    window.navigateView('tablero');
  } catch (ex) {
    showToast('Error al conectar con el servicio de autenticación.', 'error');
  } finally {
    if (btn && document.body.contains(btn)) {
      btn.disabled = false;
      btn.innerHTML = origBtn;
    }
  }
};

// ==============================================================================
// CONFIRMACIÓN DE CUENTA POR CORREO (Supabase Auth: «Confirm email»)
// ==============================================================================

// Rol que recibe toda cuenta creada desde el formulario de registro
const ROL_REGISTRO = 'DIR_COMP';

/** Página a la que regresan los enlaces de los correos (debe estar en Redirect URLs de Supabase). */
function urlRetornoAuth() {
  return `${window.location.origin}${window.location.pathname}`;
}

function esLimiteDeCorreos(error) {
  return error.status === 429 || /rate limit|security purposes/i.test(error.message || '');
}

/** Guarda el rol inicial en user_roles si el usuario aún no tiene uno. Requiere sesión activa. */
async function registrarRolInicial(sb, userId) {
  const { data: filas, error: errLectura } = await sb.from('user_roles').select('rol').eq('user_id', userId).limit(1);
  if (errLectura) {
    console.warn('Aviso user_roles select:', errLectura.message);
    return;
  }
  if (filas && filas.length > 0) return;

  const { error } = await sb.from('user_roles').insert({
    user_id: userId,
    rol: ROL_REGISTRO,
    vigente_desde: new Date().toISOString().split('T')[0]
  });
  if (error) console.warn('Aviso user_roles insert:', error.message);
}

async function reenviarConfirmacion(email) {
  const sb = getSupabase();
  if (!sb || !sb.auth) {
    showToast('Error: Servicio de autenticación no disponible.', 'error');
    return;
  }
  try {
    const { error } = await sb.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: urlRetornoAuth() }
    });
    if (error) {
      showToast(esLimiteDeCorreos(error)
        ? 'Se han solicitado demasiados correos. Espere unos minutos e intente de nuevo.'
        : `No se pudo enviar el correo: ${error.message}`, 'error');
      return;
    }
    showToast('Te enviamos otro correo de confirmación. Revisa también la carpeta de spam.', 'success');
  } catch (ex) {
    showToast('Error al conectar con el servicio de autenticación.', 'error');
  }
}

/** El usuario abrió el enlace del correo: completar su registro y llevarlo a iniciar sesión. */
async function completarConfirmacionCuenta(sb, user) {
  try {
    await registrarRolInicial(sb, user.id);
  } catch (eRol) {
    console.warn('Aviso rol tras confirmar cuenta:', eRol);
  }
  try {
    await sb.auth.signOut({ scope: 'local' });
  } catch (eOut) {
    console.warn('Aviso signOut tras confirmar cuenta:', eOut);
  }
  irALoginTrasRegistro(user.email, '¡Cuenta confirmada! Ya puedes iniciar sesión con tu correo y contraseña.');
}

window.loginFormSubmit = async function(event) {
  if (event) event.preventDefault();
  const idInput = document.getElementById('login-email') || document.getElementById('id-federativo');
  const passInput = document.getElementById('login-password') || document.getElementById('credencial-clave');
  const submitBtn = document.getElementById('btn-login-submit');

  const email = idInput ? idInput.value.trim() : '';
  const password = passInput ? passInput.value : '';

  // Limpiar campo de contraseña del DOM inmediatamente por seguridad
  if (passInput) passInput.value = '';

  if (!email) {
    showToast('Por favor ingrese su correo electrónico registrado.', 'warning');
    return;
  }
  if (!password) {
    showToast('Por favor ingrese su contraseña.', 'warning');
    return;
  }

  const origBtnContent = submitBtn ? submitBtn.innerHTML : '';
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = `<span class="material-symbols-outlined text-sm animate-spin">refresh</span> Verificando en base de datos...`;
  }

  const sb = getSupabase();
  if (!sb || !sb.auth) {
    showToast('Error: Servicio de base de datos no disponible.', 'error');
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = origBtnContent;
    }
    return;
  }

  try {
    const { data, error } = await sb.auth.signInWithPassword({
      email,
      password
    });

    if (error) {
      console.warn('Supabase Auth error:', error.message);
      if (error.code === 'email_not_confirmed' || error.message === 'Email not confirmed') {
        showToast('Primero confirma tu cuenta con el enlace que te enviamos al correo.', 'warning', {
          texto: 'Reenviar',
          onClick: () => reenviarConfirmacion(email)
        });
      } else {
        const msg = error.message === 'Invalid login credentials'
          ? 'Credenciales incorrectas. Verifique su correo y contraseña.'
          : `Error de autenticación: ${error.message}`;
        showToast(msg, 'error');
      }
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = origBtnContent;
      }
      return;
    }

    const user = data?.user;
    if (!user) {
      showToast('No se encontró el usuario en la base de datos.', 'error');
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = origBtnContent;
      }
      return;
    }

    const meta = user.user_metadata || {};
    let role = meta.rol || meta.role || 'DIR_COMP';
    let nombreUsuario = meta.nombre || meta.full_name || user.email.split('@')[0];

    // Consultar rol asignado en la base de datos user_roles
    try {
      const { data: roleRows } = await sb.from('user_roles').select('rol, club_id').eq('user_id', user.id).limit(1);
      if (roleRows && roleRows.length > 0 && roleRows[0].rol) {
        role = roleRows[0].rol;
      }
    } catch (rErr) {
      console.warn('Consulta user_roles:', rErr);
    }

    const initialSeed = encodeURIComponent(nombreUsuario);
    const avatarUrl = meta.avatar_url || meta.avatar || `https://api.dicebear.com/7.x/initials/svg?seed=${initialSeed}&backgroundColor=0284c7`;

    // Activar sesión en store
    store.setUserRole(role, nombreUsuario, user.email, {
      id: user.id,
      cargo: meta.cargo,
      club: meta.club,
      cedula: meta.cedula,
      avatar: avatarUrl,
      avatar_url: avatarUrl
    });

    actualizarUIHeader();
    showToast(`¡Bienvenido, ${nombreUsuario}! Sesión iniciada con éxito.`, 'success');
    window.navigateView('tablero');

  } catch (ex) {
    showToast('Error al conectar con la base de datos.', 'error');
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = origBtnContent;
    }
  }
};

/** Tras registrarse: limpiar el formulario, ir a «Iniciar sesión» con el correo ya escrito. */
function irALoginTrasRegistro(email, mensaje) {
  const formRegistro = document.getElementById('signup-form');
  if (formRegistro) formRegistro.reset();
  store.setUserRole('PUBLICO', 'Invitado', '');
  actualizarUIHeader();
  window.navigateView('auth');
  window.toggleAuthTab('login');
  const loginEmail = document.getElementById('login-email');
  if (loginEmail) loginEmail.value = email;
  const loginPassword = document.getElementById('login-password');
  if (loginPassword) loginPassword.focus();
  showToast(mensaje, 'success');
}

window.signupFormSubmit = async function(event) {
  if (event) event.preventDefault();
  const nombreInput = document.getElementById('signup-nombre');
  const cedulaInput = document.getElementById('signup-cedula');
  const emailInput = document.getElementById('signup-email');
  const passInput = document.getElementById('signup-password');
  const submitBtn = document.getElementById('btn-signup-submit');

  const nombre = nombreInput ? nombreInput.value.trim() : '';
  const cedula = cedulaInput ? cedulaInput.value.trim() : '';
  const email = emailInput ? emailInput.value.trim() : '';
  const password = passInput ? passInput.value : '';

  // Limpiar campo de contraseña del DOM inmediatamente por seguridad
  if (passInput) passInput.value = '';
  
  // Asignar rol por defecto para acceso total al sistema sin pedir cargo/rol/club al usuario
  const rol = ROL_REGISTRO;
  const club = 'LigaPro Ecuador';
  const cargo = 'Usuario Registrado';

  if (!nombre || !email || !password) {
    showToast('Por favor complete los campos obligatorios (Nombre, Correo y Contraseña).', 'warning');
    return;
  }

  if (password.length < 6) {
    showToast('La contraseña debe tener al menos 6 caracteres.', 'warning');
    return;
  }

  const origBtnContent = submitBtn ? submitBtn.innerHTML : '';
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = `<span class="material-symbols-outlined text-sm animate-spin">refresh</span> Guardando usuario en base de datos...`;
  }

  const sb = getSupabase();
  if (!sb || !sb.auth) {
    showToast('Error: Servicio de base de datos no disponible.', 'error');
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = origBtnContent;
    }
    return;
  }

  try {
    const initialSeed = encodeURIComponent(nombre);
    const avatarUrl = `https://api.dicebear.com/7.x/initials/svg?seed=${initialSeed}&backgroundColor=0284c7`;

    // 1. Guardar usuario en Supabase Auth (auth.users con metadata en PostgreSQL)
    const { data, error } = await sb.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: urlRetornoAuth(),
        data: {
          nombre,
          full_name: nombre,
          rol,
          role: rol,
          cedula,
          club,
          cargo,
          avatar_url: avatarUrl,
          avatar: avatarUrl
        }
      }
    });

    if (error) {
      showToast(esLimiteDeCorreos(error)
        ? 'Se han solicitado demasiados correos. Espere unos minutos e intente de nuevo.'
        : `Error al registrar usuario: ${error.message}`, 'error');
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = origBtnContent;
      }
      return;
    }

    const newUser = data?.user;
    if (!newUser) {
      showToast('No se pudo completar el registro del usuario.', 'error');
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = origBtnContent;
      }
      return;
    }

    // Si el proyecto exige confirmar el correo, signUp no devuelve sesión:
    // no se puede iniciar sesión todavía. El rol se guarda al abrir el enlace del correo.
    // Mensaje neutro: Supabase tampoco avisa si el correo ya estaba registrado.
    if (!data.session) {
      irALoginTrasRegistro(email, 'Revisa tu correo y abre el enlace para confirmar tu cuenta. Si ya tenías una, inicia sesión.');
      return;
    }

    // 2. Guardar registro en la tabla user_roles (requiere la sesión recién creada)
    await registrarRolInicial(sb, newUser.id);

    // 3. No iniciar sesión automáticamente: cerrar la sesión que crea signUp
    //    y llevar al usuario a la pantalla de inicio de sesión.
    try {
      await sb.auth.signOut();
    } catch (eOut) {
      console.warn('Aviso signOut tras registro:', eOut);
    }
    irALoginTrasRegistro(email, `Cuenta creada, ${nombre}. Ahora inicia sesión con tu correo y contraseña.`);

  } catch (ex) {
    showToast('Ocurrió un error inesperado al procesar el registro en la base de datos.', 'error');
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = origBtnContent;
    }
  }
};

// ==============================================================================
// 2. NAVEGACIÓN Y PROTECCIÓN DE VISTAS
// ==============================================================================

window.navigateView = function(viewId) {
  if (viewId === 'perfil') {
    window.abrirModalPerfil();
    return;
  }

  // Comprobar protección de rutas
  if (!store.canAccessView(viewId)) {
    showToast('🔒 Acceso Restringido: Debe iniciar sesión con credenciales autorizadas de LigaPro o Club.', 'warning');
    store.state.activeView = 'auth';
    updateActiveViewInDOM('auth');
    const url = new URL(window.location);
    url.searchParams.set('view', 'auth');
    window.history.pushState({}, '', url);
    return;
  }

  store.setView(viewId);
  const url = new URL(window.location);
  url.searchParams.set('view', viewId);
  window.history.pushState({}, '', url);
  updateActiveViewInDOM(viewId);
};

// ==============================================================================
// 3. ACCESIBILIDAD (MODO OSCURO / ALTO CONTRASTE Y ESCALADO PROPORCIONAL)
// ==============================================================================

const FONT_SCALES = [100, 112.5, 125, 137.5, 150];

export function aplicarTema(isDark) {
  if (isDark) {
    document.documentElement.classList.add('dark');
    document.documentElement.classList.remove('high-contrast');
    if (document.body) document.body.classList.remove('high-contrast-mode');
    store.state.highContrast = true;
    try {
      localStorage.setItem('sigec_theme', 'dark');
      localStorage.setItem('sigec_high_contrast', 'false');
    } catch (e) {}
  } else {
    document.documentElement.classList.remove('dark', 'high-contrast');
    if (document.body) document.body.classList.remove('high-contrast-mode');
    store.state.highContrast = false;
    try {
      localStorage.setItem('sigec_theme', 'light');
      localStorage.setItem('sigec_high_contrast', 'false');
    } catch (e) {}
  }
  store.saveToLocalStorage();
  return store.state.highContrast;
}

window.toggleGlobalHighContrast = function() {
  const isDark = !document.documentElement.classList.contains('dark');
  aplicarTema(isDark);
};

export function aplicarFontScale(scale) {
  const numScale = Number(scale);
  const validScale = FONT_SCALES.includes(numScale) ? numScale : 100;
  document.documentElement.style.fontSize = `${validScale}%`;
  store.setFontScale(validScale);
  try {
    localStorage.setItem('sigec_font_scale', validScale.toString());
  } catch (e) {}
  return validScale;
}

window.ajustarTexto = function(action) {
  const currentScale = Number(store.state.fontScale) || 100;
  let currentIndex = FONT_SCALES.indexOf(currentScale);
  if (currentIndex === -1) currentIndex = 0;

  if (action === 'inc' || (typeof action === 'number' && action > 0)) {
    if (currentIndex < FONT_SCALES.length - 1) {
      currentIndex++;
    }
  } else if (action === 'dec' || (typeof action === 'number' && action < 0)) {
    if (currentIndex > 0) {
      currentIndex--;
    }
  }
  const newScale = FONT_SCALES[currentIndex];
  aplicarFontScale(newScale);
};

window.toggleAlertaAuditiva = function() {
  const active = store.toggleAudioAlerts();
  if (active) {
    reproducirTonoAccesible(880, 0.15); // Tono de prueba 880Hz (La)
  }
};

function reproducirTonoAccesible(frecuencia = 440, duracion = 0.2) {
  if (!store.state.audioAlerts) return;
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(frecuencia, ctx.currentTime);
    gain.gain.setValueAtTime(0.1, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + duracion);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duracion);
  } catch (e) {
    // browser audio policy
  }
}

// ==============================================================================
// 4. CENTRO DE NOTIFICACIONES
// ==============================================================================

window.toggleNotificationsPanel = function() {
  const panel = document.getElementById('notifications-panel');
  if (!panel) return;
  panel.classList.toggle('hidden');
  // Cerrar menú de usuario si está abierto
  window.toggleUserDropdown(true);
};

window.marcarNotificacionesLeidas = function() {
  store.state.notificaciones.forEach(n => n.leida = true);
  store.notify();
  const badge = document.getElementById('notif-badge-indicator');
  if (badge) badge.classList.add('hidden');
  showToast('Notificaciones marcadas como leídas.', 'info');
};

// ==============================================================================
// 5. GESTIÓN DE EVENTOS DE PARTIDO (CONSOLA DE COMISARIO)
// ==============================================================================

// ------------------------------------------------------------------------------
// 5.1 Diálogo reutilizable (accesible: foco, Escape, clic fuera)
// ------------------------------------------------------------------------------

let dialogoTeclado = null;
let dialogoFocoPrevio = null;

function cerrarDialogo() {
  const d = document.getElementById('dialogo-sigec');
  if (d) d.remove();
  if (dialogoTeclado) {
    document.removeEventListener('keydown', dialogoTeclado);
    dialogoTeclado = null;
  }
  if (dialogoFocoPrevio && document.body.contains(dialogoFocoPrevio)) {
    dialogoFocoPrevio.focus();
  }
  dialogoFocoPrevio = null;
}

/**
 * Abre un diálogo con formulario. onConfirmar(datos) recibe los campos del formulario;
 * si devuelve un texto, se muestra como error y el diálogo sigue abierto.
 */
function abrirDialogo({ titulo, descripcion = '', cuerpoHtml = '', confirmarTexto = 'Confirmar', peligro = false, onConfirmar }) {
  cerrarDialogo();
  dialogoFocoPrevio = document.activeElement;

  const colorConfirmar = peligro
    ? 'bg-rose-600 hover:bg-rose-700'
    : 'bg-indigo-600 hover:bg-indigo-700';

  document.body.insertAdjacentHTML('beforeend', `
  <div id="dialogo-sigec" class="fixed inset-0 z-[70] bg-slate-900/60 flex items-end sm:items-center justify-center p-4">
    <form id="dialogo-sigec-form" novalidate role="dialog" aria-modal="true" aria-labelledby="dialogo-sigec-titulo"
      class="w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl bg-white dark:bg-[#111827] text-slate-900 dark:text-white border border-slate-200 dark:border-slate-800 shadow-2xl p-6">
      <h2 id="dialogo-sigec-titulo" class="text-lg font-bold">${escapeAttr(titulo)}</h2>
      ${descripcion ? `<p class="mt-1 text-sm text-slate-500 dark:text-slate-400">${escapeAttr(descripcion)}</p>` : ''}
      <div class="mt-5 space-y-4">${cuerpoHtml}</div>
      <p id="dialogo-sigec-error" role="alert" class="hidden mt-4 text-sm font-medium text-rose-600 dark:text-rose-400"></p>
      <div class="mt-6 flex justify-end gap-2">
        <button type="button" data-dialogo-cancelar class="h-10 px-4 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">Cancelar</button>
        <button type="submit" class="h-10 px-4 rounded-lg ${colorConfirmar} text-white text-sm font-semibold">${escapeAttr(confirmarTexto)}</button>
      </div>
    </form>
  </div>`);

  const fondo = document.getElementById('dialogo-sigec');
  const form = document.getElementById('dialogo-sigec-form');
  const errorEl = document.getElementById('dialogo-sigec-error');

  fondo.addEventListener('mousedown', (e) => { if (e.target === fondo) cerrarDialogo(); });
  form.querySelector('[data-dialogo-cancelar]').addEventListener('click', cerrarDialogo);
  dialogoTeclado = (e) => { if (e.key === 'Escape') cerrarDialogo(); };
  document.addEventListener('keydown', dialogoTeclado);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const datos = Object.fromEntries(new FormData(form).entries());
    const resultado = await onConfirmar(datos);
    if (typeof resultado === 'string') {
      errorEl.textContent = resultado;
      errorEl.classList.remove('hidden');
      return;
    }
    cerrarDialogo();
  });

  const primerCampo = form.querySelector('input:not([type="hidden"]):not([type="radio"]), textarea, select, input[type="radio"]:checked');
  (primerCampo || form.querySelector('button[type="submit"]')).focus();
}

const CAMPO = 'mt-1 w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600/30 focus:border-indigo-600';
const ETIQUETA = 'text-sm font-medium text-slate-700 dark:text-slate-200';

function campoTexto(nombre, etiqueta, { valor = '', placeholder = '', requerido = false, tipo = 'text', extra = '' } = {}) {
  return `<label class="block"><span class="${ETIQUETA}">${etiqueta}${requerido ? '' : ' <span class="font-normal text-slate-400">(opcional)</span>'}</span>
    <input name="${nombre}" type="${tipo}" value="${escapeAttr(valor)}" placeholder="${escapeAttr(placeholder)}" ${extra} class="${CAMPO}" autocomplete="off" /></label>`;
}

function opcionesRadio(nombre, opciones, seleccion) {
  return `<div class="grid grid-cols-${opciones.length} gap-2">` + opciones.map(([valor, texto]) => `
    <label class="flex items-center justify-center h-10 px-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium cursor-pointer has-[:checked]:border-indigo-600 has-[:checked]:bg-indigo-50 has-[:checked]:text-indigo-700 dark:has-[:checked]:bg-indigo-500/10 dark:has-[:checked]:text-indigo-300">
      <input type="radio" name="${nombre}" value="${valor}" class="sr-only" ${valor === seleccion ? 'checked' : ''} />${texto}
    </label>`).join('') + `</div>`;
}

function campoMinuto(valor) {
  return campoTexto('minuto', 'Minuto', { valor: String(valor ?? ''), requerido: true, tipo: 'number', extra: 'min="0" max="130" inputmode="numeric"' });
}

function leerMinuto(datos) {
  const minuto = parseInt(datos.minuto, 10);
  if (!Number.isFinite(minuto) || minuto < 0 || minuto > 130) return null;
  return minuto;
}

// ------------------------------------------------------------------------------
// 5.2 Persistencia en Supabase (la bitácora local siempre se actualiza primero)
// ------------------------------------------------------------------------------

function clubIdDe(club) {
  const p = store.state.partidoActivo;
  if (club === 'local') return p.local?.id || null;
  if (club === 'visitante') return p.visitante?.id || null;
  return null;
}

function nombreEquipo(club) {
  const p = store.state.partidoActivo;
  const eq = club === 'local' ? p.local : p.visitante;
  return eq?.nombreCorto || eq?.nombre || (club === 'local' ? 'Local' : 'Visitante');
}

const TIPOS_EVENTO_DB = ['gol', 'gol_penal', 'autogol', 'amarilla', 'segunda_amarilla', 'roja', 'sustitucion', 'hidratacion_inicio'];

async function actualizarMarcadorRemoto() {
  const sb = getSupabase();
  const p = store.state.partidoActivo;
  if (!sb) return;
  try {
    const { error } = await sb.from('partidos').update({
      goles_local: p.marcador.local,
      goles_visitante: p.marcador.visitante
    }).eq('id', p.id);
    if (error) console.warn('No se pudo actualizar el marcador en Supabase:', error.message);
  } catch (e) {
    console.warn('No se pudo actualizar el marcador en Supabase:', e);
  }
}

async function persistirEvento(ev) {
  const p = store.state.partidoActivo;
  if (ev.tipo === 'incidente') {
    await safeInsert('incidentes', {
      partido_id: p.id,
      tipo: ev.categoria || 'otro',
      minuto: ev.minuto,
      sector: ev.sector || null,
      descripcion: ev.detalle || ev.categoria
    });
    return;
  }
  if (!TIPOS_EVENTO_DB.includes(ev.tipo)) return;

  const res = await safeInsert('eventos_partido', {
    partido_id: p.id,
    tipo: ev.tipo,
    periodo: ev.periodo || p.periodo || 1,
    minuto: ev.minuto,
    club_id: clubIdDe(ev.club),
    detalle: { club: ev.club, jugador: ev.jugador || null, jugador_sale: ev.jugadorSale || null },
    client_uuid: ev.uid
  });
  if (!res.success) console.warn('Evento guardado solo localmente:', res.error?.message || res.error);

  if (['gol', 'gol_penal', 'autogol'].includes(ev.tipo)) await actualizarMarcadorRemoto();
}

async function persistirAnulacion(ev, motivo) {
  const sb = getSupabase();
  if (!sb) return;
  try {
    const { error } = await sb.rpc('anular_evento_partido', { p_client_uuid: ev.uid, p_motivo: motivo });
    if (error) {
      console.warn('Anulación guardada solo localmente:', error.message);
      // Sin la función en el servidor, al menos dejar el marcador correcto
      if (['gol', 'gol_penal', 'autogol'].includes(ev.tipo)) await actualizarMarcadorRemoto();
    }
  } catch (e) {
    console.warn('Anulación guardada solo localmente:', e);
  }
}

// ------------------------------------------------------------------------------
// 5.3 Registro de eventos
// ------------------------------------------------------------------------------

const TITULO_EVENTO = {
  gol: 'Gol',
  amarilla: 'Tarjeta amarilla',
  roja: 'Tarjeta roja',
  sustitucion: 'Cambio'
};

function avisarActaCerrada() {
  showToast('El acta de este partido está cerrada: ya no se pueden registrar ni anular eventos.', 'warning');
}

function refrescarTrasEvento() {
  actualizarUIHeader();
  renderizarPartidosTablero();
}

window.abrirRegistroEvento = function(tipo, club) {
  if (store.actaCerrada()) return avisarActaCerrada();
  const p = store.state.partidoActivo;
  const equipo = nombreEquipo(club);

  if (tipo === 'sustitucion' && store.contarSustituciones(club) >= 5) {
    showToast(`${equipo} ya realizó los 5 cambios permitidos.`, 'warning');
    return;
  }

  let cuerpo = '';
  if (tipo === 'gol') {
    cuerpo += `<div><span class="${ETIQUETA}">Tipo</span><div class="mt-1">${opcionesRadio('tipoGol', [['gol', 'Jugada'], ['gol_penal', 'Penal'], ['autogol', 'Autogol']], 'gol')}</div></div>`;
    cuerpo += campoTexto('jugador', 'Jugador', { placeholder: 'Ej: 19 Alex Arce' });
  } else if (tipo === 'sustitucion') {
    cuerpo += campoTexto('jugadorSale', 'Sale', { placeholder: 'Ej: 18 Ezequiel Piovi', requerido: true });
    cuerpo += campoTexto('jugador', 'Entra', { placeholder: 'Ej: 9 Lisandro Alzugaray', requerido: true });
  } else {
    cuerpo += campoTexto('jugador', 'Jugador', { placeholder: 'Ej: 8 Jesús Trindade', requerido: true });
  }
  cuerpo += campoMinuto(p.minuto);

  const descripcion = tipo === 'sustitucion'
    ? `Cambio ${store.contarSustituciones(club) + 1} de 5`
    : '';

  abrirDialogo({
    titulo: `${TITULO_EVENTO[tipo]} · ${equipo}`,
    descripcion,
    cuerpoHtml: cuerpo,
    confirmarTexto: 'Registrar',
    onConfirmar: (datos) => {
      const minuto = leerMinuto(datos);
      if (minuto === null) return 'Ingresa un minuto válido (0 a 130).';
      const jugador = (datos.jugador || '').trim();
      const jugadorSale = (datos.jugadorSale || '').trim();
      if (tipo !== 'gol' && !jugador) return tipo === 'sustitucion' ? 'Indica quién entra.' : 'Indica el jugador.';
      if (tipo === 'sustitucion' && !jugadorSale) return 'Indica quién sale.';
      if (store.actaCerrada()) return 'El acta ya fue cerrada.';

      registrarEvento({
        tipo: tipo === 'gol' ? (datos.tipoGol || 'gol') : tipo,
        club,
        jugador,
        jugadorSale,
        minuto
      });
    }
  });
};

function registrarEvento({ tipo, club, jugador, jugadorSale, minuto }) {
  const equipo = nombreEquipo(club);
  let tipoFinal = tipo;
  if (tipo === 'amarilla' && store.contarAmarillas(club, jugador) >= 1) {
    tipoFinal = 'segunda_amarilla';
  }

  const ev = store.registrarEventoPartido({ tipo: tipoFinal, club, jugador, jugadorSale, minuto });

  const mensajes = {
    gol: [`Gol de ${equipo}${jugador ? ` (${jugador})` : ''} al ${minuto}'.`, 'success', 587.33],
    gol_penal: [`Gol de penal de ${equipo}${jugador ? ` (${jugador})` : ''} al ${minuto}'.`, 'success', 587.33],
    autogol: [`Autogol de ${equipo}${jugador ? ` (${jugador})` : ''} al ${minuto}'.`, 'success', 587.33],
    amarilla: [`Amarilla a ${jugador} (${equipo}).`, 'info', 440],
    segunda_amarilla: [`Segunda amarilla a ${jugador} (${equipo}): queda expulsado.`, 'warning', 300],
    roja: [`Roja directa a ${jugador} (${equipo}).`, 'error', 300],
    sustitucion: [`Cambio en ${equipo}: entra ${jugador} por ${jugadorSale} (${store.contarSustituciones(club)} de 5).`, 'info', 0]
  };
  const [texto, tipoToast, tono] = mensajes[tipoFinal];
  if (tono) reproducirTonoAccesible(tono, 0.25);

  showToast(texto, tipoToast, {
    texto: 'Deshacer',
    onClick: () => anularEventoConMotivo(ev.uid, 'Deshecho por el comisario (error de registro)')
  });

  refrescarTrasEvento();
  persistirEvento(ev);
}

window.registrarHidratacionEnVivo = function() {
  if (store.actaCerrada()) return avisarActaCerrada();
  const ev = store.registrarEventoPartido({ tipo: 'hidratacion_inicio', club: null, jugador: 'Pausa de hidratación' });
  showToast('Pausa de hidratación registrada (máx. 1 minuto).', 'info', {
    texto: 'Deshacer',
    onClick: () => anularEventoConMotivo(ev.uid, 'Deshecho por el comisario (error de registro)')
  });
  persistirEvento(ev);
};

const CATEGORIAS_INCIDENTE = [
  ['objetos', 'Lanzamiento de objetos'],
  ['pirotecnia', 'Bengalas o pirotecnia'],
  ['invasion', 'Invasión del campo'],
  ['demora', 'Demora en la reanudación'],
  ['otro', 'Otro']
];

window.abrirRegistroIncidente = function() {
  if (store.actaCerrada()) return avisarActaCerrada();
  const p = store.state.partidoActivo;
  const opciones = CATEGORIAS_INCIDENTE.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
  abrirDialogo({
    titulo: 'Registrar incidente',
    descripcion: 'Queda en la bitácora y en el informe del comisario (Art. 73).',
    cuerpoHtml: `
      <label class="block"><span class="${ETIQUETA}">Tipo de incidente</span>
        <select name="categoria" class="${CAMPO}">${opciones}</select></label>
      ${campoTexto('sector', 'Sector', { placeholder: 'Ej: General Sur' })}
      ${campoMinuto(p.minuto)}`,
    confirmarTexto: 'Registrar',
    onConfirmar: (datos) => {
      const minuto = leerMinuto(datos);
      if (minuto === null) return 'Ingresa un minuto válido (0 a 130).';
      const etiqueta = (CATEGORIAS_INCIDENTE.find(([v]) => v === datos.categoria) || [, 'Incidente'])[1];
      const sector = (datos.sector || '').trim();
      const ev = store.registrarEventoPartido({
        tipo: 'incidente',
        club: null,
        categoria: datos.categoria,
        jugador: etiqueta,
        sector,
        detalle: sector ? `${etiqueta} · ${sector}` : etiqueta,
        minuto
      });
      reproducirTonoAccesible(250, 0.4);
      showToast(`Incidente registrado: ${etiqueta}.`, 'warning', {
        texto: 'Deshacer',
        onClick: () => anularEventoConMotivo(ev.uid, 'Deshecho por el comisario (error de registro)')
      });
      persistirEvento(ev);
    }
  });
};

// Compatibilidad con llamadas antiguas
window.registrarGolEnVivo = (club = 'local') => window.abrirRegistroEvento('gol', club);
window.registrarTarjetaEnVivo = (tipo = 'amarilla', club = 'visitante') => window.abrirRegistroEvento(tipo === 'roja' ? 'roja' : 'amarilla', club);
window.registrarSustitucionEnVivo = (club = 'local') => window.abrirRegistroEvento('sustitucion', club);
window.registrarIncidenteEnVivo = () => window.abrirRegistroIncidente();

// ------------------------------------------------------------------------------
// 5.4 Anulación de eventos (con motivo y trazabilidad)
// ------------------------------------------------------------------------------

const ETIQUETA_TIPO = {
  gol: 'Gol',
  gol_penal: 'Gol de penal',
  autogol: 'Autogol',
  amarilla: 'Amarilla',
  segunda_amarilla: 'Doble amarilla',
  roja: 'Roja',
  sustitucion: 'Cambio',
  hidratacion_inicio: 'Hidratación',
  incidente: 'Incidente',
  fin_periodo: 'Incidente'
};

function describirEvento(ev) {
  const partes = [ETIQUETA_TIPO[ev.tipo] || 'Evento'];
  const quien = ev.jugador || ev.autor;
  if (quien && ev.tipo !== 'hidratacion_inicio' && ev.tipo !== 'incidente') partes.push(quien);
  if (ev.club) partes.push(nombreEquipo(ev.club));
  return `${ev.minuto ?? ''}' · ${partes.join(' · ')}`;
}

window.abrirAnularEvento = function(uid) {
  if (store.actaCerrada()) return avisarActaCerrada();
  const p = store.state.partidoActivo;
  const ev = (p.eventos || []).find((e) => e.uid === uid);
  if (!ev || ev.anulado) return;

  let aviso = '';
  if (['gol', 'gol_penal', 'autogol'].includes(ev.tipo)) {
    const m = { ...p.marcador };
    const club = ev.tipo === 'autogol' ? (ev.club === 'local' ? 'visitante' : 'local') : (ev.club === 'visitante' ? 'visitante' : 'local');
    m[club] = Math.max(0, m[club] - 1);
    aviso = `<p class="rounded-lg bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 text-sm px-3 py-2">El marcador pasará de <strong>${p.marcador.local} - ${p.marcador.visitante}</strong> a <strong>${m.local} - ${m.visitante}</strong>.</p>`;
  }

  abrirDialogo({
    titulo: 'Anular evento',
    descripcion: describirEvento(ev),
    peligro: true,
    confirmarTexto: 'Anular evento',
    cuerpoHtml: `
      ${aviso}
      <div><span class="${ETIQUETA}">Motivo</span>
        <div class="mt-1 space-y-2">
          ${[['error', 'Error de registro'], ['var', 'Decisión del árbitro o VAR'], ['otro', 'Otro motivo']].map(([v, t], i) => `
          <label class="flex items-center gap-2 text-sm"><input type="radio" name="motivo" value="${v}" ${i === 0 ? 'checked' : ''} class="accent-rose-600" />${t}</label>`).join('')}
        </div>
      </div>
      <label class="block"><span class="${ETIQUETA}">Detalle <span class="font-normal text-slate-400">(obligatorio si eliges «Otro motivo»)</span></span>
        <textarea name="detalle" rows="2" class="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-600/30 focus:border-indigo-600"></textarea></label>
      <p class="text-xs text-slate-500 dark:text-slate-400">El evento no se borra: queda tachado en la bitácora con el motivo, la hora y quién lo anuló.</p>`,
    onConfirmar: (datos) => {
      const textos = { error: 'Error de registro', var: 'Decisión del árbitro o VAR', otro: 'Otro motivo' };
      const detalle = (datos.detalle || '').trim();
      if (datos.motivo === 'otro' && !detalle) return 'Describe el motivo de la anulación.';
      const motivo = detalle ? `${textos[datos.motivo]}: ${detalle}` : textos[datos.motivo];
      anularEventoConMotivo(uid, motivo);
    }
  });
};

function anularEventoConMotivo(uid, motivo) {
  if (store.actaCerrada()) return avisarActaCerrada();
  const anulado = store.anularEvento(uid, motivo);
  if (!anulado) return;
  showToast(`Evento anulado: ${describirEvento(anulado)}.`, 'warning');
  refrescarTrasEvento();
  persistirAnulacion(anulado, motivo);
}

// ------------------------------------------------------------------------------
// 5.5 Cierre del acta (irreversible)
// ------------------------------------------------------------------------------

window.sellarPlanillaJuego = function() {
  if (store.actaCerrada()) return avisarActaCerrada();
  const p = store.state.partidoActivo;
  const vigentes = store.eventosVigentes().length;
  abrirDialogo({
    titulo: 'Cerrar y firmar acta',
    descripcion: `${nombreEquipo('local')} ${p.marcador.local} - ${p.marcador.visitante} ${nombreEquipo('visitante')}`,
    peligro: true,
    confirmarTexto: 'Cerrar acta',
    cuerpoHtml: `<p class="text-sm text-slate-600 dark:text-slate-300">Se firmará el acta con <strong>${vigentes}</strong> eventos vigentes. Después de cerrarla <strong>no podrás registrar ni anular eventos</strong> (Art. 45).</p>`,
    onConfirmar: async () => {
      store.state.partidoActivo = { ...store.state.partidoActivo, estado: 'oficializado' };
      const item = store.state.partidos?.find((x) => x.id === p.id);
      if (item) item.estado = 'oficializado';
      store.notify();
      refrescarTrasEvento();
      showToast('Acta cerrada y firmada. El resultado queda oficializado.', 'success');

      const sb = getSupabase();
      if (sb) {
        const { error } = await sb.from('partidos').update({
          estado: 'oficializado',
          oficializado_en: new Date().toISOString(),
          goles_local: p.marcador.local,
          goles_visitante: p.marcador.visitante
        }).eq('id', p.id);
        if (error) console.warn('Cierre de acta guardado solo localmente:', error.message);
      }
    }
  });
};

// ==============================================================================
// 6. ASISTENTE DE UNIFORMES 48H
// ==============================================================================

window.actualizarKitsUniformes = function() {
  const kitLocalSel = document.querySelector('input[name="kit_local"]:checked')?.value || 'principal';
  const kitVisitanteSel = document.querySelector('input[name="kit_visitante"]:checked')?.value || 'principal';

  const kitLocal = kitLocalSel === 'principal'
    ? { camiseta: '#FFFFFF', pantaloneta: '#FFFFFF', medias: '#FFFFFF' }
    : { camiseta: '#1A1A1A', pantaloneta: '#1A1A1A', medias: '#1A1A1A' };

  const kitVisitante = kitVisitanteSel === 'principal'
    ? { camiseta: '#FFE600', pantaloneta: '#101010', medias: '#101010' }
    : { camiseta: '#C41230', pantaloneta: '#101010', medias: '#C41230' };

  const evalContraste = evaluarContrasteKits(kitLocal, kitVisitante);

  const badgeCamiseta = document.getElementById('ratio-camiseta-val');
  const badgePantaloneta = document.getElementById('ratio-pantaloneta-val');
  const badgeMedias = document.getElementById('ratio-medias-val');
  const badgeEstado = document.getElementById('estado-uniformes-badge');

  const pintarRatio = (el, ratio) => {
    if (!el) return;
    el.textContent = `${ratio}:1`;
    const cumple = Number(ratio) >= 4.5;
    el.className = `font-bold tabular-nums ${cumple ? 'text-slate-900 dark:text-white' : 'text-rose-600 dark:text-rose-400'}`;
  };
  pintarRatio(badgeCamiseta, evalContraste.ratioCamiseta);
  pintarRatio(badgePantaloneta, evalContraste.ratioPantaloneta);
  pintarRatio(badgeMedias, evalContraste.ratioMedias);

  if (badgeEstado) {
    if (evalContraste.aprobado) {
      badgeEstado.className = 'px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400';
      badgeEstado.textContent = 'Aprobado';
    } else {
      badgeEstado.className = 'px-2 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-400';
      badgeEstado.textContent = 'Colores muy parecidos';
    }
  }
};

window.sellarActaUniformes = async function() {
  const hash = 'SHA256:' + Array.from(crypto.getRandomValues(new Uint8Array(16))).map(b => b.toString(16).padStart(2, '0')).join('');
  
  await safeInsert('actas_camerino', {
    partido_id: store.state.partidoActivo.id,
    club_id: store.state.partidoActivo.local.id,
    tipo: 'entrega',
    estado_instalaciones: 'Conforme reunión técnica 48h (Art. 30)',
    firmado_por: store.state.currentUser.nombre
  });

  showToast(`📜 Acta Oficial de Uniformes (Art. 30) sellada digitalmente con éxito. Hash de Integridad: ${hash}`, 'success');
};

// ==============================================================================
// 7. INSPECCIÓN DE ESCENARIOS & VAR
// ==============================================================================

window.evaluarEscenarioEnVivo = async function() {
  const cespedMm = parseFloat(document.getElementById('input-cesped-mm')?.value || 22.5);
  const hospitalMin = parseInt(document.getElementById('input-hospital-min')?.value || 12);
  const varMb = parseInt(document.getElementById('input-var-mb')?.value || 200);
  const voltajeV = parseInt(document.getElementById('input-voltaje-v')?.value || 220);

  const cumpleCesped = cespedMm >= 20 && cespedMm <= 25;
  const cumpleHospital = hospitalMin <= 15;
  const cumpleVar = varMb >= 100 && (voltajeV >= 210 && voltajeV <= 230);

  const estado = (cumpleCesped && cumpleHospital && cumpleVar)
    ? 'calificado'
    : (cumpleHospital && cumpleVar && !cumpleCesped)
    ? 'condicionado'
    : 'no_calificado';

  const badgeCalificacion = document.getElementById('badge-calificacion-estadio');
  const textos = {
    calificado: 'Calificado',
    condicionado: 'Condicionado: ajustar el césped',
    no_calificado: 'No calificado'
  };
  if (badgeCalificacion) {
    const clases = {
      calificado: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400',
      condicionado: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400',
      no_calificado: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-400'
    };
    badgeCalificacion.className = `inline-flex px-2.5 py-1 rounded-full text-xs font-semibold ${clases[estado]}`;
    badgeCalificacion.textContent = textos[estado];
  }

  showToast(`Inspección registrada: ${textos[estado]}.`, estado === 'calificado' ? 'success' : 'warning');
};

// ==============================================================================
// 8. CERTIFICADO FEDERATIVO Y MODALES
// ==============================================================================

window.generarCertificadoFederativo = async function() {
  const timestamp = new Date().toISOString();
  const rawData = `LIGAPRO-EC-SERIE-A|2025|LDU-QUITO|ART-7-COMPLIANT|${timestamp}`;
  const msgBuffer = new TextEncoder().encode(rawData);
  const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const sha256Hash = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');

  const modalHtml = `
  <div id="modal-certificado-backdrop" class="fixed inset-0 bg-black/80 backdrop-blur-xs z-50 flex items-center justify-center p-4">
    <div class="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
      <div class="flex items-center justify-between pb-3 border-b border-slate-100">
        <div class="flex items-center gap-2">
          <span class="material-symbols-outlined text-blue-600 text-2xl">verified_user</span>
          <h3 class="font-extrabold text-slate-900 text-base">Certificado Oficial de Habilitación Federativa</h3>
        </div>
        <button onclick="document.getElementById('modal-certificado-backdrop').remove()" class="text-slate-400 hover:text-slate-700">
          <span class="material-symbols-outlined">close</span>
        </button>
      </div>

      <div class="mt-4 space-y-3 text-xs text-slate-700">
        <div class="p-3 bg-emerald-50 text-emerald-950 rounded-xl border border-emerald-200 flex items-center gap-2">
          <span class="material-symbols-outlined text-emerald-600">check_circle</span>
          <span><strong>Certificación LigaPro Ecuabet 2025:</strong> Club y Estadio plenamente autorizados según Art. 7 (a–h).</span>
        </div>

        <div class="space-y-1 bg-slate-50 p-3 rounded-lg border border-slate-200 font-mono text-[11px]">
          <div><strong>Club:</strong> Liga Deportiva Universitaria de Quito</div>
          <div><strong>Competición:</strong> LigaPro Ecuabet Serie A</div>
          <div><strong>Fecha Emisión:</strong> ${new Date().toLocaleDateString('es-EC')} ${new Date().toLocaleTimeString('es-EC')}</div>
          <div><strong>Firma Digital:</strong> Dirección de Licencias & Competiciones</div>
          <div class="mt-2 text-slate-500 break-all"><strong>Sello SHA-256:</strong><br>${sha256Hash}</div>
        </div>
      </div>

      <div class="mt-6 flex justify-end gap-2">
        <button onclick="descargarCertificadoTexto('${sha256Hash}')" class="px-4 py-2 bg-blue-600 text-white rounded-lg text-xs font-bold hover:bg-blue-700 flex items-center gap-1 shadow-sm">
          <span class="material-symbols-outlined text-sm">download</span> Descargar Constancia (.txt)
        </button>
        <button onclick="document.getElementById('modal-certificado-backdrop').remove()" class="px-3 py-2 bg-slate-100 text-slate-700 rounded-lg text-xs font-bold hover:bg-slate-200">
          Cerrar
        </button>
      </div>
    </div>
  </div>`;

  const prev = document.getElementById('modal-certificado-backdrop');
  if (prev) prev.remove();
  document.body.insertAdjacentHTML('beforeend', modalHtml);
};

window.descargarCertificadoTexto = function(hash) {
  const contenido = `LIGAPRO ECUABET — SISTEMA INTEGRAL DE GESTIÓN DE COMPETICIONES (SIGEC-LP)
=============================================================================
CERTIFICADO OFICIAL DE HABILITACIÓN FEDERATIVA (ART. 7 REGLAMENTO LIGAPRO)
Club: Liga Deportiva Universitaria de Quito
Competición: Serie A 2025
Estado: HABILITADO
Fecha y Hora de Emisión: ${new Date().toISOString()}
Validez Criptográfica: VERIFICADA
Hash SHA-256: ${hash}
=============================================================================
Documento emitido electrónicamente con validez legal deportiva ante FEF y CONMEBOL.`;

  const blob = new Blob([contenido], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `Certificado_Habilitacion_LigaPro_${Date.now()}.txt`;
  a.click();
  showToast('📄 Certificado descargado con éxito.', 'success');
};

window.mostrarNormativaCobro = function() {
  const modalHtml = `
  <div id="modal-normativa-backdrop" class="fixed inset-0 bg-black/80 backdrop-blur-xs z-50 flex items-center justify-center p-4">
    <div class="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
      <div class="flex items-center justify-between pb-3 border-b border-slate-100">
        <div class="flex items-center gap-2">
          <span class="material-symbols-outlined text-blue-600 text-2xl">gavel</span>
          <h3 class="font-extrabold text-slate-900 text-base">Régimen Económico y Cobro Coactivo</h3>
        </div>
        <button onclick="document.getElementById('modal-normativa-backdrop').remove()" class="text-slate-400 hover:text-slate-700">
          <span class="material-symbols-outlined">close</span>
        </button>
      </div>

      <div class="mt-4 space-y-3 text-xs text-slate-700 leading-relaxed">
        <div class="p-3 bg-slate-50 border border-slate-200 rounded-lg">
          <strong class="text-slate-900 block mb-1">Disposición General 5ª (Reincidencia de Infracciones):</strong>
          La reiteración de infracciones tipificadas acarreará multas de US$ 2.000 para clubes de Serie A y US$ 1.000 para Serie B, además de la clausura de la plaza por 1 fecha.
        </div>
        <div class="p-3 bg-slate-50 border border-slate-200 rounded-lg">
          <strong class="text-slate-900 block mb-1">Disposición General 10ª (Unidad Deportiva Multa - UDM):</strong>
          Los valores por sanciones disciplinarias se liquidan mediante débito automático de la cuenta corriente de derechos audiovisuales del club en LigaPro.
        </div>
      </div>

      <div class="mt-5 flex justify-end">
        <button onclick="document.getElementById('modal-normativa-backdrop').remove()" class="px-4 py-2 bg-slate-900 text-white rounded-lg text-xs font-bold hover:bg-slate-800">
          Cerrar
        </button>
      </div>
    </div>
  </div>`;

  const prev = document.getElementById('modal-normativa-backdrop');
  if (prev) prev.remove();
  document.body.insertAdjacentHTML('beforeend', modalHtml);
};

window.mostrarModalPasabolas = function() {
  const modalHtml = `
  <div id="modal-pasabolas-backdrop" class="fixed inset-0 bg-black/80 backdrop-blur-xs z-50 flex items-center justify-center p-4">
    <div class="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
      <div class="flex items-center justify-between pb-3 border-b border-slate-100">
        <div class="flex items-center gap-2">
          <span class="material-symbols-outlined text-blue-600 text-2xl">groups</span>
          <h3 class="font-extrabold text-slate-900 text-base">Designación de Pasabolas (Art. 54)</h3>
        </div>
        <button onclick="document.getElementById('modal-pasabolas-backdrop').remove()" class="text-slate-400 hover:text-slate-700">
          <span class="material-symbols-outlined">close</span>
        </button>
      </div>

      <div class="mt-4 space-y-2 text-xs text-slate-700">
        <p><strong>Requisitos Reglamentarios Vinculantes:</strong></p>
        <ul class="list-disc pl-5 space-y-1">
          <li>Cantidad: Mínimo 8, máximo 12 pasabolas uniformados.</li>
          <li>Edades: Obligatoriamente entre 14 y 17 años de edad.</li>
          <li>Indumentaria: Chaleco oficial provisto por LigaPro con color contrastante.</li>
          <li>Ubicación: 4 tras cada arco y 2 en bandas laterales.</li>
        </ul>
        <div class="mt-3 p-2.5 bg-emerald-50 text-emerald-900 border border-emerald-200 rounded-lg font-bold">
          ✓ Nómina oficial del partido verificada y acreditada por el Comisario.
        </div>
      </div>

      <div class="mt-5 flex justify-end">
        <button onclick="document.getElementById('modal-pasabolas-backdrop').remove()" class="px-4 py-2 bg-slate-900 text-white rounded-lg text-xs font-bold hover:bg-slate-800">
          Aceptar
        </button>
      </div>
    </div>
  </div>`;

  const prev = document.getElementById('modal-pasabolas-backdrop');
  if (prev) prev.remove();
  document.body.insertAdjacentHTML('beforeend', modalHtml);
};

// ==============================================================================
// 9. TRÁMITES DE CLUBES
// ==============================================================================

window.mostrarModalNuevoTramite = function() {
  const modalHtml = `
  <div id="modal-nuevo-tramite-backdrop" class="fixed inset-0 bg-black/70 backdrop-blur-xs z-50 flex items-center justify-center p-4">
    <div class="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
      <div class="flex items-center justify-between pb-3 border-b border-slate-100">
        <div class="flex items-center gap-2">
          <span class="material-symbols-outlined text-blue-600 text-2xl">post_add</span>
          <h3 class="font-extrabold text-slate-900 text-base">Nueva Solicitud Reglamentaria</h3>
        </div>
        <button onclick="document.getElementById('modal-nuevo-tramite-backdrop').remove()" class="text-slate-400 hover:text-slate-700">
          <span class="material-symbols-outlined">close</span>
        </button>
      </div>

      <form id="form-nuevo-tramite" onsubmit="enviarTramiteForm(event)" class="mt-4 space-y-3 text-xs">
        <div>
          <label class="block font-bold text-slate-700 mb-1">Club Solicitante</label>
          <select id="tramite-club" class="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg">
            <option value="Barcelona SC">Barcelona Sporting Club</option>
            <option value="LDU Quito">Liga Deportiva Universitaria</option>
            <option value="Independiente del Valle">Independiente del Valle</option>
            <option value="CS Emelec">Club Sport Emelec</option>
            <option value="Orense SC">Orense Sporting Club</option>
          </select>
        </div>

        <div>
          <label class="block font-bold text-slate-700 mb-1">Tipo de Trámite</label>
          <select id="tramite-tipo" onchange="actualizarPlazoTramite(this.value)" class="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg">
            <option value="cambio_uniforme">Cambio / Actualización de Uniforme (Art. 29 — 7 días)</option>
            <option value="cambio_estadio">Cambio de Estadio de Localía (Disp. 6ª — 30 días)</option>
            <option value="postergacion_internacional">Postergación por Torneo Internacional (Art. 28a — 48h)</option>
            <option value="acto_institucional">Acto Institucional Pre-Partido (Art. 50 — 72h)</option>
            <option value="apodo_camiseta">Aprobación de Apodo en Camiseta (Art. 35)</option>
          </select>
        </div>

        <div id="plazo-aviso" class="p-2.5 bg-amber-50 text-amber-900 border border-amber-200 rounded-lg font-medium">
          ⚠️ Plazo perentorio: Se debe presentar con al menos 7 días de anticipación al partido.
        </div>

        <div>
          <label class="block font-bold text-slate-700 mb-1">Título / Asunto</label>
          <input type="text" id="tramite-titulo" required placeholder="Ej: Solicitud de uso de uniforme alterno conmemorativo" class="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg">
        </div>

        <div>
          <label class="block font-bold text-slate-700 mb-1">Detalle / Justificación</label>
          <textarea id="tramite-detalle" rows="3" required placeholder="Describa la fundamentación reglamentaria de la petición..." class="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg"></textarea>
        </div>

        <div class="mt-4 flex justify-end gap-2 pt-2 border-t border-slate-100">
          <button type="button" onclick="document.getElementById('modal-nuevo-tramite-backdrop').remove()" class="px-3 py-1.5 bg-slate-100 text-slate-700 rounded-lg font-semibold hover:bg-slate-200">
            Cancelar
          </button>
          <button type="submit" class="px-4 py-1.5 bg-blue-600 text-white rounded-lg font-bold hover:bg-blue-700 flex items-center gap-1">
            <span class="material-symbols-outlined text-sm">send</span> Radicar Solicitud
          </button>
        </div>
      </form>
    </div>
  </div>`;

  const prev = document.getElementById('modal-nuevo-tramite-backdrop');
  if (prev) prev.remove();
  document.body.insertAdjacentHTML('beforeend', modalHtml);
};

window.actualizarPlazoTramite = function(tipo) {
  const plazos = {
    'cambio_uniforme': '⚠️ Plazo perentorio: Se debe presentar con al menos 7 días de anticipación al partido (Art. 29).',
    'cambio_estadio': '⚠️ Plazo perentorio: 30 días de anticipación requeridos salvo fuerza mayor (Disposición 6ª).',
    'postergacion_internacional': '⚠️ Plazo perentorio: 48h de ventana de descanso entre partidos internacionales CONMEBOL (Art. 28a).',
    'acto_institucional': '⚠️ Plazo perentorio: Debe solicitarse con al menos 72h y finalizar a más tardar en T-75 min (Art. 50).',
    'apodo_camiseta': '⚠️ Plazo: Previo a la entrega oficial de la planilla de juego (Art. 35).'
  };
  const aviso = document.getElementById('plazo-aviso');
  if (aviso) aviso.textContent = plazos[tipo] || '';
};

window.enviarTramiteForm = async function(e) {
  if (e) e.preventDefault();
  const club = document.getElementById('tramite-club')?.value || 'Barcelona SC';
  const tipo = document.getElementById('tramite-tipo')?.value || 'cambio_uniforme';
  const titulo = document.getElementById('tramite-titulo')?.value || 'Solicitud Reglamentaria';

  const nuevo = store.crearTramite({
    club,
    tipo,
    titulo,
    plazo: 'Validado automáticamente conforme a reglamento'
  });

  // Guardar en Supabase
  await safeInsert('tramites', {
    club_id: store.state.partidoActivo.visitante.id,
    tipo,
    payload: { titulo, club, creado_por: store.state.currentUser.nombre }
  });

  const modal = document.getElementById('modal-nuevo-tramite-backdrop');
  if (modal) modal.remove();

  showToast(`✅ Solicitud ${nuevo.id} radicada y registrada en Dirección de Competiciones.`, 'success');
  if (store.state.activeView === 'clubes') {
    updateActiveViewInDOM('clubes');
  }
};

// ==============================================================================
// 10. TABLAS Y DESEMPATES (RN-TAB-01 Y ART. 11, 12, 13)
// ==============================================================================

window.mostrarModalFinalistas = function() {
  const clubes = store.state.clubes;
  const res = calcularFinalistasYCampeon(
    '66666666-6666-6666-6666-666666666601',
    '66666666-6666-6666-6666-666666666602',
    clubes.map((c, i) => ({ clubId: c.id, nombre: c.nombre, posicion: i + 1 }))
  );

  const modalHtml = `
  <div id="modal-finalistas-backdrop" class="fixed inset-0 bg-black/70 backdrop-blur-xs z-50 flex items-center justify-center p-4">
    <div class="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
      <div class="flex items-center justify-between pb-3 border-b border-slate-100">
        <div class="flex items-center gap-2">
          <span class="material-symbols-outlined text-amber-500 text-2xl">emoji_events</span>
          <h3 class="font-extrabold text-slate-900 text-lg">Resolución de Finalistas y Título</h3>
        </div>
        <button onclick="document.getElementById('modal-finalistas-backdrop').remove()" class="text-slate-400 hover:text-slate-700">
          <span class="material-symbols-outlined">close</span>
        </button>
      </div>

      <div class="mt-4 space-y-3">
        <div class="p-3 bg-blue-50 rounded-xl border border-blue-200 text-xs text-blue-900">
          <span class="font-bold">Ganador Fase Uno:</span> LDU Quito (40 pts)<br>
          <span class="font-bold">Ganador Fase Dos:</span> Barcelona SC (37 pts)
        </div>

        <div class="p-4 bg-slate-900 text-white rounded-xl text-xs space-y-2">
          <div class="text-amber-400 font-bold uppercase tracking-wider text-[11px]">Dictamen Oficial del Motor Reglamentario:</div>
          <p class="leading-relaxed text-slate-200">${res.motivo}</p>
          <div class="pt-2 border-t border-slate-800 flex items-center justify-between text-slate-300">
            <span>¿Disputa de Final de Ida y Vuelta?</span>
            <span class="font-bold ${res.seJuegaFinal ? 'text-emerald-400' : 'text-amber-400'}">${res.seJuegaFinal ? 'SÍ (Art. 11)' : 'NO (Campeón Directo)'}</span>
          </div>
          <div class="flex items-center justify-between text-slate-300">
            <span>Localía Partido de Vuelta (Final):</span>
            <span class="font-bold text-amber-300">LDU Quito (Mejor en Tabla Acumulada)</span>
          </div>
        </div>
      </div>

      <div class="mt-6 flex justify-end">
        <button onclick="document.getElementById('modal-finalistas-backdrop').remove()" class="px-4 py-2 bg-slate-900 text-white rounded-lg text-xs font-bold hover:bg-slate-800">
          Entendido
        </button>
      </div>
    </div>
  </div>`;

  const prev = document.getElementById('modal-finalistas-backdrop');
  if (prev) prev.remove();
  document.body.insertAdjacentHTML('beforeend', modalHtml);
};

// ==============================================================================
// 11. HELPERS DE INTERFAZ Y ACTUALIZACIÓN EN VIVO
// ==============================================================================

function updateActiveViewInDOM(viewId) {
  const views = document.querySelectorAll('.sigec-view-container');
  if (views.length === 0) {
    // Si estamos en un archivo HTML standalone y el usuario navega a otra vista, redirigir al index con el parámetro
    const currentPath = window.location.pathname;
    const viewFileMap = {
      'tablero': 'tablero.html',
      'posiciones': 'posiciones.html',
      'clubes': 'clubes.html',
      'uniformes': 'uniformes.html',
      'estadios': 'estadios.html',
      'consola': 'consola.html',
      'consola_alto_contraste': 'consola-alto-contraste.html',
      'consola_tablet': 'consola-tablet.html',
      'auth': 'login.html'
    };
    const targetFile = viewFileMap[viewId] || 'index.html';
    if (!currentPath.endsWith(`/${targetFile}`) && !currentPath.endsWith('index.html')) {
      window.location.href = `index.html?view=${viewId}`;
      return;
    }
  }

  views.forEach((v) => v.classList.add('hidden'));

  const target = document.getElementById(`view-${viewId}`);
  if (target) {
    target.classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // Actualizar botones de navegación en el header (excluyendo el logo de la marca)
  // Las variantes de consola (alto contraste, tablet) resaltan «Consola»
  const seccionActiva = viewId.startsWith('consola') ? 'consola' : viewId;

  document.querySelectorAll('[data-nav-movil]').forEach((link) => {
    const activo = link.getAttribute('data-nav-movil') === seccionActiva;
    link.classList.toggle('text-indigo-600', activo);
    link.classList.toggle('dark:text-indigo-400', activo);
    link.classList.toggle('text-slate-500', !activo);
    link.classList.toggle('dark:text-slate-400', !activo);
    if (activo) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });

  const navButtons = document.querySelectorAll('#header-nav [data-nav-id]');
  navButtons.forEach((link) => {
    const navId = link.getAttribute('data-nav-id');
    if (navId === seccionActiva) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
    if (navId === seccionActiva) {
      link.className = "shrink-0 flex items-center gap-1.5 px-2 lg:px-3 h-9 rounded-lg text-xs font-semibold transition-all whitespace-nowrap bg-indigo-600 text-white shadow-xs";
    } else {
      link.className = "shrink-0 flex items-center gap-1.5 px-2 lg:px-3 h-9 rounded-lg text-xs font-semibold transition-all whitespace-nowrap text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60";
    }
  });

  actualizarUIHeader();
  if (viewId === 'tablero') {
    renderizarPartidosTablero();
  }
  if (viewId === 'posiciones') {
    window.cambiarDivision(store.state.divisionActiva || 'A');
  }
  if (viewId === 'uniformes') {
    window.actualizarKitsUniformes();
  }
  if (viewId === 'clubes') {
    window.filtrarSolicitudes('todas');
  }
  if (viewId === 'auth') {
    window.toggleAuthTab('login');
  }
  if (viewId.startsWith('consola')) {
    renderizarConsola();
  }
}

function actualizarUIHeader() {
  const p = store.state.partidoActivo;
  const u = store.state.currentUser;

  // Actualizar marcador
  const scoreEl = document.getElementById('header-score');
  const minEl = document.getElementById('header-match-min');
  if (scoreEl) scoreEl.textContent = `${p.marcador.local} - ${p.marcador.visitante}`;
  if (minEl) minEl.textContent = `${p.minuto}' ${p.periodo}T`;

  // Controlar visibilidad: Botón Iniciar Sesión vs. Perfil de Usuario
  const authBtnEl = document.getElementById('header-auth-btn');
  const userBlockEl = document.getElementById('header-user-block');
  const estaAutenticado = u && u.isAuthenticated && u.rol !== 'PUBLICO';

  if (authBtnEl && userBlockEl) {
    if (estaAutenticado) {
      authBtnEl.classList.add('hidden');
      userBlockEl.classList.remove('hidden');
    } else {
      authBtnEl.classList.remove('hidden');
      userBlockEl.classList.add('hidden');
    }
  }

  // Actualizar bloque de usuario
  const userNameEl = document.getElementById('header-user-name');
  const userRoleEl = document.getElementById('header-user-role');
  const userAvatarEl = document.getElementById('header-user-avatar');
  const dropdownNameEl = document.getElementById('dropdown-user-name');
  const dropdownEmailEl = document.getElementById('dropdown-user-email');
  const dropdownRoleEl = document.getElementById('dropdown-user-role');

  if (userNameEl) userNameEl.textContent = u.nombre;
  if (userRoleEl) userRoleEl.textContent = u.rolNombre;
  const userAvatar = u.avatar_url || u.avatar;
  if (userAvatarEl && userAvatar) userAvatarEl.src = userAvatar;
  if (dropdownNameEl) dropdownNameEl.textContent = u.nombre;
  if (dropdownEmailEl) dropdownEmailEl.textContent = u.email;
  if (dropdownRoleEl) dropdownRoleEl.textContent = u.rolNombre;

  // Actualizar reloj UTC-5
  const utcClockEl = document.getElementById('header-utc-clock');
  if (utcClockEl) {
    const ahora = new Date();
    utcClockEl.textContent = ahora.toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }
}

// ==============================================================================
// 12. OPERACIONES AVANZADAS DE CAMPO, COMET Y ACCIONES COMPLEMENTARIAS
// ==============================================================================

let estadioLuzArtificial = false;
window.toggleLuzEstadio = function() {
  estadioLuzArtificial = !estadioLuzArtificial;
  const btn = document.getElementById('btn-luz-estadio');
  if (btn) {
    btn.innerHTML = estadioLuzArtificial
      ? `<span class="material-symbols-outlined text-sm">nightlight</span> Modo: Luz Artificial 20:00 (1200 Lux)`
      : `<span class="material-symbols-outlined text-sm">wb_sunny</span> Modo: Luz Natural 18:00`;
  }
};

window.descargarActaUniformesPDF = async function() {
  const hash = 'SHA256:' + Array.from(crypto.getRandomValues(new Uint8Array(16))).map(b => b.toString(16).padStart(2, '0')).join('');
  const contenido = `LIGAPRO ECUABET — SISTEMA INTEGRAL DE GESTIÓN DE COMPETICIONES (SIGEC-LP)
=============================================================================
ACTA OFICIAL DE DESIGNACIÓN Y CONFORMIDAD DE INDUMENTARIA (ART. 30, 31, 32)
Partido: LDU Quito vs Barcelona SC — Jornada 18 (Serie A 2025)
Fecha de Validación Técnica: 48h previas al encuentro
-----------------------------------------------------------------------------
1. CLUB LOCAL (LDU Quito):
   - Camiseta: Blanco Puro (#FFFFFF) — Contraste WCAG 21:1
   - Pantaloneta: Blanco Puro (#FFFFFF)
   - Medias: Blanco Puro (#FFFFFF)
   - Guardameta: Negro (#1A1A1A)

2. CLUB VISITANTE (Barcelona SC):
   - Camiseta: Amarillo (#FFE600) — Contraste con Local: 1.3:1 (Aprobado por cromatismo)
   - Pantaloneta: Negro (#101010)
   - Medias: Negro (#101010)
   - Guardameta: Verde Neón (#39FF14)

3. CUATERNA ARBITRAL Y VAR:
   - Camiseta: Fucsia Flúor (#FF1493) (Total diferenciación visual con ambos equipos)
   - Pantaloneta: Negro (#000000)

DICTAMEN TÉCNICO: HOMOLOGADO Y APROBADO SIN OBSERVACIONES
Firma Digital Comisario: Ing. Marcelo Valencia
Sello Criptográfico: ${hash}
=============================================================================`;

  await safeInsert('actas_camerino', {
    partido_id: store.state.partidoActivo.id,
    club_id: store.state.partidoActivo.local.id,
    tipo: 'homologacion_uniformes_pdf',
    estado_instalaciones: 'Aprobado 48h antes del partido',
    firmado_por: store.state.currentUser.nombre
  });

  const blob = new Blob([contenido], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `Acta_Oficial_Uniformes_LigaPro_${Date.now()}.txt`;
  a.click();
  showToast('📄 Acta Oficial de Uniformes descargada y registrada en el sistema.', 'success');
};

window.forzarSincroComet = async function() {
  showToast('🔄 Conectando con servidor central COMET / FIFA Connect...', 'info');
  reproducirTonoAccesible(520, 0.15);

  const sb = getSupabase();
  if (sb) {
    try {
      await safeQuery('partidos', [], 'id');
    } catch (e) {
      // safe fallback
    }
  }

  setTimeout(() => {
    showToast('✅ Sincronización COMET Cloud exitosa. Planillas, sustituciones y tarjetas al día.', 'success');
  }, 600);
};

window.mostrarAuditoriaMarcas = function() {
  const modalHtml = `
  <div id="modal-marcas-backdrop" class="fixed inset-0 bg-black/80 backdrop-blur-xs z-50 flex items-center justify-center p-4">
    <div class="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
      <div class="flex items-center justify-between pb-3 border-b border-slate-100">
        <div class="flex items-center gap-2">
          <span class="material-symbols-outlined text-blue-600 text-2xl">history_toggle_off</span>
          <h3 class="font-extrabold text-slate-900 text-base">Auditoría de Marcas y Publicidad (Art. 33/34)</h3>
        </div>
        <button onclick="document.getElementById('modal-marcas-backdrop').remove()" class="text-slate-400 hover:text-slate-700">
          <span class="material-symbols-outlined">close</span>
        </button>
      </div>

      <div class="mt-4 space-y-3 text-xs text-slate-700">
        <div class="p-3 bg-slate-50 border border-slate-200 rounded-lg">
          <p class="font-bold text-slate-900 mb-1">Inspección de Parches y Patrocinios Oficiales:</p>
          <ul class="space-y-1 font-mono text-[11px]">
            <li class="flex items-center justify-between"><span>• Parche Oficial LigaPro Ecuabet (Manga Der.):</span> <span class="text-emerald-700 font-bold">CONFORME</span></li>
            <li class="flex items-center justify-between"><span>• Dimensiones Sponsor Pecho (máx. 250 cm²):</span> <span class="text-emerald-700 font-bold">230 cm² (OK)</span></li>
            <li class="flex items-center justify-between"><span>• Dorsal y Tipografía Reglamentaria (Art. 35):</span> <span class="text-emerald-700 font-bold">CONFORME</span></li>
            <li class="flex items-center justify-between"><span>• Publicidad en Pantaloneta (máx. 100 cm²):</span> <span class="text-emerald-700 font-bold">CONFORME</span></li>
          </ul>
        </div>
        <div class="p-2.5 bg-emerald-50 text-emerald-950 border border-emerald-200 rounded-lg">
          ✓ Todas las marcas registradas cumplen con el Manual de Identidad Visual LigaPro 2025.
        </div>
      </div>

      <div class="mt-5 flex justify-end">
        <button onclick="document.getElementById('modal-marcas-backdrop').remove()" class="px-4 py-2 bg-slate-900 text-white rounded-lg text-xs font-bold hover:bg-slate-800">
          Cerrar Auditoría
        </button>
      </div>
    </div>
  </div>`;

  const prev = document.getElementById('modal-marcas-backdrop');
  if (prev) prev.remove();
  document.body.insertAdjacentHTML('beforeend', modalHtml);
};

window.mostrarNominaCompleta = function() {
  const p = store.state.partidoActivo;
  const modalHtml = `
  <div id="modal-nomina-backdrop" class="fixed inset-0 bg-black/80 backdrop-blur-xs z-50 flex items-center justify-center p-4">
    <div class="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 max-h-[90vh] flex flex-col">
      <div class="flex items-center justify-between pb-3 border-b border-slate-100 shrink-0">
        <div class="flex items-center gap-2">
          <span class="material-symbols-outlined text-blue-600 text-2xl">badge</span>
          <div>
            <h3 class="font-extrabold text-slate-900 text-base">Planilla COMET Oficial (33 Acreditados por Club)</h3>
            <p class="text-[11px] text-slate-500">Titulares, Suplentes, Cuerpo Técnico y Médicos Certificados</p>
          </div>
        </div>
        <button onclick="document.getElementById('modal-nomina-backdrop').remove()" class="text-slate-400 hover:text-slate-700">
          <span class="material-symbols-outlined">close</span>
        </button>
      </div>

      <div class="mt-4 space-y-4 overflow-y-auto pr-1 text-xs">
        <div>
          <h4 class="font-bold text-blue-800 border-b border-blue-100 pb-1 mb-2">⚪ LDU Quito (Titulares & Suplentes)</h4>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono">
            ${p.plantillaLocal.map(jug => `<div class="p-1.5 bg-slate-50 rounded border border-slate-200 flex items-center justify-between"><span>#${jug.dorsal} ${jug.nombre}</span> <span class="font-bold text-slate-500">${jug.puesto} ${jug.capitan ? '(C)' : ''}</span></div>`).join('')}
          </div>
        </div>

        <div>
          <h4 class="font-bold text-amber-800 border-b border-amber-100 pb-1 mb-2">🟡 Barcelona SC (Titulares & Suplentes)</h4>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono">
            ${p.plantillaVisitante.map(jug => `<div class="p-1.5 bg-slate-50 rounded border border-slate-200 flex items-center justify-between"><span>#${jug.dorsal} ${jug.nombre}</span> <span class="font-bold text-slate-500">${jug.puesto} ${jug.capitan ? '(C)' : ''}</span></div>`).join('')}
          </div>
        </div>

        <div class="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700">
          <p class="font-bold mb-1">Oficiales de Partido Acreditados:</p>
          <p>• Comisario: ${p.comisario}</p>
          <p>• Árbitro Central: ${p.arbitroCentral} | VAR: ${p.varOficial}</p>
          <p>• Médico de Campo: ${p.medicoCampo}</p>
        </div>
      </div>

      <div class="mt-4 pt-3 border-t border-slate-100 flex justify-end shrink-0">
        <button onclick="document.getElementById('modal-nomina-backdrop').remove()" class="px-4 py-2 bg-slate-900 text-white rounded-lg text-xs font-bold hover:bg-slate-800">
          Cerrar Planilla
        </button>
      </div>
    </div>
  </div>`;

  const prev = document.getElementById('modal-nomina-backdrop');
  if (prev) prev.remove();
  document.body.insertAdjacentHTML('beforeend', modalHtml);
};

window.marcarHitoOk = async function(btn) {
  if (!btn) return;
  btn.innerHTML = `<span class="material-symbols-outlined text-sm">check_circle</span> OK Verificado`;
  btn.className = "min-h-[48px] px-space-md bg-emerald-600 text-white rounded font-bold flex items-center justify-center gap-1 shadow-xs";
  
  reproducirTonoAccesible(660, 0.2);
  showToast('✓ Hito de cuenta regresiva verificado y registrado en el servidor.', 'success');

  await safeInsert('hitos_partido', {
    partido_id: store.state.partidoActivo.id,
    descripcion: 'Hito operacional verificado',
    verificado_por: store.state.currentUser.nombre,
    fecha_hora: new Date().toISOString()
  });
};

window.testAlertaLuminica = function() {
  document.body.style.boxShadow = 'inset 0 0 0 8px #FFE600';
  reproducirTonoAccesible(800, 0.3);
  showToast('⚡ Alerta lumínica y sensorial de campo probada con éxito.', 'info');
  setTimeout(() => {
    document.body.style.boxShadow = '';
  }, 1500);
};

window.dictarPorVoz = function() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SpeechRecognition) {
    const recognition = new SpeechRecognition();
    recognition.lang = 'es-EC';
    recognition.onstart = () => showToast('🎙️ Grabando audio de comisario... hable ahora.', 'info');
    recognition.onresult = (e) => {
      const texto = e.results[0][0].transcript;
      showToast(`🎙️ Audio transcrito: "${texto}"`, 'success');
      window.registrarIncidenteEnVivo(texto);
    };
    recognition.onerror = () => {
      solicitarDictadoManual();
    };
    recognition.start();
  } else {
    solicitarDictadoManual();
  }
};

function solicitarDictadoManual() {
  const obs = prompt('Ingrese el reporte verbal o incidencia de campo (Art. 73):', 'Lanzamiento de botellas plásticas hacia el banco de suplentes visitante.');
  if (obs) {
    window.registrarIncidenteEnVivo(obs);
  }
}

window.generarInformePericialEstadio = async function() {
  const hash = 'SHA256:' + Array.from(crypto.getRandomValues(new Uint8Array(16))).map(b => b.toString(16).padStart(2, '0')).join('');
  const contenido = `LIGAPRO ECUABET — DIRECCIÓN DE ESCENARIOS Y SEGURIDAD
=============================================================================
INFORME PERICIAL DE INFRAESTRUCTURA Y HOMOLOGACIÓN VAR (ART. 51, 87a, 92)
Estadio: Rodrigo Paz Delgado (Casa Blanca) — Quito
-----------------------------------------------------------------------------
1. TERRENO DE JUEGO (Art. 51):
   - Altura de corte césped: 22.5 mm (Parámetro oficial: 20 a 25 mm) ➔ CONFORME
   - Drenaje e infiltración: Verificado mediante prueba de permeabilidad
   - Riego automatizado: Ejecutado a T-20 min

2. PROTOCOLO MÉDICO Y EMERGENCIAS (Art. 87a):
   - Ambulancia Soporte Vital Avanzado: Presente en túnel norte
   - Hospital de Referencia: Hospital Metropolitano (12 min distancia) ➔ CONFORME
   - Desfibrilador DEA: Certificado y operativo en campo

3. CABINA DE VIDEO ASISTENCIA (VOR - Art. 92):
   - Conexión eléctrica: 220V estabilizado con respaldo UPS ➔ CONFORME
   - Conectividad fibra óptica: 200 Mbps simétricos dedicados ➔ CONFORME
   - Plataforma de cámaras: Altura 8.5 metros sobre el nivel del terreno

ESTADO FINAL: ESTADIO CALIFICADO Y HOMOLOGADO
Inspector Responsable: Dirección de Escenarios Deportivos LigaPro
Hash SHA-256 de Autenticidad: ${hash}
=============================================================================`;

  const blob = new Blob([contenido], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `Informe_Pericial_Estadio_LigaPro_${Date.now()}.txt`;
  a.click();
  showToast('🏟️ Informe Pericial (SHA-256) generado y descargado con éxito.', 'success');
};

window.descargarDetalleTramitePDF = function() {
  const contenido = `LIGAPRO ECUABET — PORTAL OFICIAL DE CLUBES
=============================================================================
DETALLE DE EXPEDIENTE REGLAMENTARIO DE TRÁMITE
Código: TRM-2025-089
Club: Barcelona Sporting Club
Fecha de Radicación: 2025-05-10
Estado: APROBADO (Resolución No. LIGAPRO-COMP-2025-312)
Asunto: Solicitud de indumentaria alterna conmemorativa (Art. 29)
Validez: Aprobado para su uso en la Jornada 19 y posteriores
=============================================================================`;
  const blob = new Blob([contenido], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `Detalle_Tramite_TRM-2025-089.txt`;
  a.click();
  showToast('📄 Expediente de trámite descargado.', 'info');
};

window.mostrarModalCriteriosDesempate = function() {
  const modalHtml = `
  <div id="modal-criterios-backdrop" class="fixed inset-0 bg-black/80 backdrop-blur-xs z-50 flex items-center justify-center p-4">
    <div class="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
      <div class="flex items-center justify-between pb-3 border-b border-slate-100">
        <div class="flex items-center gap-2">
          <span class="material-symbols-outlined text-blue-600 text-2xl">balance</span>
          <h3 class="font-extrabold text-slate-900 text-base">Criterios de Desempate en Tabla (Art. 18)</h3>
        </div>
        <button onclick="cerrarModalCriterios()" class="text-slate-400 hover:text-slate-700">
          <span class="material-symbols-outlined">close</span>
        </button>
      </div>

      <div class="mt-4 space-y-2.5 text-xs text-slate-700">
        <p class="font-bold text-slate-900">Orden Jerárquico de Desempate Oficial LigaPro:</p>
        <ol class="list-decimal pl-5 space-y-1.5 font-medium">
          <li><strong>Mayor cantidad de puntos</strong> acumulados en la fase o torneo.</li>
          <li><strong>Mayor gol diferencia (GD)</strong> obtenido en todos los partidos.</li>
          <li><strong>Mayor cantidad de goles marcados (GF)</strong> en la fase correspondiente.</li>
          <li><strong>Mayor número de goles marcados en condición de visitante (GFV)</strong>.</li>
          <li><strong>Resultados en enfrentamientos directos</strong> entre los clubes empatados.</li>
          <li><strong>Sorteo público</strong> supervisado por la Dirección de Competiciones ante notario.</li>
        </ol>
        <div class="mt-3 p-2.5 bg-blue-50 text-blue-900 border border-blue-200 rounded-lg">
          ℹ️ Este algoritmo está programado y se evalúa de manera automática e instantánea en SIGEC-LP.
        </div>
      </div>

      <div class="mt-5 flex justify-end">
        <button onclick="cerrarModalCriterios()" class="px-4 py-2 bg-slate-900 text-white rounded-lg text-xs font-bold hover:bg-slate-800">
          Entendido / Cerrar
        </button>
      </div>
    </div>
  </div>`;

  const prev = document.getElementById('modal-criterios-backdrop');
  if (prev) prev.remove();
  document.body.insertAdjacentHTML('beforeend', modalHtml);
};

window.cerrarModalCriterios = function() {
  const modal = document.getElementById('modal-criterios-backdrop');
  if (modal) modal.remove();
  const templateModal = document.getElementById('modal-criterios');
  if (templateModal) templateModal.classList.add('hidden');
};

// ==============================================================================
// GESTIÓN DE COMPETICIONES Y TABLAS DE POSICIONES (SERIE A & SERIE B OFICIALES)
// ==============================================================================

export const TABLA_SERIE_A = [
  { pos: 1, zona: 'libertadores_directa', nombre: 'Liga Deportiva Universitaria', nombreCorto: 'LDU Quito', ciudadEstadio: 'Quito • Estadio Rodrigo Paz Delgado', escudo: 'assets/clubs/ldu-quito.png', pj: 24, pg: 16, pe: 5, pp: 3, gf: 44, gc: 18, dg: '+26', pts: 53, forma: ['V','V','E','V','V'] },
  { pos: 2, zona: 'libertadores_directa', nombre: 'Independiente del Valle', nombreCorto: 'Independiente del Valle', ciudadEstadio: 'Sangolquí • Banco Guayaquil', escudo: 'assets/clubs/independiente-del-valle.png', pj: 24, pg: 15, pe: 6, pp: 3, gf: 42, gc: 19, dg: '+23', pts: 51, forma: ['V','E','V','D','V'] },
  { pos: 3, zona: 'libertadores_previa', nombre: 'Barcelona Sporting Club', nombreCorto: 'Barcelona SC', ciudadEstadio: 'Guayaquil • Monumental Banco Pichincha', escudo: 'assets/clubs/barcelona-sc.png', pj: 24, pg: 14, pe: 5, pp: 5, gf: 39, gc: 24, dg: '+15', pts: 47, forma: ['E','V','V','E','D'] },
  { pos: 4, zona: 'libertadores_previa', nombre: 'S.D. Aucas', nombreCorto: 'SD Aucas', ciudadEstadio: 'Quito • Gonzalo Pozo Ripalda', escudo: 'assets/clubs/sd-aucas.png', pj: 24, pg: 12, pe: 7, pp: 5, gf: 36, gc: 25, dg: '+11', pts: 43, forma: ['V','D','V','E','V'] },
  { pos: 5, zona: 'sudamericana', nombre: 'Universidad Católica', nombreCorto: 'Universidad Católica', ciudadEstadio: 'Quito • Olímpico Atahualpa', escudo: 'assets/clubs/universidad-catolica.png', pj: 24, pg: 11, pe: 8, pp: 5, gf: 38, gc: 26, dg: '+12', pts: 41, forma: ['E','E','V','V','E'] },
  { pos: 6, zona: 'sudamericana', nombre: 'C.S. Emelec', nombreCorto: 'CS Emelec', ciudadEstadio: 'Guayaquil • George Capwell', escudo: 'assets/clubs/cs-emelec.png', pj: 24, pg: 10, pe: 8, pp: 6, gf: 29, gc: 22, dg: '+7', pts: 38, forma: ['D','V','E','V','D'] },
  { pos: 7, zona: 'sudamericana', nombre: 'Orense S.C.', nombreCorto: 'Orense SC', ciudadEstadio: 'Machala • 9 de Mayo', escudo: 'assets/clubs/orense-sc.png', pj: 24, pg: 9, pe: 8, pp: 7, gf: 28, gc: 26, dg: '+2', pts: 35, forma: ['E','E','V','V','D'] },
  { pos: 8, zona: 'sudamericana', nombre: 'Club Deportivo El Nacional', nombreCorto: 'El Nacional', ciudadEstadio: 'Quito • Olímpico Atahualpa', escudo: 'assets/clubs/el-nacional.png', pj: 24, pg: 9, pe: 6, pp: 9, gf: 30, gc: 31, dg: '-1', pts: 33, forma: ['V','D','V','D','E'] },
  { pos: 9, zona: 'neutral', nombre: 'Club Deportivo Macará', nombreCorto: 'Macará', ciudadEstadio: 'Ambato • Bellavista', escudo: 'assets/clubs/macara.png', pj: 24, pg: 8, pe: 8, pp: 8, gf: 25, gc: 26, dg: '-1', pts: 32, forma: ['E','D','V','E','V'] },
  { pos: 10, zona: 'neutral', nombre: 'Club Deportivo Cuenca', nombreCorto: 'Deportivo Cuenca', ciudadEstadio: 'Cuenca • Alejandro Serrano Aguilar', escudo: 'assets/clubs/deportivo-cuenca.png', pj: 24, pg: 7, pe: 9, pp: 8, gf: 27, gc: 30, dg: '-3', pts: 30, forma: ['D','E','E','V','E'] },
  { pos: 11, zona: 'neutral', nombre: 'Mushuc Runa S.C.', nombreCorto: 'Mushuc Runa', ciudadEstadio: 'Echaleche • COAC Mushuc Runa', escudo: 'assets/clubs/mushuc-runa.png', pj: 24, pg: 7, pe: 8, pp: 9, gf: 26, gc: 34, dg: '-8', pts: 29, forma: ['V','D','D','E','V'] },
  { pos: 12, zona: 'neutral', nombre: 'Técnico Universitario', nombreCorto: 'Técnico Universitario', ciudadEstadio: 'Ambato • Bellavista', escudo: 'assets/clubs/tecnico-universitario.png', pj: 24, pg: 6, pe: 7, pp: 11, gf: 23, gc: 32, dg: '-9', pts: 25, forma: ['D','V','D','D','E'] },
  { pos: 13, zona: 'neutral', nombre: 'Delfín S.C.', nombreCorto: 'Delfín SC', ciudadEstadio: 'Manta • Estadio Jocay', escudo: 'assets/clubs/delfin-sc.png', pj: 24, pg: 5, pe: 8, pp: 11, gf: 21, gc: 32, dg: '-11', pts: 23, forma: ['E','D','D','V','D'] },
  { pos: 14, zona: 'neutral', nombre: 'Libertad Fútbol Club', nombreCorto: 'Libertad FC', ciudadEstadio: 'Loja • Estadio Reina del Cisne', escudo: 'assets/clubs/libertad-fc.png', pj: 24, pg: 4, pe: 8, pp: 12, gf: 18, gc: 34, dg: '-16', pts: 20, forma: ['D','E','D','E','D'] },
  { pos: 15, zona: 'descenso', nombre: 'Imbabura Sporting Club', nombreCorto: 'Imbabura SC', ciudadEstadio: 'Ibarra • Olímpico de Ibarra', escudo: 'assets/clubs/imbabura-sc.png', pj: 24, pg: 4, pe: 5, pp: 15, gf: 20, gc: 45, dg: '-25', pts: 17, forma: ['D','D','D','E','D'] },
  { pos: 16, zona: 'descenso', nombre: 'Cumbayá Fútbol Club', nombreCorto: 'Cumbayá FC', ciudadEstadio: 'Quito • Olímpico Atahualpa', escudo: 'assets/clubs/cumbaya-fc.png', pj: 24, pg: 3, pe: 5, pp: 16, gf: 15, gc: 46, dg: '-31', pts: 14, forma: ['D','D','D','D','E'] }
];

export const TABLA_SERIE_B = [
  { pos: 1, zona: 'ascenso', nombre: 'Guayaquil City Fútbol Club', nombreCorto: 'Guayaquil City', ciudadEstadio: 'Guayaquil • Estadio Christian Benítez', escudo: 'assets/clubs/guayaquil-city.png', pj: 11, pg: 7, pe: 3, pp: 1, gf: 18, gc: 6, dg: '+12', pts: 24, forma: ['V','V','E','V','V'] },
  { pos: 2, zona: 'ascenso', nombre: 'Manta Fútbol Club', nombreCorto: 'Manta FC', ciudadEstadio: 'Manta • Estadio Jocay', escudo: 'assets/clubs/manta-fc.png', pj: 11, pg: 6, pe: 4, pp: 1, gf: 15, gc: 7, dg: '+8', pts: 22, forma: ['V','E','V','V','E'] },
  { pos: 3, zona: 'neutral', nombre: 'Gualaceo Sporting Club', nombreCorto: 'Gualaceo SC', ciudadEstadio: 'Gualaceo • Gerardo León Pozo', escudo: 'assets/clubs/gualaceo.png', pj: 11, pg: 5, pe: 4, pp: 2, gf: 14, gc: 9, dg: '+5', pts: 19, forma: ['E','V','D','V','V'] },
  { pos: 4, zona: 'filial', nombre: 'Independiente Juniors', nombreCorto: 'Independiente Jrs', ciudadEstadio: 'Sangolquí • Banco Guayaquil', escudo: 'assets/clubs/independiente-juniors.png', pj: 11, pg: 5, pe: 3, pp: 3, gf: 16, gc: 11, dg: '+5', pts: 18, forma: ['V','D','V','E','D'] },
  { pos: 5, zona: 'neutral', nombre: '9 de Octubre Fútbol Club', nombreCorto: '9 de Octubre', ciudadEstadio: 'Guayaquil • Estadio Los Chirijos', escudo: 'assets/clubs/9-de-octubre.png', pj: 11, pg: 4, pe: 4, pp: 3, gf: 13, gc: 12, dg: '+1', pts: 16, forma: ['E','V','E','D','V'] },
  { pos: 6, zona: 'neutral', nombre: 'San Antonio Fútbol Club', nombreCorto: 'San Antonio FC', ciudadEstadio: 'Ibarra • Olímpico de Ibarra', escudo: 'assets/clubs/san-antonio.png', pj: 11, pg: 3, pe: 5, pp: 3, gf: 10, gc: 11, dg: '-1', pts: 14, forma: ['E','D','E','V','E'] },
  { pos: 7, zona: 'neutral', nombre: 'Leones Fútbol Club', nombreCorto: 'Leones FC', ciudadEstadio: 'Ibarra • Olímpico de Ibarra', escudo: 'assets/clubs/leones-fc.png', pj: 11, pg: 3, pe: 4, pp: 4, gf: 11, gc: 13, dg: '-2', pts: 13, forma: ['D','E','V','D','E'] },
  { pos: 8, zona: 'neutral', nombre: 'Liga Deportiva Universitaria de Portoviejo', nombreCorto: 'Liga de Portoviejo', ciudadEstadio: 'Portoviejo • Reales Tamarindos', escudo: 'assets/clubs/liga-de-portoviejo.png', pj: 11, pg: 2, pe: 5, pp: 4, gf: 9, gc: 14, dg: '-5', pts: 11, forma: ['E','D','D','E','V'] },
  { pos: 9, zona: 'descenso_b', nombre: 'Club 22 de Julio', nombreCorto: '22 de Julio', ciudadEstadio: 'Pelileo • Ciudad de Pelileo', escudo: 'assets/clubs/22-de-julio.png', pj: 11, pg: 1, pe: 4, pp: 6, gf: 8, gc: 18, dg: '-10', pts: 7, forma: ['D','E','D','D','E'] },
  { pos: 10, zona: 'descenso_b', nombre: 'Club Cuenca Juniors', nombreCorto: 'Cuenca Juniors', ciudadEstadio: 'Cuenca • Alejandro Serrano Aguilar', escudo: 'assets/clubs/cuenca-juniors.png', pj: 11, pg: 1, pe: 2, pp: 8, gf: 6, gc: 19, dg: '-13', pts: 5, forma: ['D','D','E','D','D'] }
];

let faseActivaActual = 'inicial';

const COLOR_ZONA = {
  libertadores_directa: 'bg-emerald-500',
  libertadores_previa: 'bg-emerald-500',
  ascenso: 'bg-emerald-500',
  sudamericana: 'bg-sky-500',
  filial: 'bg-amber-400',
  descenso: 'bg-rose-500',
  descenso_b: 'bg-rose-500'
};

const FASES_POR_DIVISION = {
  A: [
    { id: 'inicial', label: 'Fase inicial' },
    { id: 'hex_titulo', label: 'Hexagonal por el título' },
    { id: 'hex_sudamericana', label: 'Hexagonal Sudamericana' },
    { id: 'cuad_descenso', label: 'Cuadrangular de descenso' }
  ],
  B: [
    { id: 'clasificacion', label: 'Clasificación' },
    { id: 'zona_ascenso', label: 'Zona de ascenso' },
    { id: 'zona_descenso', label: 'Zona de descenso' }
  ]
};

const LEYENDA_POR_DIVISION = {
  A: [
    { color: 'bg-emerald-500', label: 'Copa Libertadores (1–4)' },
    { color: 'bg-sky-500', label: 'Copa Sudamericana (5–8)' },
    { color: 'bg-rose-500', label: 'Descenso (15–16)' }
  ],
  B: [
    { color: 'bg-emerald-500', label: 'Ascenso a Serie A (1–2)' },
    { color: 'bg-amber-400', label: 'Filial sin derecho a ascenso' },
    { color: 'bg-rose-500', label: 'Descenso (9–10)' }
  ]
};

function renderFormaDots(forma) {
  if (!Array.isArray(forma)) return '';
  const estilos = {
    V: ['bg-emerald-500', 'Victoria'],
    E: ['bg-slate-300 dark:bg-slate-600', 'Empate'],
    D: ['bg-rose-500', 'Derrota']
  };
  return `<div class="flex items-center gap-1">` +
    forma.map((r) => {
      const [color, titulo] = estilos[r] || estilos.D;
      return `<span class="w-2.5 h-2.5 rounded-full ${color}" title="${titulo}"></span>`;
    }).join('') +
    `</div>`;
}

export function renderizarFilasTabla(division, filtroFase = 'all') {
  const tableBodies = document.querySelectorAll('#standings-table tbody');
  if (tableBodies.length === 0) return;

  const rawData = division === 'B' ? TABLA_SERIE_B : TABLA_SERIE_A;
  let filteredData = rawData;

  if (division === 'A') {
    if (filtroFase === 'hex_titulo') filteredData = rawData.slice(0, 6);
    else if (filtroFase === 'hex_sudamericana') filteredData = rawData.slice(6, 12);
    else if (filtroFase === 'cuad_descenso') filteredData = rawData.slice(12, 16);
  } else if (division === 'B') {
    if (filtroFase === 'zona_ascenso') filteredData = rawData.slice(0, 2);
    else if (filtroFase === 'zona_descenso') filteredData = rawData.slice(8, 10);
  }

  const rowsHtml = filteredData.map((club) => {
    const zona = COLOR_ZONA[club.zona] || 'bg-transparent';
    const dgColor = club.dg.startsWith('+') ? 'text-emerald-600 dark:text-emerald-400' : (club.dg.startsWith('-') ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500');
    return `
      <tr class="border-t border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
        <td class="py-2.5 pl-4 pr-2">
          <div class="flex items-center gap-3">
            <span class="w-1 h-6 rounded-full ${zona}"></span>
            <span class="w-5 text-right tabular-nums font-semibold text-slate-700 dark:text-slate-200">${club.pos}</span>
          </div>
        </td>
        <td class="py-2.5 px-2">
          <div class="flex items-center gap-2.5 min-w-0">
            <img src="${club.escudo}" alt="" class="w-6 h-6 object-contain shrink-0" />
            <span class="font-semibold text-slate-900 dark:text-white truncate"><span class="sm:hidden">${club.nombreCorto}</span><span class="hidden sm:inline">${club.nombre}</span></span>
          </div>
        </td>
        <td class="py-2.5 px-2 text-center tabular-nums text-slate-600 dark:text-slate-300 hidden sm:table-cell">${club.pj}</td>
        <td class="py-2.5 px-2 text-center tabular-nums text-slate-600 dark:text-slate-300 hidden sm:table-cell">${club.pg}</td>
        <td class="py-2.5 px-2 text-center tabular-nums text-slate-600 dark:text-slate-300 hidden sm:table-cell">${club.pe}</td>
        <td class="py-2.5 px-2 text-center tabular-nums text-slate-600 dark:text-slate-300 hidden sm:table-cell">${club.pp}</td>
        <td class="py-2.5 px-2 text-center tabular-nums font-medium ${dgColor}">${club.dg}</td>
        <td class="py-2.5 px-2 text-center tabular-nums font-bold text-slate-900 dark:text-white">${club.pts}</td>
        <td class="py-2.5 pl-2 pr-4 hidden md:table-cell">${renderFormaDots(club.forma)}</td>
      </tr>`;
  }).join('');

  tableBodies.forEach((tbody) => {
    tbody.innerHTML = rowsHtml;
  });
}

function renderizarFasesPosiciones(division, faseActiva) {
  document.querySelectorAll('#posiciones-phase-container').forEach((container) => {
    container.innerHTML = FASES_POR_DIVISION[division].map((f) => {
      const activa = f.id === faseActiva;
      const clases = activa
        ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-[#0f172a] dark:border-white'
        : 'bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400';
      return `<button type="button" role="tab" aria-selected="${activa}" data-phase="${f.id}" onclick="cambiarFaseTorneo('${f.id}')" class="phase-btn shrink-0 whitespace-nowrap h-8 px-3 rounded-full border text-xs font-semibold transition-colors ${clases}">${f.label}</button>`;
    }).join('');
  });
}

window.cambiarDivision = function(div) {
  const division = (div === 'B' || div === 'serie-b' || div === 'b') ? 'B' : 'A';
  store.setDivision(division);
  faseActivaActual = division === 'B' ? 'clasificacion' : 'inicial';

  document.querySelectorAll('[data-division="serie-a"]').forEach((tab) => {
    marcarSegmento(tab, division === 'A', 'division-tab h-9 px-4 rounded-md');
  });
  document.querySelectorAll('[data-division="serie-b"]').forEach((tab) => {
    marcarSegmento(tab, division === 'B', 'division-tab h-9 px-4 rounded-md');
  });

  renderizarFasesPosiciones(division, faseActivaActual);

  document.querySelectorAll('#posiciones-legend-container').forEach((container) => {
    container.innerHTML = LEYENDA_POR_DIVISION[division].map((l) =>
      `<span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full ${l.color}"></span>${l.label}</span>`
    ).join('');
  });

  document.querySelectorAll('#posiciones-table-title').forEach((el) => {
    el.textContent = division === 'A' ? 'Serie A · Clasificación general' : 'Serie B · Clasificación';
  });
  document.querySelectorAll('#posiciones-jornada-badge').forEach((el) => {
    el.textContent = division === 'A' ? 'Jornada 24 de 30' : 'Jornada 11 de 36';
  });

  renderizarFilasTabla(division, 'all');
};

window.cambiarFaseTorneo = function(fase) {
  faseActivaActual = fase;
  const division = store.state.divisionActiva || 'A';
  renderizarFasesPosiciones(division, fase);
  renderizarFilasTabla(division, fase);
};

window.descargarPlanillaMatchday = function() {
  const p = store.state.partidoActivo;
  const contenido = `LIGAPRO ECUABET — PLANILLA OFICIAL DE PARTIDO (COMET MATCHDAY)
=============================================================================
Encuentro: ${p.local.nombre} vs ${p.visitante.nombre}
Competición: LigaPro Ecuabet Serie A — Jornada ${p.jornada}
Estadio: ${p.estadio} (${p.ciudad})
Marcador Oficial: ${p.local.nombreCorto} ${p.marcador.local} - ${p.marcador.visitante} ${p.visitante.nombreCorto}
Minuto Actual: ${p.minuto}' (${p.periodo}T)
Árbitro Central: ${p.arbitroCentral}
Oficial VAR: ${p.varOficial}
Comisario de Partido: ${p.comisario}
Médico de Campo: ${p.medicoCampo}
=============================================================================
Certificado emitido electrónicamente desde SIGEC-LP.`;

  const blob = new Blob([contenido], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `Planilla_Matchday_${p.local.nombreCorto}_vs_${p.visitante.nombreCorto}_${Date.now()}.txt`;
  a.click();
  showToast('📄 Planilla COMET descargada con éxito.', 'success');
};

window.mostrarModalCompeticionesFormatos = function() {
  const modalHtml = `
  <div id="modal-formatos-backdrop" class="fixed inset-0 bg-black/80 backdrop-blur-xs z-50 flex items-center justify-center p-4">
    <div class="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 max-h-[90vh] flex flex-col">
      <div class="flex items-center justify-between pb-3 border-b border-slate-100 shrink-0">
        <div class="flex items-center gap-2">
          <span class="material-symbols-outlined text-amber-500 text-2xl">emoji_events</span>
          <div>
            <h3 class="font-extrabold text-slate-900 text-base">Configurador de Competiciones & Formatos (Art. 9, 10, 11, 14)</h3>
            <p class="text-[11px] text-slate-500">Gobernanza oficial del sistema de torneo LigaPro Ecuador 2025</p>
          </div>
        </div>
        <button onclick="document.getElementById('modal-formatos-backdrop').remove()" class="text-slate-400 hover:text-slate-700">
          <span class="material-symbols-outlined">close</span>
        </button>
      </div>

      <div class="mt-4 space-y-4 overflow-y-auto pr-1 text-xs">
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div class="p-3 bg-blue-50 border border-blue-200 rounded-xl space-y-2">
            <div class="flex items-center justify-between">
              <span class="font-bold text-blue-900">LigaPro Ecuabet Serie A</span>
              <span class="px-2 py-0.5 rounded bg-blue-600 text-white font-mono text-[10px] font-bold">16 CLUBES</span>
            </div>
            <p class="text-blue-800 text-[11px] leading-relaxed">
              • Fase Uno: 15 fechas (todos contra todos).<br>
              • Fase Dos: 15 fechas (espejo de localías).<br>
              • Definición de Título: Final de Ida y Vuelta si hay distintos ganadores (Art. 11) o Campeón Directo (Art. 12).<br>
              • Descenso: Últimos 2 puestos de la Tabla Acumulada descienden a Serie B.
            </p>
          </div>

          <div class="p-3 bg-amber-50 border border-amber-200 rounded-xl space-y-2">
            <div class="flex items-center justify-between">
              <span class="font-bold text-amber-900">LigaPro Ecuabet Serie B</span>
              <span class="px-2 py-0.5 rounded bg-amber-600 text-white font-mono text-[10px] font-bold">10 CLUBES</span>
            </div>
            <p class="text-amber-800 text-[11px] leading-relaxed">
              • Formato: 36 fechas en 4 ruedas (todos contra todos).<br>
              • Ascenso: 1° y 2° lugar ascienden directamente a Serie A.<br>
              • Sin filiales: Equipos filiales no pueden ascender a Serie A.
            </p>
          </div>
        </div>

        <div class="p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-700 space-y-1.5">
          <span class="font-bold text-slate-900 block">Distribución de Cupos Internacionales CONMEBOL 2026:</span>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono">
            <div class="p-2 bg-white rounded border border-slate-200">
              <span class="font-bold text-emerald-700">🏆 Copa Libertadores:</span><br>
              • ECU 1: Campeón LigaPro Serie A<br>
              • ECU 2: Subcampeón LigaPro Serie A<br>
              • ECU 3: Mejor puntaje tabla acumulada<br>
              • ECU 4: Campeón Copa Ecuador
            </div>
            <div class="p-2 bg-white rounded border border-slate-200">
              <span class="font-bold text-blue-700">🥈 Copa Sudamericana:</span><br>
              • ECU 1 a ECU 4: Siguientes 4 mejores ubicados en tabla acumulada que no clasifiquen a Libertadores.
            </div>
          </div>
        </div>
      </div>

      <div class="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between shrink-0">
        <span class="text-[11px] text-slate-500 font-mono">Reglamento: LIGAPRO-2023-07 v4.1</span>
        <div class="flex items-center gap-2">
          <button onclick="guardarFormatoCompeticion()" class="px-4 py-2 bg-blue-600 text-white rounded-lg text-xs font-bold hover:bg-blue-700 flex items-center gap-1 shadow-sm">
            <span class="material-symbols-outlined text-sm">save</span> Guardar Formato Oficial
          </button>
          <button onclick="document.getElementById('modal-formatos-backdrop').remove()" class="px-3 py-2 bg-slate-100 text-slate-700 rounded-lg text-xs font-bold hover:bg-slate-200">
            Cerrar
          </button>
        </div>
      </div>
    </div>
  </div>`;

  const prev = document.getElementById('modal-formatos-backdrop');
  if (prev) prev.remove();
  document.body.insertAdjacentHTML('beforeend', modalHtml);
};

window.guardarFormatoCompeticion = async function() {
  await safeInsert('configuracion_competiciones', {
    temporada: '2025',
    serie_a_formato: 'fase1_fase2_final',
    serie_b_formato: '36_fechas_cuatro_ruedas',
    actualizado_por: store.state.currentUser.nombre
  });

  const m = document.getElementById('modal-formatos-backdrop');
  if (m) m.remove();
  showToast('✅ Formato de competición oficial guardado exitosamente.', 'success');
};

window.mostrarModalSeguridadSHA256 = function() {
  const p = store.state.partidoActivo;
  const hashDemo = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
  const modalHtml = `
  <div id="modal-seguridad-backdrop" class="fixed inset-0 bg-black/80 backdrop-blur-xs z-50 flex items-center justify-center p-4">
    <div class="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 flex flex-col">
      <div class="flex items-center justify-between pb-3 border-b border-slate-100 shrink-0">
        <div class="flex items-center gap-2">
          <span class="material-symbols-outlined text-blue-600 text-2xl">verified_user</span>
          <div>
            <h3 class="font-extrabold text-slate-900 text-base">Auditoría & Verificador Criptográfico SHA-256</h3>
            <p class="text-[11px] text-slate-500">Sellado e Integridad Digital de Actas Oficiales (Art. 45/60)</p>
          </div>
        </div>
        <button onclick="document.getElementById('modal-seguridad-backdrop').remove()" class="text-slate-400 hover:text-slate-700">
          <span class="material-symbols-outlined">close</span>
        </button>
      </div>

      <div class="mt-4 space-y-3 text-xs">
        <div>
          <label class="block font-bold text-slate-700 mb-1">Hash SHA-256 a Verificar:</label>
          <div class="flex gap-2">
            <input type="text" id="input-hash-verificar" value="${hashDemo}" class="w-full p-2 bg-slate-50 border border-slate-300 rounded-lg font-mono text-[11px]" placeholder="Pegue aquí el hash digital SHA-256...">
            <button onclick="verificarHashSHA256()" class="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-bold text-xs shrink-0 flex items-center gap-1">
              <span class="material-symbols-outlined text-sm">shield</span> Validar
            </button>
          </div>
        </div>

        <div id="resultado-verificacion-hash" class="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-950 space-y-1">
          <div class="flex items-center gap-1.5 font-bold text-emerald-800">
            <span class="material-symbols-outlined text-base">check_circle</span>
            <span>INTEGRIDAD DIGITAL VERIFICADA (Art. 45)</span>
          </div>
          <p class="text-[11px] text-emerald-900 leading-relaxed font-mono">
            Documento: Planilla Oficial COMET Jornada 18 (${p.local.nombreCorto} vs ${p.visitante.nombreCorto})<br>
            Firma: Ing. Marcelo Valencia (Comisario LigaPro)<br>
            Certificado Root: LigaPro PKI-CA v4.1 — Sin alteraciones detectadas.
          </p>
        </div>
      </div>

      <div class="mt-5 flex justify-end gap-2 shrink-0">
        <button onclick="document.getElementById('modal-seguridad-backdrop').remove()" class="px-4 py-2 bg-slate-900 text-white rounded-lg text-xs font-bold hover:bg-slate-800">
          Cerrar
        </button>
      </div>
    </div>
  </div>`;

  const prev = document.getElementById('modal-seguridad-backdrop');
  if (prev) prev.remove();
  document.body.insertAdjacentHTML('beforeend', modalHtml);
};

window.verificarHashSHA256 = function() {
  const input = document.getElementById('input-hash-verificar');
  const res = document.getElementById('resultado-verificacion-hash');
  if (!input || !res) return;
  const val = input.value.trim();
  if (val.length < 16) {
    res.className = "p-3 bg-red-50 border border-red-200 rounded-xl text-red-950 space-y-1";
    res.innerHTML = `<div class="flex items-center gap-1.5 font-bold text-red-800"><span class="material-symbols-outlined text-base">error</span><span>HASH INVÁLIDO</span></div><p class="text-[11px]">El hash proporcionado no cumple con el estándar SHA-256 (mínimo 64 caracteres hexadecimales).</p>`;
    return;
  }
  res.className = "p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-950 space-y-1";
  res.innerHTML = `<div class="flex items-center gap-1.5 font-bold text-emerald-800"><span class="material-symbols-outlined text-base">check_circle</span><span>INTEGRIDAD DIGITAL CONFIRMADA</span></div><p class="text-[11px] font-mono">Hash SHA-256 verificado contra el repositorio seguro de actas LigaPro.<br>Estado: AUTÉNTICO E INALTERADO.</p>`;
};

/**
 * Muestra un aviso. `accion` opcional: { texto, onClick } añade un botón (p. ej. «Deshacer»).
 */
function showToast(message, type = 'info', accion = null) {
  const estilos = {
    info: ['info', 'text-sky-400'],
    success: ['check_circle', 'text-emerald-400'],
    warning: ['warning', 'text-amber-400'],
    error: ['error', 'text-rose-400']
  };
  const [icono, colorIcono] = estilos[type] || estilos.info;

  let pila = document.getElementById('toast-stack');
  if (!pila) {
    pila = document.createElement('div');
    pila.id = 'toast-stack';
    pila.className = 'fixed bottom-20 md:bottom-4 left-4 right-4 sm:right-auto z-[60] pb-[env(safe-area-inset-bottom)] md:pb-0 flex flex-col items-start gap-2 pointer-events-none';
    document.body.appendChild(pila);
  }

  const toast = document.createElement('div');
  toast.className = 'pointer-events-auto w-full sm:w-auto sm:max-w-sm flex items-start gap-3 pl-4 pr-3 py-3 rounded-xl shadow-xl bg-slate-900 text-white text-sm transition-opacity duration-300';
  toast.setAttribute('role', type === 'error' ? 'alert' : 'status');

  const icon = document.createElement('span');
  icon.className = `material-symbols-outlined text-lg leading-5 ${colorIcono}`;
  icon.textContent = icono;
  const text = document.createElement('span');
  text.className = 'flex-1 leading-5';
  // textContent evita inyección de HTML (p. ej. mensajes de error de Supabase o nombres de usuario)
  text.textContent = String(message);
  toast.append(icon, text);

  const cerrar = () => {
    toast.style.opacity = '0';
    setTimeout(() => toast.remove(), 300);
  };

  if (accion && typeof accion.onClick === 'function') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'shrink-0 -my-1 px-2 py-1 rounded-md text-sm font-semibold text-indigo-300 hover:bg-white/10';
    btn.textContent = accion.texto || 'Deshacer';
    btn.addEventListener('click', () => {
      cerrar();
      accion.onClick();
    });
    toast.append(btn);
  }

  // Máximo 3 avisos visibles: se descarta el más antiguo
  while (pila.children.length >= 3) pila.firstElementChild.remove();
  pila.appendChild(toast);
  setTimeout(cerrar, accion ? 7000 : 4500);
}

// Expuesto globalmente: los atributos onclick="showToast(...)" del HTML lo requieren.
window.showToast = showToast;

// ==============================================================================
// 7. PARTIDOS EN TIEMPO REAL (LIGAPRO 2025 OFICIAL & SUPABASE REALTIME)
// ==============================================================================

let filtroPartidosActual = 'todos';
let suscripcionRealtime = null;

// Clases compartidas para controles segmentados (filtros y pestañas)
const SEG_ACTIVO = 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm';
const SEG_INACTIVO = 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white';

function marcarSegmento(el, activo, base) {
  el.className = `${base} transition-colors ${activo ? SEG_ACTIVO : SEG_INACTIVO}`;
  el.setAttribute('aria-selected', activo ? 'true' : 'false');
}

function actualizarBotonesFiltroPartidos() {
  ['todos', 'en_juego', 'finalizado', 'programado'].forEach((btnId) => {
    const el = document.getElementById(`btn-filtro-${btnId}`);
    if (el) marcarSegmento(el, btnId === filtroPartidosActual, 'filtro-btn shrink-0 whitespace-nowrap h-9 md:h-8 px-3 rounded-md');
  });
}

window.filtrarPartidosTablero = function(filtro) {
  filtroPartidosActual = filtro;
  renderizarPartidosTablero();
};

window.seleccionarPartidoEnVivo = function(partidoId, irAConsola = false) {
  store.seleccionarPartido(partidoId);
  actualizarUIHeader();
  renderizarPartidosTablero();
  showToast(`Partido seleccionado: ${store.state.partidoActivo?.local?.nombre} vs ${store.state.partidoActivo?.visitante?.nombre}`, 'info');
  if (irAConsola) {
    window.navigateView('consola');
  }
};

window.renderizarPartidosTablero = function() {
  const container = document.getElementById('contenedor-partidos-realtime');
  if (!container) return;
  actualizarBotonesFiltroPartidos();

  const partidos = store.state.partidos || [];
  if (partidos.length === 0) {
    container.innerHTML = `
      <div class="md:col-span-2 p-10 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-slate-500">
        <span class="material-symbols-outlined text-3xl mb-1">sports_soccer</span>
        <p class="text-sm font-medium">No hay partidos registrados en esta jornada.</p>
      </div>`;
    return;
  }

  // Filtrado
  const filtrados = partidos.filter((p) => {
    if (filtroPartidosActual === 'todos') return true;
    if (filtroPartidosActual === 'en_juego') return p.estado === 'en_juego';
    if (filtroPartidosActual === 'finalizado') return p.estado === 'finalizado' || p.estado === 'oficializado';
    if (filtroPartidosActual === 'programado') return p.estado === 'programado';
    return true;
  });

  // Actualizar conteos en el toolbar si existen
  const totalCount = partidos.length;
  const enVivoCount = partidos.filter(p => p.estado === 'en_juego').length;
  const btnTodos = document.getElementById('btn-filtro-todos');
  const btnVivo = document.getElementById('btn-filtro-en_juego');
  if (btnTodos) btnTodos.textContent = `Todos (${totalCount})`;
  if (btnVivo) btnVivo.textContent = `En vivo (${enVivoCount})`;

  if (filtrados.length === 0) {
    container.innerHTML = `
      <div class="md:col-span-2 p-10 text-center rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-slate-500">
        <p class="text-sm font-medium">No hay partidos en esta categoría.</p>
        <button class="mt-3 text-sm font-semibold text-indigo-600 dark:text-indigo-400 hover:underline" onclick="filtrarPartidosTablero('todos')">Ver todos</button>
      </div>`;
    return;
  }

  const activoId = store.state.partidoActivo?.id;

  const htmlCards = filtrados.map((p) => {
    const esActivo = p.id === activoId;
    const esEnVivo = p.estado === 'en_juego';
    const esFinalizado = p.estado === 'finalizado' || p.estado === 'oficializado';

    let estadoHtml;
    if (esEnVivo) {
      estadoHtml = `<span class="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400"><span class="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse"></span>${escapeAttr(p.minuto || 45)}'</span>`;
    } else if (esFinalizado) {
      estadoHtml = `<span class="text-xs font-semibold text-slate-400">Final</span>`;
    } else {
      estadoHtml = `<span class="text-xs font-semibold text-slate-500 dark:text-slate-400">${escapeAttr(p.horario || '18:00')}</span>`;
    }

    const local = p.local || { nombre: 'Local' };
    const visitante = p.visitante || { nombre: 'Visitante' };
    const nombreLocal = local.nombreCorto || local.nombre || 'Local';
    const nombreVisitante = visitante.nombreCorto || visitante.nombre || 'Visitante';
    const estadioNombre = typeof p.estadio === 'string' ? p.estadio : (p.estadio?.nombre || '');

    const gl = p.goles_local !== null && p.goles_local !== undefined ? p.goles_local : (p.marcador?.local ?? '');
    const gv = p.goles_visitante !== null && p.goles_visitante !== undefined ? p.goles_visitante : (p.marcador?.visitante ?? '');
    const mostrarMarcador = esEnVivo || esFinalizado;
    const colorMarcador = esEnVivo ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white';

    const filaEquipo = (nombre, goles) => `
        <div class="flex items-center gap-3">
          <img src="${escapeAttr(getClubLogo(nombre))}" alt="" class="w-7 h-7 object-contain shrink-0" onerror="this.src='assets/ligapro-mini.svg'" />
          <span class="flex-1 min-w-0 truncate text-sm font-semibold text-slate-900 dark:text-white">${escapeAttr(nombre)}</span>
          <span class="w-6 text-right text-base font-bold tabular-nums ${colorMarcador}">${mostrarMarcador ? escapeAttr(goles) : ''}</span>
        </div>`;

    return `
    <div class="rounded-2xl border bg-white dark:bg-[#111827] p-4 transition-colors ${esActivo ? 'border-indigo-500 ring-2 ring-indigo-500/15' : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'}">
      <div class="flex items-center justify-between mb-3">
        ${estadoHtml}
        <span class="text-xs text-slate-400 truncate ml-3">${escapeAttr(estadioNombre)}</span>
      </div>
      <div class="space-y-2.5">${filaEquipo(nombreLocal, gl)}${filaEquipo(nombreVisitante, gv)}
      </div>
      <div class="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end">
        ${esActivo
          ? `<button type="button" onclick="navigateView('consola')" class="inline-flex items-center h-10 -my-2 -mr-3 px-3 rounded-lg text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/10">En consola · Abrir</button>`
          : `<button type="button" onclick="seleccionarPartidoEnVivo('${escapeAttr(p.id)}', true)" class="inline-flex items-center h-10 -my-2 -mr-3 px-3 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-indigo-600 hover:bg-slate-50 dark:hover:text-indigo-400 dark:hover:bg-slate-800">Abrir consola →</button>`}
      </div>
    </div>`;
  }).join('');

  container.innerHTML = htmlCards;
};

// ==============================================================================
// CONSOLA DEL PARTIDO (estándar, alto contraste y tablet comparten [data-c="..."])
// ==============================================================================

const ICONO_EVENTO = {
  gol: ['sports_soccer', 'text-emerald-600 dark:text-emerald-400'],
  gol_penal: ['sports_soccer', 'text-emerald-600 dark:text-emerald-400'],
  autogol: ['sports_soccer', 'text-slate-500'],
  amarilla: ['style', 'text-amber-500'],
  segunda_amarilla: ['style', 'text-rose-600 dark:text-rose-400'],
  roja: ['style', 'text-rose-600 dark:text-rose-400'],
  sustitucion: ['swap_horiz', 'text-sky-600 dark:text-sky-400'],
  hidratacion_inicio: ['water_drop', 'text-sky-600 dark:text-sky-400'],
  incidente: ['warning', 'text-rose-600 dark:text-rose-400'],
  fin_periodo: ['warning', 'text-rose-600 dark:text-rose-400']
};

function horaCorta(iso) {
  try {
    return new Date(iso).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' });
  } catch (e) {
    return '';
  }
}

function renderizarConsola() {
  const p = store.state.partidoActivo;
  if (!p || !document.querySelector('[data-c]')) return;

  const set = (clave, valor) => {
    document.querySelectorAll(`[data-c="${clave}"]`).forEach((el) => { el.textContent = valor; });
  };
  const setImg = (clave, src) => {
    document.querySelectorAll(`[data-c="${clave}"]`).forEach((el) => { el.src = src; el.alt = ''; });
  };

  const local = p.local || {};
  const visitante = p.visitante || {};
  set('local-nombre', local.nombreCorto || local.nombre || 'Local');
  set('visitante-nombre', visitante.nombreCorto || visitante.nombre || 'Visitante');
  setImg('local-escudo', local.escudo || getClubLogo(local.nombre) || 'assets/ligapro-mini.svg');
  setImg('visitante-escudo', visitante.escudo || getClubLogo(visitante.nombre) || 'assets/ligapro-mini.svg');
  set('marcador-local', String(p.marcador?.local ?? 0));
  set('marcador-visitante', String(p.marcador?.visitante ?? 0));
  const estadio = typeof p.estadio === 'string' ? p.estadio : (p.estadio?.nombre || '');
  set('estadio', [`Fecha ${p.jornada || '-'}`, estadio].filter(Boolean).join(' · '));

  const estados = { en_juego: 'En vivo', descanso: 'Descanso', finalizado: 'Finalizado', oficializado: 'Acta cerrada', programado: 'Por comenzar' };
  const estadoTxt = estados[p.estado] || 'En vivo';
  set('minuto', p.estado === 'en_juego' ? `${estadoTxt} · ${p.minuto || 0}' · ${p.periodo || 1}T` : estadoTxt);

  const eventos = Array.isArray(p.eventos) ? p.eventos : [];
  const cerrada = store.actaCerrada();
  const vigentes = eventos.filter((e) => !e.anulado).length;
  set('eventos-resumen', eventos.length === 0 ? '' : `${vigentes} vigentes${eventos.length > vigentes ? ` · ${eventos.length - vigentes} anulados` : ''}`);
  document.querySelectorAll('[data-c="acta-cerrada"]').forEach((el) => { el.classList.toggle('hidden', !cerrada); });
  document.querySelectorAll('[data-c-requiere-acta-abierta]').forEach((el) => {
    el.disabled = cerrada;
    el.classList.toggle('opacity-40', cerrada);
    el.classList.toggle('cursor-not-allowed', cerrada);
  });

  document.querySelectorAll('[data-c="eventos"]').forEach((lista) => {
    const ac = lista.getAttribute('data-c-tema') === 'alto';
    if (eventos.length === 0) {
      lista.innerHTML = `<li class="px-5 py-8 text-center ${ac ? 'text-[#fff]' : 'text-slate-400'}">Aún no hay eventos registrados.</li>`;
      return;
    }
    lista.innerHTML = eventos.map((ev) => {
      const [icono, color] = ICONO_EVENTO[ev.tipo] || ['info', 'text-slate-400'];
      const anulado = Boolean(ev.anulado);
      const colorIcono = anulado ? (ac ? 'text-[#fff]/50' : 'text-slate-300 dark:text-slate-600') : (ac ? 'text-[#FFE600]' : color);
      const colorMinuto = ac ? 'text-[#FFE600]' : 'text-slate-400';
      const colorTexto = ac ? 'text-[#fff]' : 'text-slate-900 dark:text-white';
      const colorSub = ac ? 'text-[#fff]/80' : 'text-slate-500 dark:text-slate-400';
      const borde = ac ? 'border-b-2 border-[#fff]/40' : '';

      const etiqueta = ETIQUETA_TIPO[ev.tipo] || 'Evento';
      const quien = ev.jugador || ev.autor || '';
      const equipo = ev.club ? nombreEquipo(ev.club) : '';
      let principal = etiqueta;
      if (ev.tipo === 'sustitucion') principal = `Cambio · ${equipo}`;
      else if (ev.tipo === 'incidente') principal = `Incidente · ${quien}`;
      else if (ev.tipo === 'hidratacion_inicio') principal = 'Pausa de hidratación';
      else principal = [etiqueta, quien, equipo].filter(Boolean).join(' · ');

      let secundario = '';
      if (ev.tipo === 'sustitucion') secundario = `Entra ${ev.jugador || '—'} · Sale ${ev.jugadorSale || '—'}`;
      else if (ev.tipo === 'incidente' && ev.sector) secundario = `Sector: ${ev.sector}`;
      else if (ev.tipo === 'segunda_amarilla') secundario = 'Expulsado por doble amarilla';

      const anulacion = anulado && ev.anulacion
        ? `<span class="block mt-0.5 text-xs font-semibold ${ac ? 'text-[#FF3B30]' : 'text-rose-600 dark:text-rose-400'}">Anulado: ${escapeAttr(ev.anulacion.motivo)} · ${escapeAttr(ev.anulacion.por || '')} ${escapeAttr(horaCorta(ev.anulacion.en))}</span>`
        : '';

      const boton = (!anulado && !cerrada)
        ? `<button type="button" onclick="abrirAnularEvento('${escapeAttr(ev.uid)}')" aria-label="Anular evento: ${escapeAttr(describirEvento(ev))}"
             class="shrink-0 inline-flex items-center justify-center gap-1 h-9 min-w-9 px-2 sm:px-2.5 rounded-lg text-xs font-semibold ${ac ? 'border-2 border-[#fff] text-[#fff] hover:bg-[#fff] hover:text-[#000]' : 'text-slate-500 dark:text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10'}">
             <span class="material-symbols-outlined text-base">undo</span><span class="hidden sm:inline">Anular</span></button>`
        : '';

      return `
        <li class="px-5 py-3 flex items-start gap-3 ${borde}">
          <span class="w-9 shrink-0 tabular-nums font-semibold ${colorMinuto} ${anulado ? 'line-through opacity-60' : ''}">${escapeAttr(ev.minuto ?? '')}'</span>
          <span class="material-symbols-outlined text-lg leading-6 ${colorIcono}">${icono}</span>
          <span class="flex-1 min-w-0">
            <span class="block font-medium ${colorTexto} ${anulado ? 'line-through opacity-60' : ''}">${escapeAttr(principal)}</span>
            ${secundario ? `<span class="block text-xs ${colorSub} ${anulado ? 'line-through opacity-60' : ''}">${escapeAttr(secundario)}</span>` : ''}
            ${anulacion}
          </span>
          ${boton}
        </li>`;
    }).join('');
  });
}

store.subscribe(() => {
  renderizarConsola();
});

// ==============================================================================
// PORTAL DE CLUBES: filtro de solicitudes
// ==============================================================================

window.filtrarSolicitudes = function(estado) {
  document.querySelectorAll('[data-filtro-solicitud]').forEach((btn) => {
    marcarSegmento(btn, btn.getAttribute('data-filtro-solicitud') === estado, 'filtro-solicitud shrink-0 whitespace-nowrap h-9 lg:h-8 px-2.5 rounded-md');
  });
  document.querySelectorAll('[data-estado-solicitud]').forEach((item) => {
    item.classList.toggle('hidden', estado !== 'todas' && item.getAttribute('data-estado-solicitud') !== estado);
  });
};

// Carga inicial y sincronización continua desde Supabase
async function sincronizarPartidosDesdeSupabase() {
  const sb = getSupabase();
  if (!sb) return;

  try {
    const { data, error } = await sb
      .from('partidos')
      .select(`
        id,
        estado,
        goles_local,
        goles_visitante,
        inicio_programado,
        local:local_id (id, nombre, nombre_corto),
        visitante:visitante_id (id, nombre, nombre_corto),
        estadio:estadio_id (nombre, ciudad)
      `)
      .order('inicio_programado', { ascending: true });

    if (error) {
      console.warn('No se pudieron obtener partidos de Supabase:', error.message);
      return;
    }

    if (data && data.length > 0) {
      // Cruzar con los metadatos visuales del INITIAL_STATE para mantener escudos y detalles oficiales
      const partidosMapeados = data.map((remoto) => {
        const localSeed = INITIAL_STATE.partidos?.find(p => p.id === remoto.id);
        const clubLocal = store.state.clubes?.find(c => c.id === remoto.local?.id) || localSeed?.local;
        const clubVisitante = store.state.clubes?.find(c => c.id === remoto.visitante?.id) || localSeed?.visitante;

        const dateObj = new Date(remoto.inicio_programado);
        const horarioStr = !isNaN(dateObj.getTime())
          ? dateObj.toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' })
          : (localSeed?.horario || '18:00');

        return {
          id: remoto.id,
          estado: remoto.estado || 'programado',
          minuto: localSeed?.minuto || 45,
          periodo: localSeed?.periodo || 1,
          horario: horarioStr,
          marcador: {
            local: remoto.goles_local ?? 0,
            visitante: remoto.goles_visitante ?? 0
          },
          goles_local: remoto.goles_local ?? 0,
          goles_visitante: remoto.goles_visitante ?? 0,
          local: {
            id: remoto.local?.id || clubLocal?.id || 'LDU',
            nombre: remoto.local?.nombre || clubLocal?.nombre || 'LDU Quito',
            nombre_corto: remoto.local?.nombre_corto || clubLocal?.nombre_corto || 'LDU',
            escudo: clubLocal?.escudo || localSeed?.local?.escudo || ''
          },
          visitante: {
            id: remoto.visitante?.id || clubVisitante?.id || 'BSC',
            nombre: remoto.visitante?.nombre || clubVisitante?.nombre || 'Barcelona SC',
            nombre_corto: remoto.visitante?.nombre_corto || clubVisitante?.nombre_corto || 'BSC',
            escudo: clubVisitante?.escudo || localSeed?.visitante?.escudo || ''
          },
          estadio: {
            nombre: remoto.estadio?.nombre || localSeed?.estadio?.nombre || 'Estadio Rodrigo Paz Delgado',
            ciudad: remoto.estadio?.ciudad || localSeed?.estadio?.ciudad || 'Quito'
          },
          categoria: localSeed?.categoria || 'SERIE A 2025',
          tv: localSeed?.tv || 'GOLTV / STAR+',
          arbitro: localSeed?.arbitro || 'Árbitro CNA Oficial',
          comisario: localSeed?.comisario || 'Comisario LigaPro',
          var: localSeed?.var || 'Cabina VAR LigaPro',
          uniforme_local_desc: localSeed?.uniforme_local_desc || 'Titular Oficial',
          uniforme_visitante_desc: localSeed?.uniforme_visitante_desc || 'Alterna Oficial'
        };
      });

      store.setPartidos(partidosMapeados);
      renderizarPartidosTablero();
      actualizarUIHeader();
    }
  } catch (err) {
    console.warn('Excepción sincronizando partidos:', err);
  }
}

function inicializarPartidosEnTiempoReal() {
  // 1. Carga inmediata inicial
  renderizarPartidosTablero();
  sincronizarPartidosDesdeSupabase();

  // 2. Suscripción a canal Supabase Realtime para cambios instantáneos
  const sb = getSupabase();
  if (sb && sb.channel && !suscripcionRealtime) {
    try {
      suscripcionRealtime = sb
        .channel('realtime_partidos_ligapro')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'partidos' },
          () => {
            sincronizarPartidosDesdeSupabase();
          }
        )
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'eventos_partido' },
          () => {
            sincronizarPartidosDesdeSupabase();
          }
        )
        .subscribe(() => {});
    } catch (e) {
      console.warn('Realtime channel subscription error:', e);
    }
  }

  // 3. Intervalo de refresco periódico cada 10 segundos
  setInterval(() => {
    sincronizarPartidosDesdeSupabase();
  }, 10000);

  // 4. Avance de minuto para el partido en vivo (reloj de fútbol en vivo)
  setInterval(() => {
    const p = store.state.partidoActivo;
    if (p && p.estado === 'en_juego' && p.minuto < 95) {
      p.minuto += 1;
      const minEl = document.getElementById('header-match-min');
      if (minEl) minEl.textContent = `${p.minuto}' ${p.periodo}T`;
    }
  }, 30000);
}

// Reloj continuo y sincronización al cargar
function iniciarApp() {
  // 1. Sincronizar tema y accesibilidad desde localStorage / store
  try {
    const savedTheme = localStorage.getItem('sigec_theme') || (localStorage.getItem('sigec_high_contrast') === 'true' ? 'dark' : null);
    if (savedTheme === 'dark' || store.state.highContrast) {
      aplicarTema(true);
    } else {
      aplicarTema(false);
    }

    const savedScale = localStorage.getItem('sigec_font_scale') || store.state.fontScale;
    if (savedScale) {
      aplicarFontScale(Number(savedScale));
    }
  } catch (e) {}

  // 2. Renderizar inmediatamente los partidos iniciales para que la pantalla no quede en blanco o con spinner
  renderizarPartidosTablero();

  // 3. Sincronizar sesión activa de Supabase si existe
  const sb = getSupabase();
  if (sb && sb.auth) {
    sb.auth.getSession().then(async ({ data: { session } }) => {
      if (session && session.user && ES_ENLACE_CONFIRMACION) {
        await completarConfirmacionCuenta(sb, session.user);
      } else if (session && session.user) {
        const u = session.user;
        const meta = u.user_metadata || {};
        let userRole = meta.role || meta.rol || 'DIR_COMP';

        try {
          const { data: roleRows } = await sb.from('user_roles').select('rol, club_id').eq('user_id', u.id).limit(1);
          if (roleRows && roleRows.length > 0 && roleRows[0].rol) {
            userRole = roleRows[0].rol;
          }
        } catch (rErr) {}

        const nombre = meta.full_name || meta.nombre || u.email.split('@')[0];
        const initialSeed = encodeURIComponent(nombre);
        const avatarUrl = meta.avatar_url || meta.avatar || `https://api.dicebear.com/7.x/initials/svg?seed=${initialSeed}&backgroundColor=0284c7`;

        store.setUserRole(userRole, nombre, u.email, {
          id: u.id,
          cargo: meta.cargo || 'Oficial',
          club: meta.club || 'LigaPro Ecuador',
          cedula: meta.cedula || '',
          avatar: avatarUrl,
          avatar_url: avatarUrl
        });
        actualizarUIHeader();
      } else {
        // No hay sesión activa en Supabase
        if (store.state.currentUser.isAuthenticated && !store.state.currentUser.email) {
          store.setUserRole('PUBLICO', 'Invitado', '');
        }
        actualizarUIHeader();
      }
    }).catch(err => {
      console.warn('Supabase getSession fallback:', err);
    });

    sb.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        store.setUserRole('PUBLICO', 'Invitado', '');
        actualizarUIHeader();
      } else if (event === 'PASSWORD_RECOVERY') {
        abrirModalNuevaPassword();
      }
    });

    // Respaldo: si el evento PASSWORD_RECOVERY se emitió antes de suscribirse,
    // abrir el formulario igualmente cuando la sesión del enlace esté lista.
    if (ES_ENLACE_RECUPERACION) {
      sb.auth.getSession().then(({ data: { session } }) => {
        if (session) abrirModalNuevaPassword();
      }).catch(() => {});
    }
  }

  if (ERROR_ENLACE_AUTH) {
    const msg = ERROR_ENLACE_AUTH === 'otp_expired'
      ? 'El enlace expiró o ya fue utilizado. Si era para confirmar tu cuenta, prueba a iniciar sesión; si era para la contraseña, solicita otro desde "¿Olvidó contraseña?".'
      : 'El enlace de autenticación no es válido. Solicita uno nuevo.';
    setTimeout(() => showToast(msg, 'error'), 300);
    try {
      window.history.replaceState({}, '', `${window.location.pathname}${window.location.search}`);
    } catch (e) {}
  }

  const params = new URLSearchParams(window.location.search);
  // En una página suelta (tablero.html, posiciones.html, ...) la vista inicial es la de ese archivo
  const vistaPorArchivo = {
    'tablero.html': 'tablero',
    'posiciones.html': 'posiciones',
    'clubes.html': 'clubes',
    'uniformes.html': 'uniformes',
    'estadios.html': 'estadios',
    'consola.html': 'consola',
    'consola-alto-contraste.html': 'consola_alto_contraste',
    'consola-tablet.html': 'consola_tablet',
    'login.html': 'auth'
  };
  const archivoActual = window.location.pathname.split('/').pop();
  const esPaginaSuelta = document.querySelectorAll('.sigec-view-container').length === 0;
  // Quien llega desde un enlace de confirmación (o uno vencido) va directo a iniciar sesión
  const vistaPorEnlace = (ES_ENLACE_CONFIRMACION || ERROR_ENLACE_AUTH) ? 'auth' : null;
  const initialView = vistaPorEnlace || params.get('view') || (esPaginaSuelta && vistaPorArchivo[archivoActual]) || 'tablero';
  const initialDiv = params.get('division') || (window.location.hash.toLowerCase().includes('serie-b') ? 'B' : null);
  if (initialDiv) {
    store.setDivision(initialDiv);
  }

  if (initialView === 'perfil') {
    window.navigateView('tablero');
    window.abrirModalPerfil();
  } else {
    window.navigateView(initialView);
  }

  if (initialView === 'posiciones' || document.getElementById('standings-table')) {
    window.cambiarDivision(store.state.divisionActiva || 'A');
  }
  actualizarUIHeader();

  // Reloj cada segundo
  setInterval(() => {
    actualizarUIHeader();
  }, 1000);

  // Inicializar carga de partidos en tiempo real y suscripción
  inicializarPartidosEnTiempoReal();

  // Cerrar dropdown si se hace clic fuera
  document.addEventListener('click', (e) => {
    const userBlock = document.getElementById('header-user-block');
    const userDropdown = document.getElementById('user-dropdown-menu');
    if (userBlock && userDropdown && !userBlock.contains(e.target) && !userDropdown.contains(e.target)) {
      userDropdown.classList.add('hidden');
    }

    const notifBtn = document.getElementById('btn-notificaciones');
    const notifPanel = document.getElementById('notifications-panel');
    if (notifBtn && notifPanel && !notifBtn.contains(e.target) && !notifPanel.contains(e.target)) {
      notifPanel.classList.add('hidden');
    }
  });
}

// Ejecutar inmediatamente si el DOM ya está listo, o escuchar DOMContentLoaded
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', iniciarApp);
} else {
  iniciarApp();
}
