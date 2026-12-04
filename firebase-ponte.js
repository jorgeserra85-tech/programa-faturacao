// Cozinha do Ave — ligação ao Firebase (Auth + Firestore).
// Expõe à app a mesma interface que ela já usava: db.doc(caminho) e db.collection(nome),
// com set / delete / get / onSnapshot.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, sendPasswordResetEmail
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {
  getFirestore, doc, collection, setDoc, deleteDoc, getDoc, onSnapshot
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

window.__cdaCarregado = true;
const cfg = window.FIREBASE_CONFIG || {};
if (cfg.apiKey && cfg.apiKey !== 'COLE_AQUI' && cfg.projectId) arrancar();

function arrancar() {
  const app = initializeApp(cfg);
  const auth = getAuth(app);
  const fs = getFirestore(app);

  // ---- O Firestore não aceita listas dentro de listas nem "undefined": converter à ida e à volta.
  const ARR = '_arr_';
  const codificar = v => {
    if (Array.isArray(v)) return v.map(x => Array.isArray(x) ? { [ARR]: codificar(x) } : codificar(x));
    if (v && typeof v === 'object') { const o = {}; for (const k in v) if (v[k] !== undefined) o[k] = codificar(v[k]); return o; }
    return v;
  };
  const descodificar = v => {
    if (Array.isArray(v)) return v.map(descodificar);
    if (v && typeof v === 'object') {
      const ks = Object.keys(v);
      if (ks.length === 1 && ks[0] === ARR) return descodificar(v[ARR]);
      const o = {}; for (const k of ks) o[k] = descodificar(v[k]); return o;
    }
    return v;
  };
  const limpar = d => codificar(JSON.parse(JSON.stringify(d === undefined ? null : d)));

  const erro = e => ({ code: e && e.code === 'permission-denied' ? 'revoked' : (e && e.code) || 'erro', message: e && e.message });
  const embrulharDoc = s => ({ id: s.id, exists: s.exists(), data: () => (s.exists() ? descodificar(s.data()) : undefined) });

  // Ignora os primeiros instantâneos vindos só da cache local (evita que a app julgue que o servidor está vazio).
  function ouvir(ref, ehColecao, cb, cbErro) {
    let servidor = false, ultimo = null;
    return onSnapshot(ref, { includeMetadataChanges: true }, s => {
      if (s.metadata.fromCache && !servidor) return;
      const primeiro = !servidor; servidor = true;
      if (ehColecao) {
        if (!primeiro && s.docChanges().length === 0) return; // só mudou o estado de envio
        cb({ empty: s.empty, size: s.size, docs: s.docs.map(embrulharDoc) });
      } else {
        const w = embrulharDoc(s), j = JSON.stringify([w.exists, s.exists() ? s.data() : null]);
        if (!primeiro && j === ultimo) return;
        ultimo = j; cb(w);
      }
    }, e => { if (e && e.code === 'permission-denied') mostrarSemAcesso(); cbErro && cbErro(erro(e)); });
  }

  const db = {
    doc(caminho) {
      const ref = doc(fs, caminho);
      return {
        id: ref.id,
        set: d => setDoc(ref, limpar(d)).catch(e => { throw erro(e); }),
        delete: () => deleteDoc(ref).catch(e => { throw erro(e); }),
        get: () => getDoc(ref).then(embrulharDoc, e => { throw erro(e); }),
        onSnapshot: (cb, cbErro) => ouvir(ref, false, cb, cbErro)
      };
    },
    collection(nome) {
      const ref = collection(fs, nome);
      return { onSnapshot: (cb, cbErro) => ouvir(ref, true, cb, cbErro) };
    }
  };

  // ---- Entrar: a app só recebe a base de dados depois de a pessoa entrar com a conta da equipa.
  let entregue = false;
  onAuthStateChanged(auth, u => {
    if (u) {
      esconderLogin();
      if (!entregue) { entregue = true; window.__cdaPonte({ db: () => db }); }
    } else {
      if (entregue) { location.reload(); return; } // saiu: recomeçar limpo
      mostrarLogin();
    }
  });
  window.cdaSair = () => signOut(auth);

  // ---- Ecrã de entrada (simples, por cima da app)
  let caixa = null;
  function estilo() {
    if (document.getElementById('cda-login-css')) return;
    const s = document.createElement('style'); s.id = 'cda-login-css';
    s.textContent = `#cda-login{position:fixed;inset:0;z-index:100000;background:rgba(20,16,12,.92);display:flex;align-items:center;justify-content:center;padding:16px;font:16px system-ui,-apple-system,Segoe UI,sans-serif}
#cda-login form{background:#fff;color:#222;border-radius:14px;padding:22px;width:100%;max-width:360px;box-shadow:0 10px 40px rgba(0,0,0,.4)}
#cda-login h2{margin:0 0 4px;font-size:22px}#cda-login p{margin:0 0 14px;color:#666;font-size:14px}
#cda-login label{display:block;font-size:14px;margin:10px 0 4px;color:#444}
#cda-login input{width:100%;box-sizing:border-box;padding:12px;font-size:17px;border:1px solid #ccc;border-radius:10px;background:#fff!important;color:#222!important;-webkit-text-fill-color:#222}
#cda-login .pw{position:relative;display:block}#cda-login .pw input{padding-right:52px}
#cda-login button.olho{position:absolute;right:4px;top:50%;transform:translateY(-50%);width:44px;height:44px;margin:0;padding:0;background:none!important;color:#555;font-size:20px;border:0;opacity:.45}#cda-login button.olho.on{opacity:1}
#cda-login button{width:100%;margin-top:16px;padding:14px;font-size:17px;border:0;border-radius:10px;background:#a0441c;color:#fff;font-weight:600}
#cda-login button.lnk{background:none;color:#a0441c;font-weight:400;font-size:14px;margin-top:8px;padding:6px}
#cda-login .er{color:#b00020;min-height:20px;margin-top:10px;font-size:14px}`;
    document.head.appendChild(s);
  }
  // "maria" -> cozinhadoave+maria@gmail.com ; o nome da conta principal -> cozinhadoave@gmail.com
  function paraEmail(v) {
    v = String(v || '').trim().toLowerCase();
    const base = String(window.LOGIN_BASE || '').trim().toLowerCase();
    if (v.includes('@') || !base.includes('@')) return v;
    const nome = v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9._-]/g, '');
    const [u, d] = base.split('@');
    return nome === u ? base : u + '+' + nome + '@' + d;
  }
  function mostrarLogin(msg) {
    estilo();
    if (!caixa) {
      caixa = document.createElement('div'); caixa.id = 'cda-login';
      caixa.innerHTML = `<form><h2 style="margin:0 0 6px"><img src="logo-v3-claro.png" alt="Cozinha do Ave" style="height:40px;width:auto;max-width:100%"></h2><p>Entre com a conta da equipa.</p>
        <label>Nome ou email<input name="e" type="text" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required></label>
        <label>Palavra-passe<span class="pw"><input name="p" type="password" autocomplete="current-password" required><button type="button" class="olho" aria-label="Mostrar palavra-passe">👁</button></span></label>
        <div class="er"></div><button>Entrar</button><button type="button" class="lnk">Esqueci-me da palavra-passe</button></form>`;
      document.body.appendChild(caixa);
      const f = caixa.querySelector('form'), er = caixa.querySelector('.er');
      const olho = caixa.querySelector('.olho');
      olho.onclick = () => { const v = f.p.type === 'password'; f.p.type = v ? 'text' : 'password'; olho.classList.toggle('on', v); olho.setAttribute('aria-label', v ? 'Esconder palavra-passe' : 'Mostrar palavra-passe'); };
      f.onsubmit = async ev => {
        ev.preventDefault(); er.textContent = 'A entrar…';
        try { await signInWithEmailAndPassword(auth, paraEmail(f.e.value), f.p.value); er.textContent = ''; f.p.type = 'password'; olho.classList.remove('on'); }
        catch (e) {
          const c = e && e.code;
          er.textContent = c === 'auth/too-many-requests' ? 'Demasiadas tentativas. Espere uns minutos.'
            : c === 'auth/network-request-failed' ? 'Sem internet. Tente de novo.'
            : 'Nome ou palavra-passe errados.';
        }
      };
      caixa.querySelector('.lnk').onclick = async () => {
        const em = f.e.value.trim() ? paraEmail(f.e.value) : ''; if (!em) { er.textContent = 'Escreva primeiro o nome ou email.'; return; }
        try { await sendPasswordResetEmail(auth, em); er.textContent = 'Enviámos um email para mudar a palavra-passe.'; }
        catch (e) { er.textContent = 'Não foi possível enviar. Confirme o email.'; }
      };
    }
    caixa.style.display = 'flex';
    if (msg) caixa.querySelector('.er').textContent = msg;
  }
  function esconderLogin() { if (caixa) caixa.style.display = 'none'; }

  let avisado = false;
  function mostrarSemAcesso() {
    if (avisado) return; avisado = true;
    const b = document.createElement('div');
    b.innerHTML = 'Esta conta não tem acesso aos dados da Cozinha do Ave. <button style="margin-left:8px;padding:6px 12px;border-radius:8px;border:0">Sair</button>';
    b.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:99999;background:#b00020;color:#fff;padding:10px 14px;font:15px system-ui,sans-serif;text-align:center';
    b.querySelector('button').onclick = () => signOut(auth);
    document.body.appendChild(b);
  }
}
