/**
 * Caixa Cozinha do Ave — cópia de segurança TOTAL para o Google Drive, todos os dias.
 *
 * O que guarda (num .zip por dia, na pasta CONFIG.PASTA_NOME):
 *   artigos.json      artigos, separadores, botões, funcionários, sala, definições
 *                     (dá para repor na caixa: Gestão › Definições › "Restaurar cópia")
 *   caixa-tudo.json   tudo o que está em "cx": artigos, mesas abertas, numeração, estado da caixa
 *   vendas/AAAA-MM.json  TODAS as vendas e o histórico, um ficheiro por mês
 *   resumo.txt        contagens e data da cópia
 *   programa/         o PROGRAMA completo, tirado do GitHub (site + pasta extras: arranque dos PCs,
 *                     imprimir-talao.bat, regras do Firebase, este script e LEIA-ME-CLAUDE.txt)
 *   => um só zip chega para pôr tudo a funcionar do zero, noutra conta.
 * Fica só com as últimas CONFIG.COPIAS_A_MANTER cópias; as mais antigas vão para o lixo do Drive.
 *
 * Para não gastar a quota grátis do Firebase (e não bloquear a caixa), as vendas antigas
 * ficam guardadas numa subpasta "arquivo-vendas" e só se voltam a ler da base de dados
 * os últimos CONFIG.DIAS_A_RELER dias. A 1.ª vez lê tudo.
 *
 * CÓPIA MANUAL (botão no Backoffice da caixa): Implementar > Nova implementação > App da Web,
 * "Executar como: Eu", "Quem tem acesso: Qualquer pessoa" > copiar o URL e colá-lo na caixa
 * (Backoffice > ☁️ Cópia de segurança agora). As manuais chamam-se ...-HHhMM-manual.zip e
 * também ficam só as últimas COPIAS_A_MANTER (não mexem nas diárias).
 *
 * PRIMEIRA VEZ: escolha a função "instalar" e carregue em ▶ Executar (autorize com a conta
 * dona do Firebase: cozinhadoavedrive@gmail.com).
 */
const CONFIG = {
  PROJECT_ID: 'programa-faturacao',                 // projeto Firebase da caixa
  PASTA_NOME: 'Caixa Cozinha do Ave - cópias',       // pasta no Drive (é criada se não existir)
  PASTA_ID: '',                                      // opcional: link/ID da pasta, se preferir uma pasta já existente
  COPIAS_A_MANTER: 15,
  HORA_COPIA: 4,                                     // 4 da manhã (hora de Lisboa)
  DIAS_A_RELER: 7,                                   // vendas destes últimos dias são relidas todos os dias (anulações, etc.)
  EMAIL_SE_FALHAR: '',                               // vazio = avisa a conta que instalou
  GITHUB: 'jorgeserra85-tech/programa-faturacao',     // repositório do programa
  SITE_URL: 'https://jorgeserra85-tech.github.io/programa-faturacao/'
};
const SITE_FICHEIROS = ['index.html', 'sw.js', 'manifest.webmanifest', 'firebase-config.js', 'firebase-ponte.js', 'ponte.js',
  'icone-c-192.png', 'icone-c-512.png', 'icone-c-maskable.png', 'icone-c-iphone.png', 'logo-v3-claro.png', 'logo-v3-escuro.png'];

// ------------------------------------------------------------------ instalação
function instalar() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'copiaDiaria').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('copiaDiaria').timeBased().everyDays(1).atHour(CONFIG.HORA_COPIA).inTimezone('Europe/Lisbon').create();
  copiaDiaria();
  Logger.log('Instalado: cópia todos os dias às ' + CONFIG.HORA_COPIA + 'h. Pasta: ' + pasta_().getUrl());
}

// para voltar a ler TODAS as vendas da base de dados na próxima cópia (normalmente não é preciso)
function releTudoNaProxima() { PropertiesService.getScriptProperties().deleteProperty('ARQ_OK'); Logger.log('Na próxima cópia lê tudo outra vez.'); }

// ------------------------------------------------------------------ cópia diária
function copiaDiaria() {
  for (let t = 1; ; t++) {
    try { return copia_(); }
    catch (e) {
      if (t >= 3) {
        try { MailApp.sendEmail(CONFIG.EMAIL_SE_FALHAR || Session.getEffectiveUser().getEmail(), '⚠️ Caixa Cozinha do Ave: a cópia de segurança falhou', 'Erro: ' + e + '\n\nAbra o Apps Script e veja em Execuções.'); } catch (x) {}
        throw e;
      }
      Utilities.sleep(30000 * t);
    }
  }
}

// ------------------------------------------------------------------ cópia manual (botão da caixa)
function doGet(e) {
  const out = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
  if (!e || !e.parameter || e.parameter.a !== 'copia') return out({ok: true, info: 'Cópias da Caixa Cozinha do Ave'});
  const p = PropertiesService.getScriptProperties(), ult = +(p.getProperty('ULT_MANUAL') || 0);
  if (Date.now() - ult < 120000) return out({ok: false, erro: 'Já foi feita uma cópia há menos de 2 minutos.'});
  p.setProperty('ULT_MANUAL', String(Date.now()));
  const lock = LockService.getScriptLock(); if (!lock.tryLock(5000)) return out({ok: false, erro: 'Já está a ser feita uma cópia. Tente daqui a pouco.'});
  try { return out(Object.assign({ok: true}, copia_(true))); }
  catch (x) { return out({ok: false, erro: String(x)}); }
  finally { lock.releaseLock(); }
}

function copia_(manual) {
  const dia = Utilities.formatDate(new Date(), 'Europe/Lisbon', 'yyyy-MM-dd');
  const pasta = pasta_(), arq = subpasta_(pasta, 'arquivo-vendas');
  const props = PropertiesService.getScriptProperties();

  // 1) "cx": artigos, mesas, numeração, estado
  const cx = {};
  lerColecao_('cx').forEach(o => { cx[o.id] = o; });

  // 2) vendas + histórico ("cxv"), guardadas por mês no arquivo
  let novos = [];
  if (props.getProperty('ARQ_OK') !== '1') {
    novos = lerColecao_('cxv');                                   // 1.ª vez: tudo
  } else {
    const dias = [];
    for (let i = 0; i < CONFIG.DIAS_A_RELER; i++) dias.push(Utilities.formatDate(new Date(Date.now() - i * 864e5), 'Europe/Lisbon', 'yyyy-MM-dd'));
    novos = consulta_('cxv', 'dia', dias).concat(consulta_('cxv', 'hd', dias));
  }
  novos = novos.filter(o => o.tipo !== 'bak');                    // as cópias diárias de artigos não interessam (já vão em artigos.json)
  const porMes = {};
  novos.forEach(o => { const m = String(o.dia || o.hd || '').slice(0, 7) || 'sem-data'; (porMes[m] = porMes[m] || []).push(o); });
  Object.keys(porMes).forEach(m => {
    const atual = lerArquivo_(arq, m);
    porMes[m].forEach(o => { atual[o.id] = o; });
    gravarArquivo_(arq, m, atual);
  });
  props.setProperty('ARQ_OK', '1');

  // 3) montar o zip com tudo
  const blobs = [], cont = {meses: 0, vendas: 0, hist: 0};
  const it = arq.getFiles(), meses = [];
  while (it.hasNext()) { const f = it.next(); const m = f.getName().match(/^vendas-(\d{4}-\d{2}|sem-data)\.json$/); if (m && !f.isTrashed()) meses.push([m[1], f]); }
  meses.sort((a, b) => a[0].localeCompare(b[0])).forEach(([m, f]) => {
    const txt = f.getBlob().getDataAsString('UTF-8');
    try { const j = JSON.parse(txt); Object.keys(j).forEach(k => { if (j[k].tipo === 'hist') cont.hist++; else cont.vendas++; }); } catch (e) {}
    blobs.push(Utilities.newBlob(txt, 'application/json', 'vendas/vendas-' + m + '.json')); cont.meses++;
  });
  if (cx.cat) blobs.push(Utilities.newBlob(JSON.stringify(semId_(cx.cat), null, 1), 'application/json', 'artigos.json'));
  blobs.push(Utilities.newBlob(JSON.stringify(cx, null, 1), 'application/json', 'caixa-tudo.json'));
  const mesas = Object.keys(cx).filter(k => /^m-/.test(k)).length;
  blobs.push(Utilities.newBlob([
    'Cópia de segurança TOTAL da Caixa Cozinha do Ave',
    'Data: ' + Utilities.formatDate(new Date(), 'Europe/Lisbon', 'dd-MM-yyyy HH:mm'),
    'Projeto Firebase: ' + CONFIG.PROJECT_ID,
    '',
    'Vendas guardadas: ' + cont.vendas + ' (em ' + cont.meses + ' ficheiro(s) por mês, pasta vendas/)',
    'Registos do histórico: ' + cont.hist,
    'Mesas abertas no momento da cópia: ' + mesas,
    'Artigos: ' + ((cx.cat && cx.cat.art) || []).length + ' · Funcionários: ' + ((cx.cat && cx.cat.func) || []).length,
    '',
    'Repor os artigos/sala/funcionários: na caixa, Gestão > Definições > "Restaurar cópia" e escolher artigos.json',
    'Repor as vendas: Gestão > Definições > "Repor vendas de uma cópia diária" e escolher vendas/*.json (+ caixa-tudo.json)',
    'O programa está em programa/ (ver programa/extras/LEIA-ME-CLAUDE.txt para pôr tudo a funcionar de novo).'
  ].join('\r\n'), 'text/plain', 'resumo.txt'));

  // 3b) o programa (GitHub): o repositório inteiro; se falhar, os ficheiros do site
  let prog = 0;
  try { prog = programa_(blobs); } catch (e) { Logger.log('Programa não foi copiado: ' + e); }
  if (!prog) blobs.push(Utilities.newBlob('ATENÇÃO: nesta cópia não foi possível copiar o programa do GitHub.', 'text/plain', 'programa/LEIA-ME.txt'));

  const nome = 'caixa-cozinha-do-ave-' + dia + (manual ? '-' + Utilities.formatDate(new Date(), 'Europe/Lisbon', "HH'h'mm") + '-manual' : '') + '.zip';
  const ex = pasta.getFilesByName(nome); while (ex.hasNext()) ex.next().setTrashed(true);
  pasta.createFile(Utilities.zip(blobs, nome));

  // 4) ficar só com as últimas N
  const zips = [], iz = pasta.getFiles();
  const padrao = manual ? /^caixa-cozinha-do-ave-\d{4}-\d{2}-\d{2}-\d{2}h\d{2}-manual\.zip$/ : /^caixa-cozinha-do-ave-\d{4}-\d{2}-\d{2}\.zip$/;
  while (iz.hasNext()) { const f = iz.next(); if (padrao.test(f.getName()) && !f.isTrashed()) zips.push(f); }
  zips.sort((a, b) => b.getName().localeCompare(a.getName()));
  const apagar = zips.slice(CONFIG.COPIAS_A_MANTER); apagar.forEach(f => f.setTrashed(true));
  Logger.log('Cópia guardada: ' + nome + ' · ' + cont.vendas + ' vendas · ' + apagar.length + ' cópia(s) antiga(s) apagada(s) · ' + pasta.getUrl());
  return {nome: nome, vendas: cont.vendas, programa: prog, pasta: pasta.getUrl()};
}

// ------------------------------------------------------------------ programa (GitHub)
function programa_(blobs) {
  for (const ramo of ['main', 'master']) {
    const r = UrlFetchApp.fetch('https://github.com/' + CONFIG.GITHUB + '/archive/refs/heads/' + ramo + '.zip', {muteHttpExceptions: true, followRedirects: true});
    if (r.getResponseCode() !== 200) continue;
    let n = 0;
    Utilities.unzip(r.getBlob().setContentType('application/zip')).forEach(b => {
      const nm = b.getName().replace(/^[^\/]+\//, '');            // tira a pasta "programa-faturacao-main/"
      if (!nm || /\/$/.test(nm)) return;
      blobs.push(b.setName('programa/' + nm)); n++;
    });
    if (n) return n;
  }
  // repositório privado ou GitHub em baixo: pelo menos os ficheiros do site
  let n = 0;
  SITE_FICHEIROS.forEach(f => { const r = UrlFetchApp.fetch(CONFIG.SITE_URL + f, {muteHttpExceptions: true}); if (r.getResponseCode() === 200) { blobs.push(r.getBlob().setName('programa/' + f)); n++; } });
  return n;
}

// ------------------------------------------------------------------ Drive
function pasta_() {
  const p = PropertiesService.getScriptProperties();
  const tenta = id => { if (!id) return null; const m = String(id).match(/[-\w]{25,}/); if (m) id = m[0]; try { const f = DriveApp.getFolderById(id); return f.isTrashed() ? null : f; } catch (e) { return null; } };
  let f = tenta(CONFIG.PASTA_ID) || tenta(p.getProperty('PASTA_ID'));
  if (!f) { const it = DriveApp.getFoldersByName(CONFIG.PASTA_NOME); while (it.hasNext() && !f) { const x = it.next(); if (!x.isTrashed()) f = x; } }
  if (!f) f = DriveApp.createFolder(CONFIG.PASTA_NOME);
  p.setProperty('PASTA_ID', f.getId());
  return f;
}
function subpasta_(pai, nome) { const it = pai.getFoldersByName(nome); while (it.hasNext()) { const x = it.next(); if (!x.isTrashed()) return x; } return pai.createFolder(nome); }
function lerArquivo_(arq, m) {
  const it = arq.getFilesByName('vendas-' + m + '.json');
  while (it.hasNext()) { const f = it.next(); if (!f.isTrashed()) { try { return JSON.parse(f.getBlob().getDataAsString('UTF-8')); } catch (e) { return {}; } } }
  return {};
}
function gravarArquivo_(arq, m, obj) {
  const nome = 'vendas-' + m + '.json', txt = JSON.stringify(obj);
  const it = arq.getFilesByName(nome);
  while (it.hasNext()) { const f = it.next(); if (!f.isTrashed()) { f.setContent(txt); return; } }
  arq.createFile(nome, txt, 'application/json');
}
const semId_ = o => { const c = Object.assign({}, o); delete c.id; return c; };

// ------------------------------------------------------------------ Firestore (REST, com a conta do Google)
function pedir_(url, opts) {
  const r = UrlFetchApp.fetch(url, Object.assign({
    headers: {Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'x-goog-user-project': CONFIG.PROJECT_ID},
    muteHttpExceptions: true
  }, opts || {}));
  const c = r.getResponseCode();
  if (c === 404) return null;
  if (c !== 200) throw new Error('Firestore ' + c + ': ' + r.getContentText().slice(0, 300));
  return JSON.parse(r.getContentText());
}
const BASE_ = () => 'https://firestore.googleapis.com/v1/projects/' + CONFIG.PROJECT_ID + '/databases/(default)/documents';

function lerColecao_(nome) {
  const out = []; let token = '';
  do {
    const j = pedir_(BASE_() + '/' + nome + '?pageSize=300' + (token ? '&pageToken=' + encodeURIComponent(token) : '')) || {};
    (j.documents || []).forEach(doc => { const o = campos_(doc.fields || {}); o.id = doc.name.split('/').pop(); out.push(o); });
    token = j.nextPageToken || '';
  } while (token);
  return out;
}

// documentos com campo IN [valores] (até 30 valores)
function consulta_(col, campo, valores) {
  const q = {structuredQuery: {from: [{collectionId: col}], where: {fieldFilter: {field: {fieldPath: campo}, op: 'IN', value: {arrayValue: {values: valores.slice(0, 30).map(v => ({stringValue: v}))}}}}}};
  const j = pedir_(BASE_() + ':runQuery', {method: 'post', contentType: 'application/json', payload: JSON.stringify(q)}) || [];
  return j.filter(x => x.document).map(x => { const o = campos_(x.document.fields || {}); o.id = x.document.name.split('/').pop(); return o; });
}

function campos_(f) { const o = {}; Object.keys(f).forEach(k => { o[k] = valor_(f[k]); }); return desembrulhar_(o); }
function valor_(v) {
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('stringValue' in v) return v.stringValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('mapValue' in v) return campos_(v.mapValue.fields || {});
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(valor_);
  return null;
}
// a caixa guarda listas dentro de listas como {"_arr_": [...]}; aqui voltam a ser listas
function desembrulhar_(o) { const ks = Object.keys(o); return (ks.length === 1 && ks[0] === '_arr_') ? o._arr_ : o; }
