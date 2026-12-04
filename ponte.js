// Caixa Cozinha do Ave — ponte entre a app e o Firebase.
// A app chama claude.use('db' | 'downloads' | 'mcp'). Este ficheiro (normal, não-módulo)
// define essa função logo no arranque; a parte do Firebase chega depois em firebase-ponte.js.
(function () {
  var resolver, falhou = false;
  var pronto = new Promise(function (r) { resolver = r; });
  window.__cdaPonte = function (impl) { resolver(impl); };

  var cfg = window.FIREBASE_CONFIG || {};
  var configurado = cfg.apiKey && cfg.apiKey !== 'COLE_AQUI' && cfg.projectId;
  if (!configurado) { falhou = true; resolver(null); }

  // Se o módulo do Firebase não carregar (sem internet na 1.ª vez, bloqueado…), a app segue só com os dados locais.
  window.__cdaCarregado = false;
  setTimeout(function () { if (!window.__cdaCarregado && !falhou) { falhou = true; resolver(null); } }, 12000);

  function descarregar(o) {
    return new Promise(function (ok) {
      var url = URL.createObjectURL(o.data), a = document.createElement('a');
      a.href = url; a.download = o.filename || 'ficheiro';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      ok({ ok: true });
    });
  }

  window.claude = {
    use: async function (nome) {
      if (nome === 'downloads') return { save: descarregar };
      if (nome === 'db') { var p = await pronto; return p ? p.db() : null; }
      return null; // 'mcp' (Drive): a cópia para o Drive passa a ser feita pelo Apps Script
    }
  };

  if (!configurado) {
    document.addEventListener('DOMContentLoaded', function () {
      var b = document.createElement('div');
      b.textContent = '⚠️ Falta configurar o Firebase (ficheiro firebase-config.js). A app está a funcionar só neste aparelho.';
      b.style.cssText = 'pointer-events:none;opacity:.9;position:fixed;left:0;right:0;top:0;z-index:99999;background:#b00020;color:#fff;padding:10px 14px;font:15px system-ui,sans-serif;text-align:center';
      document.body.appendChild(b);
    });
  }
})();
