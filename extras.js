'use strict';
/* extras.js — buscadores, anúncios (triagem e comparação), IA e conexões (chaves) */

state.search = { scope: 'predio', bid: null, sites: [], extras: [], q: null };
state.saved = { sub: 'predios', sort: 'ppm', hideDiscard: true, cmp: [], ai: '', aiBusy: false };

const ENGINES = {
  google: { label: 'Google', url: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`, or: ' OR ' },
  ddg: { label: 'DuckDuckGo', url: (q) => `https://duckduckgo.com/?q=${encodeURIComponent(q)}`, or: ' OR ' },
  yandex: { label: 'Yandex', url: (q) => `https://yandex.com/search/?text=${encodeURIComponent(q)}`, or: ' | ' },
};
const SITES = [
  { k: 'olx', label: 'OLX', d: 'olx.com.br' },
  { k: 'zap', label: 'ZAP', d: 'zapimoveis.com.br' },
  { k: 'viva', label: 'VivaReal', d: 'vivareal.com.br' },
  { k: 'qa', label: 'QuintoAndar', d: 'quintoandar.com.br' },
  { k: 'chaves', label: 'Chaves na Mão', d: 'chavesnamao.com.br' },
];
const STATUS = [['novo', 'Novo'], ['contatado', 'Contatado'], ['visitado', 'Visitado'], ['descartado', 'Descartado']];

/* ---------- consultas ---------- */
function scopeBuilding() {
  const s = state.search;
  return findBuilding(s.bid) || findBuilding(state.selectedId) || null;
}
function scopeText() {
  const s = state.search;
  const pl = state.place || {};
  const b = scopeBuilding();
  let term = '';
  if (s.scope === 'predio' && b) term = b.unnamed ? (b.street || b.name.replace(/^Prédio · /, '')) : `"${b.name}"`;
  if (s.scope === 'rua') { const road = (b && b.street ? b.street.split(',')[0] : '') || pl.road; term = road ? `"${road}"` : ''; }
  if (s.scope === 'bairro') term = pl.suburb ? `"${pl.suburb}"` : '';
  const where = s.scope === 'cidade' ? [pl.city] : s.scope === 'bairro' ? [pl.city] : [pl.suburb, pl.city];
  return [term, ...where].filter(Boolean).join(' ');
}
function baseQuery() {
  const f = state.filters;
  const x = state.search.extras;
  const extra = [];
  if (x.includes('beds') && f.beds) extra.push(`${f.beds} quartos`);
  if (x.includes('vaga')) extra.push('vaga');
  if (x.includes('preco') && f.pMax) extra.push(`até R$ ${Number(f.pMax).toLocaleString('pt-BR')}`);
  if (x.includes('area') && f.aMin) extra.push(`${f.aMin} m²`);
  const type = f.mode === 'venda' ? 'à venda' : 'para alugar';
  return [scopeText(), 'apartamento', type, ...extra].filter(Boolean).join(' ');
}
const currentText = () => state.search.q ?? baseQuery();
function sitesExpr(engine) {
  const ds = state.search.sites.map((k) => SITES.find((s) => s.k === k)?.d).filter(Boolean).map((d) => `site:${d}`);
  if (!ds.length) return '';
  return ds.length > 1 ? `(${ds.join(ENGINES[engine].or)})` : ds[0];
}
const engineQuery = (e) => `${currentText()} ${sitesExpr(e)}`.trim();
function olxUrl(text) {
  const f = state.filters;
  const p = new URLSearchParams();
  p.set('q', String(text || '').replace(/"/g, ''));
  if (f.pMin) p.set('ps', f.pMin);
  if (f.pMax) p.set('pe', f.pMax);
  if (f.aMin) p.set('ss', f.aMin);
  if (f.aMax) p.set('se', f.aMax);
  if (f.beds) p.set('ros', f.beds);
  return `https://www.olx.com.br/imoveis/${f.mode === 'venda' ? 'venda' : 'aluguel'}/apartamentos?${p}`;
}

/* ---------- aba Buscar ---------- */
function viewSearch() {
  const s = state.search;
  const f = state.filters;
  const list = state.buildings.length ? state.buildings : Object.values(state.favs);
  if (!s.bid || !list.some((b) => b.id === s.bid)) s.bid = (state.selectedId && list.some((b) => b.id === state.selectedId) ? state.selectedId : list[0]?.id) || null;
  const scopes = [['predio', 'Prédio'], ['rua', 'Rua'], ['bairro', 'Bairro'], ['cidade', 'Cidade']];
  const xs = [['beds', f.beds ? `${f.beds}+ quartos` : null], ['vaga', 'Com vaga'], ['preco', f.pMax ? `Até R$ ${Number(f.pMax).toLocaleString('pt-BR')}` : null], ['area', f.aMin ? `${f.aMin}+ m²` : null]].filter((x) => x[1]);
  const noCity = !(state.place && state.place.city);
  return `<div class="form">
    <div class="seg" role="group" aria-label="Venda ou aluguel">
      <button data-act="mode" data-v="venda" class="${f.mode === 'venda' ? 'on' : ''}" aria-pressed="${f.mode === 'venda'}">Venda</button>
      <button data-act="mode" data-v="aluguel" class="${f.mode === 'aluguel' ? 'on' : ''}" aria-pressed="${f.mode === 'aluguel'}">Aluguel</button>
    </div>
    <div class="field"><span>Procurar por</span>
      <div class="seg" role="group" aria-label="Escopo">${scopes.map(([k, l]) => `<button data-act="sc" data-v="${k}" class="${s.scope === k ? 'on' : ''}" aria-pressed="${s.scope === k}">${l}</button>`).join('')}</div>
    </div>
    ${s.scope === 'predio' ? (list.length ? `<label class="field"><span>Prédio</span><select class="input" data-s="bid">${list.map((b) => `<option value="${esc(b.id)}" ${b.id === s.bid ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>` : `<p class="tip">Ainda não há prédios. Escolha um ponto no mapa ou use Rua, Bairro ou Cidade.</p>`) : ''}
    ${noCity ? `<p class="tip">Escolha um ponto no mapa para eu incluir bairro e cidade na pesquisa.</p>` : ''}
    <div class="field"><span>Restringir a sites <small>(opcional)</small></span>
      <div class="beds">${SITES.map((x) => `<button type="button" data-act="site" data-v="${x.k}" class="${s.sites.includes(x.k) ? 'on' : ''}" aria-pressed="${s.sites.includes(x.k)}">${x.label}</button>`).join('')}</div>
    </div>
    <div class="field"><span>Termos extras</span>
      <div class="beds">${xs.map(([k, l]) => `<button type="button" data-act="xtra" data-v="${k}" class="${s.extras.includes(k) ? 'on' : ''}" aria-pressed="${s.extras.includes(k)}">${esc(l)}</button>`).join('')}</div>
    </div>
    <label class="field"><span>Consulta</span>
      <textarea class="input area" rows="3" data-s="q" spellcheck="false">${esc(currentText())}</textarea>
      <small>Você pode editar o texto. Os sites marcados entram no fim de cada busca.</small>
    </label>
    <div class="engines">
      ${Object.entries(ENGINES).map(([k, e]) => `<a class="btn btn-primary" data-engine="${k}" href="${esc(e.url(engineQuery(k)))}" target="_blank" rel="noopener">${I.ext} ${e.label}</a>`).join('')}
      <a class="btn btn-action" data-olx href="${esc(olxUrl(scopeText()))}" target="_blank" rel="noopener">${I.ext} OLX com meus filtros</a>
    </div>
    <button class="btn btn-secondary btn-block" data-act="copy-q">Copiar consulta</button>
    <p class="muted">Dica: preço e metragem só viram filtro de verdade na OLX. Nos buscadores entram como palavras.</p>
  </div>`;
}
function refreshSearchLinks() {
  document.querySelectorAll('[data-engine]').forEach((a) => { a.href = ENGINES[a.dataset.engine].url(engineQuery(a.dataset.engine)); });
  const o = $('[data-olx]'); if (o) o.href = olxUrl(scopeText());
}

/* atalhos no detalhe do prédio */
function hubRow(b, mode) {
  const place = state.place.city || '';
  const term = b.unnamed ? (b.street || b.name.replace(/^Prédio · /, '')) : `"${b.name}"`;
  const q = `${term} apartamento ${mode === 'venda' ? 'à venda' : 'para alugar'} ${place}`.trim();
  return `<div class="hub"><span class="hub-t">${mode === 'venda' ? 'Venda' : 'Aluguel'}</span><div class="hub-b">${Object.entries(ENGINES).map(([, e]) => `<a class="btn btn-secondary" href="${esc(e.url(q))}" target="_blank" rel="noopener">${e.label}</a>`).join('')}</div></div>`;
}
function searchHub(b, L_) {
  const extra = L_.others.filter((o) => /Maps|Street/.test(o.label));
  return `<h3 class="section">Pesquisar este prédio</h3>
    ${hubRow(b, 'venda')}${hubRow(b, 'aluguel')}
    <button class="btn btn-secondary btn-block" style="margin-top:10px" data-act="to-search" data-id="${esc(b.id)}">Mais opções de busca (sites, termos)</button>
    <h3 class="section">Ver no mapa</h3>
    ${extra.map((o) => `<a class="linkrow" href="${esc(o.url)}" target="_blank" rel="noopener"><span>${esc(o.label)}<small>${esc(o.note)}</small></span>${I.ext}</a>`).join('')}`;
}

/* ---------- anúncios: cálculos ---------- */
const ppm = (l) => (l.price && l.area ? l.price / l.area : null);
const monthly = (l) => {
  const extra = (l.condo || 0) + (l.iptu || 0) / 12;
  return (l.mode === 'aluguel' ? (l.price || 0) : 0) + extra;
};
function median(a) { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; }
function allListings() {
  const out = [];
  for (const [bid, arr] of Object.entries(state.listings)) for (const l of arr) out.push({ bid, l, b: findBuilding(bid) });
  return out;
}
function flagsFor(item, all) {
  const flags = [];
  const others = all.filter((o) => o.l.id !== item.l.id);
  if (item.l.url && others.some((o) => o.l.url === item.l.url)) flags.push('Link repetido');
  const d = digits(item.l.contact);
  if (d.length >= 10 && others.some((o) => digits(o.l.contact) === d && o.bid !== item.bid)) flags.push('Mesmo contato em outro prédio');
  const p = ppm(item.l);
  const peers = all.filter((o) => (o.l.mode || 'venda') === (item.l.mode || 'venda')).map((o) => ppm(o.l)).filter(Boolean);
  if (p && peers.length >= 3 && p < median(peers) * 0.6) flags.push('R$/m² bem abaixo da média: confira');
  return flags;
}
const stars = (n) => (n ? '★'.repeat(n) + '☆'.repeat(5 - n) : '');

function listingHtml(bid, l) {
  const ok = inFilter(l);
  const all = allListings();
  const flags = flagsFor({ bid, l }, all);
  const p = ppm(l);
  const modeLbl = l.mode === 'aluguel' ? 'Aluguel' : 'Venda';
  const costLine = l.condo || l.iptu
    ? (l.mode === 'aluguel' ? `Custo mensal ≈ ${fmtMoney(monthly(l))}` : `Condomínio + IPTU ≈ ${fmtMoney(monthly(l))}/mês`)
    : '';
  return `<div class="listing">
    <div class="listing-top"><span class="price">${l.price ? fmtMoney(l.price) : 'Preço não informado'}</span>
      <span><span class="chip chip-osm">${modeLbl}</span> ${ok === true ? '<span class="chip chip-ok">dentro do filtro</span>' : ok === false ? '<span class="chip chip-warn">fora do filtro</span>' : ''}</span></div>
    <p class="listing-meta">${[l.area ? `${l.area} m²` : '', l.beds ? `${l.beds} ${l.beds === 1 ? 'quarto' : 'quartos'}` : '', l.vagas ? `${l.vagas} ${l.vagas === 1 ? 'vaga' : 'vagas'}` : '', p ? `${fmtMoney(p)}/m²` : ''].filter(Boolean).join(' · ') || 'Sem detalhes'}</p>
    ${costLine ? `<p class="listing-meta">${costLine}</p>` : ''}
    ${l.contact ? `<p class="listing-meta">Contato: ${esc(l.contact)}</p>` : ''}
    ${l.note ? `<p class="listing-meta">${esc(l.note)}</p>` : ''}
    ${flags.map((f) => `<p><span class="chip chip-warn">${esc(f)}</span></p>`).join('')}
    <div class="triage">
      <label>Status <select class="input sm" data-ls="status" data-id="${esc(bid)}" data-lid="${esc(l.id)}">${STATUS.map(([k, n]) => `<option value="${k}" ${(l.status || 'novo') === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label>Nota <select class="input sm" data-ls="rating" data-id="${esc(bid)}" data-lid="${esc(l.id)}"><option value="0">—</option>${[1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${l.rating === n ? 'selected' : ''}>${n} ★</option>`).join('')}</select></label>
    </div>
    <div class="listing-actions">
      ${l.url ? `<a class="btn btn-secondary" href="${esc(l.url)}" target="_blank" rel="noopener">${I.ext} Abrir anúncio</a>` : ''}
      ${contactActions(l.contact)}
      <button class="btn btn-danger" data-act="del-listing" data-id="${esc(bid)}" data-lid="${esc(l.id)}">Excluir</button>
    </div></div>`;
}

function listingForm(b, pre) {
  const ai = aiReady();
  return `<form class="form" id="listing-form" data-id="${esc(b.id)}" style="margin-top:16px" autocomplete="off">
    <label class="field"><span>Colar o texto do anúncio</span>
      <textarea class="input area" name="paste" rows="3" placeholder="Cole aqui o texto copiado do anúncio…"></textarea>
    </label>
    <div class="pair">
      <button class="btn btn-secondary" type="button" data-act="extract">Extrair do texto</button>
      ${ai ? `<button class="btn btn-secondary" type="button" data-act="extract-ai">Extrair com IA</button>` : `<button class="btn btn-ghost" type="button" data-act="open-settings">Ativar IA</button>`}
    </div>
    <div class="field"><span>Link do anúncio</span><input class="input" name="url" type="url" inputmode="url" placeholder="https://www.olx.com.br/…" value="${esc(pre.url || '')}"></div>
    <div class="seg" role="group" aria-label="Tipo do anúncio"><label class="segopt"><input type="radio" name="mode" value="venda" ${state.filters.mode === 'venda' ? 'checked' : ''}><span>Venda</span></label><label class="segopt"><input type="radio" name="mode" value="aluguel" ${state.filters.mode === 'aluguel' ? 'checked' : ''}><span>Aluguel</span></label></div>
    <div class="pair">
      <div class="field"><span>Preço (R$)</span><input class="input" name="price" inputmode="numeric" placeholder="450000"></div>
      <div class="field"><span>Metragem (m²)</span><input class="input" name="area" inputmode="numeric" placeholder="62"></div>
    </div>
    <div class="pair">
      <div class="field"><span>Quartos</span><input class="input" name="beds" inputmode="numeric" placeholder="2"></div>
      <div class="field"><span>Vagas</span><input class="input" name="vagas" inputmode="numeric" placeholder="1"></div>
    </div>
    <div class="pair">
      <div class="field"><span>Condomínio (R$/mês)</span><input class="input" name="condo" inputmode="numeric" placeholder="800"></div>
      <div class="field"><span>IPTU (R$/ano)</span><input class="input" name="iptu" inputmode="numeric" placeholder="2400"></div>
    </div>
    <div class="field"><span>Contato</span><input class="input" name="contact" inputmode="tel" placeholder="(11) 90000-0000"></div>
    <div class="field"><span>Observação ou ponto negativo</span><input class="input" name="note" placeholder="Andar baixo, barulho…" value="${esc(pre.title || '')}"></div>
    <div class="pair"><button class="btn btn-primary" type="submit">Salvar anúncio</button><button class="btn btn-ghost" type="button" data-act="cancel-form">Cancelar</button></div>
  </form>`;
}

/* ---------- extração do texto ---------- */
function extractAd(t) {
  const num = (s) => (s == null ? null : parseFloat(String(s).replace(/\./g, '').replace(',', '.')));
  const lab = (re) => { const m = t.match(re); return m ? num(m[1]) : null; };
  const condo = lab(/condom[ií]nio[^\d]{0,14}([\d.]+(?:,\d{2})?)/i);
  const iptu = lab(/iptu[^\d]{0,14}([\d.]+(?:,\d{2})?)/i);
  const money = [...t.matchAll(/R\$\s*([\d.]+(?:,\d{2})?)/g)].map((m) => num(m[1])).filter((v) => v !== condo && v !== iptu);
  const phone = t.match(/\(?\d{2}\)?\s*9?\d{4}[-\s]?\d{4}/);
  return {
    price: money.length ? Math.max(...money) : null,
    area: num((t.match(/(\d{2,4})\s*(?:m²|m2|metros)/i) || [])[1]),
    beds: num((t.match(/(\d)\s*quartos?/i) || [])[1]),
    vagas: num((t.match(/(\d)\s*vagas?/i) || [])[1]),
    condo, iptu,
    contact: phone ? phone[0] : '',
    url: (t.match(/https?:\/\/\S+/) || [''])[0],
    mode: /alug|loca[cç][aã]o/i.test(t) && !/venda|vendo/i.test(t) ? 'aluguel' : /venda|vendo/i.test(t) ? 'venda' : null,
  };
}
function fillForm(data) {
  const form = $('#listing-form');
  if (!form) return;
  let n = 0;
  for (const [k, v] of Object.entries(data)) {
    if (v == null || v === '' || k === 'note') continue;
    if (k === 'mode') { const r = form.querySelector(`input[name=mode][value=${v}]`); if (r) { r.checked = true; n++; } continue; }
    const el = form.elements[k];
    if (el && !el.value) { el.value = v; n++; }
  }
  if (data.note && form.elements.note && !form.elements.note.value) form.elements.note.value = String(data.note).slice(0, 120);
  toast(n ? `${n} campos preenchidos. Confira antes de salvar.` : 'Não encontrei dados no texto.');
}

/* ---------- IA ---------- */
const aiReady = () => (state.settings.aiProvider === 'gemini' && !!state.settings.gemKey) || (state.settings.aiProvider === 'openai' && !!state.settings.oaiKey);
async function aiAsk(prompt, { json = false } = {}) {
  const s = state.settings;
  if (s.aiProvider === 'gemini' && s.gemKey) {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': s.gemKey },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: json ? { responseMimeType: 'application/json' } : {} }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error?.message || `Gemini ${res.status}`);
    return j.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
  }
  if (s.aiProvider === 'openai' && s.oaiKey) {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.oaiKey}` },
      body: JSON.stringify({ model: 'gpt-4o-mini', messages: [{ role: 'user', content: prompt }], ...(json ? { response_format: { type: 'json_object' } } : {}) }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error?.message || `OpenAI ${res.status}`);
    return j.choices?.[0]?.message?.content || '';
  }
  throw new Error('Nenhuma IA configurada. Veja Ajustes.');
}
const parseJson = (t) => JSON.parse(String(t).replace(/^```(?:json)?/i, '').replace(/```$/, '').trim());

/* ---------- aba Salvos ---------- */
function viewSaved() {
  const sv = state.saved;
  const seg = `<div class="seg" role="group" aria-label="Salvos" style="margin-bottom:12px">
    <button data-act="sub" data-v="predios" class="${sv.sub === 'predios' ? 'on' : ''}" aria-pressed="${sv.sub === 'predios'}">Prédios</button>
    <button data-act="sub" data-v="anuncios" class="${sv.sub === 'anuncios' ? 'on' : ''}" aria-pressed="${sv.sub === 'anuncios'}">Anúncios</button></div>`;
  return seg + (sv.sub === 'predios' ? viewSavedBuildings() : viewListings());
}
function sortItems(items, key) {
  const val = { ppm: (i) => ppm(i.l) ?? Infinity, preco: (i) => i.l.price ?? Infinity, area: (i) => -(i.l.area ?? 0), nota: (i) => -(i.l.rating ?? 0) }[key];
  return [...items].sort((a, b) => val(a) - val(b));
}
function viewListings() {
  const sv = state.saved;
  const all = allListings();
  let items = sv.hideDiscard ? all.filter((i) => (i.l.status || 'novo') !== 'descartado') : all;
  if (!all.length) return `<div class="state"><h2>Nenhum anúncio salvo</h2><p>Abra um prédio e use “Adicionar anúncio”. Cole o texto do anúncio e eu preencho os campos.</p></div>`;
  items = sortItems(items, sv.sort);
  sv.cmp = sv.cmp.filter((id) => all.some((i) => i.l.id === id));
  const sorts = [['ppm', 'R$/m²'], ['preco', 'Preço'], ['area', 'Metragem'], ['nota', 'Nota']];
  const rows = items.map((i) => {
    const p = ppm(i.l);
    const checked = sv.cmp.includes(i.l.id);
    const flags = flagsFor(i, all);
    return `<li class="row"><div class="row-main static">
      <span class="row-name">${esc(i.b?.name || 'Prédio')}</span>
      <span class="row-addr num">${i.l.price ? fmtMoney(i.l.price) : '—'}${i.l.area ? ` · ${i.l.area} m²` : ''}${p ? ` · ${fmtMoney(p)}/m²` : ''}</span>
      <span class="row-meta"><span class="chip ${(i.l.status || 'novo') === 'descartado' ? 'chip-warn' : 'chip-osm'}">${STATUS.find((s) => s[0] === (i.l.status || 'novo'))[1]}</span><span class="chip chip-osm">${i.l.mode === 'aluguel' ? 'Aluguel' : 'Venda'}</span>${i.l.rating ? `<span aria-label="Nota ${i.l.rating}">${stars(i.l.rating)}</span>` : ''}${flags.length ? '<span class="chip chip-warn">atenção</span>' : ''}</span>
      <button class="link" data-act="open" data-id="${esc(i.bid)}">Abrir prédio</button></div>
      <label class="cmp"><input type="checkbox" data-act="cmp" data-lid="${esc(i.l.id)}" ${checked ? 'checked' : ''} ${!checked && sv.cmp.length >= 4 ? 'disabled' : ''} aria-label="Comparar"><span>Comparar</span></label></li>`;
  }).join('');
  return `<div class="beds" role="group" aria-label="Ordenar">${sorts.map(([k, l]) => `<button type="button" data-act="sort" data-v="${k}" class="${sv.sort === k ? 'on' : ''}" aria-pressed="${sv.sort === k}">${l}</button>`).join('')}</div>
    <label class="check"><input type="checkbox" data-act="hide" ${sv.hideDiscard ? 'checked' : ''}> Ocultar descartados</label>
    <ul class="list">${rows || '<li class="muted" style="padding:12px 4px">Tudo descartado. Desmarque “Ocultar descartados”.</li>'}</ul>
    ${sv.cmp.length >= 2 ? compareTable(all.filter((i) => sv.cmp.includes(i.l.id))) : sv.cmp.length === 1 ? '<p class="tip">Marque mais um anúncio para comparar (até 4).</p>' : ''}`;
}
function compareTable(items) {
  const best = Math.min(...items.map((i) => ppm(i.l) ?? Infinity));
  const row = (label, fn) => `<tr><th scope="row">${label}</th>${items.map((i) => `<td>${fn(i)}</td>`).join('')}</tr>`;
  const aiBtn = aiReady() ? `<button class="btn btn-primary btn-block" data-act="ai-compare" ${state.saved.aiBusy ? 'disabled' : ''}>${state.saved.aiBusy ? 'Analisando…' : 'Analisar com IA'}</button>` : `<p class="tip">Quer uma análise escrita? Ative o Gemini ou o ChatGPT em Ajustes.</p>`;
  return `<h3 class="section">Comparação</h3><div class="tablewrap"><table>
    <thead><tr><th></th>${items.map((i) => `<th>${esc((i.b?.name || 'Prédio').slice(0, 22))}</th>`).join('')}</tr></thead><tbody>
    ${row('Preço', (i) => (i.l.price ? fmtMoney(i.l.price) : '—'))}
    ${row('Metragem', (i) => (i.l.area ? `${i.l.area} m²` : '—'))}
    <tr><th scope="row">R$/m²</th>${items.map((i) => { const p = ppm(i.l); return `<td class="${p && p === best ? 'best' : ''}">${p ? fmtMoney(p) : '—'}</td>`; }).join('')}</tr>
    ${row('Cond. + IPTU/mês', (i) => (i.l.condo || i.l.iptu ? fmtMoney((i.l.condo || 0) + (i.l.iptu || 0) / 12) : '—'))}
    ${row('Custo mensal', (i) => (monthly(i.l) ? fmtMoney(monthly(i.l)) : '—'))}
    ${row('Quartos', (i) => i.l.beds ?? '—')}
    ${row('Vagas', (i) => i.l.vagas ?? '—')}
    ${row('Nota', (i) => stars(i.l.rating) || '—')}
    ${row('Status', (i) => STATUS.find((s) => s[0] === (i.l.status || 'novo'))[1])}
    </tbody></table></div>${aiBtn}${state.saved.ai ? `<div class="aibox"><b>Análise da IA</b><p>${esc(state.saved.ai)}</p><small>Gerada por IA a partir dos dados que você salvou. Confira antes de decidir.</small></div>` : ''}`;
}

/* ---------- primeira abertura ---------- */
function firstRunTip() {
  if (store.get('tipSeen', false)) return '';
  return `<div class="banner tipcard"><p><b>O app já funciona sem nenhuma chave.</b> As chaves do Google e de IA são opcionais: dão mais prédios e leitura automática de anúncios.</p>
    <div class="pair"><button class="btn btn-primary" data-act="open-settings">Ver como configurar</button><button class="btn btn-ghost" data-act="tip-dismiss">Agora não</button></div></div>`;
}

/* ---------- conexões (Ajustes) ---------- */
const dlg = $('#settings');
const msg = (id, text, ok) => { const el = $(id); el.textContent = text; el.className = `connmsg ${ok === true ? 'ok' : ok === false ? 'bad' : ''}`; };
function connStatus() {
  const s = state.settings;
  const set = (id, on, label) => { const el = $(id); el.textContent = on ? label : 'não configurado'; el.className = `chip ${on ? 'chip-ok' : 'chip-warn'}`; };
  set('#st-g', !!s.gKey, 'chave salva');
  set('#st-gem', !!s.gemKey, 'chave salva');
  set('#st-oai', !!s.oaiKey, 'chave salva');
}
function openSettings() {
  const s = state.settings;
  $('#gkey').value = s.gKey || ''; $('#gemkey').value = s.gemKey || ''; $('#oaikey').value = s.oaiKey || '';
  $('#ai-provider').value = s.aiProvider || 'none';
  $('#origin').textContent = `${location.origin}/*`;
  ['#msg-g', '#msg-gem', '#msg-oai'].forEach((m) => msg(m, ''));
  connStatus();
  dlg.showModal();
}
async function testKey(kind) {
  const read = { g: '#gkey', gem: '#gemkey', oai: '#oaikey' }[kind];
  const key = $(read).value.trim();
  const out = `#msg-${kind}`;
  if (!key) { msg(out, 'Cole a chave primeiro.', false); return; }
  msg(out, 'Testando…');
  try {
    let res;
    if (kind === 'g') {
      res = await fetch('https://places.googleapis.com/v1/places:searchNearby', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'places.id' }, body: JSON.stringify({ includedTypes: ['apartment_building'], maxResultCount: 1, locationRestriction: { circle: { center: { latitude: -23.5614, longitude: -46.6558 }, radius: 200 } } }) });
    } else if (kind === 'gem') {
      res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { headers: { 'x-goog-api-key': key } });
    } else {
      res = await fetch('https://api.openai.com/v1/models', { headers: { Authorization: `Bearer ${key}` } });
    }
    if (res.ok) { msg(out, 'Funcionando.', true); return; }
    const j = await res.json().catch(() => ({}));
    const detail = j.error?.message ? ` ${j.error.message}`.slice(0, 160) : '';
    msg(out, `Chave recusada (${res.status}).${detail} Confira se a API está ativada${kind === 'g' ? ' e se a restrição de site inclui este endereço' : ''}.`, false);
  } catch { msg(out, 'Não consegui falar com o serviço. Verifique a internet ou a restrição da chave.', false); }
}
$('#btn-settings').addEventListener('click', openSettings);
dlg.addEventListener('click', (e) => {
  const t = e.target.closest('[data-test],[data-copy]');
  if (!t) return;
  if (t.dataset.test) testKey(t.dataset.test);
  if (t.dataset.copy) { navigator.clipboard?.writeText($('#origin').textContent).then(() => toast('Endereço copiado.')).catch(() => toast('Não consegui copiar.')); }
});
dlg.addEventListener('close', () => {
  if (dlg.returnValue === 'save') {
    Object.assign(state.settings, { gKey: $('#gkey').value.trim(), gemKey: $('#gemkey').value.trim(), oaiKey: $('#oaikey').value.trim(), aiProvider: $('#ai-provider').value });
    if (state.settings.aiProvider === 'gemini' && !state.settings.gemKey) state.settings.aiProvider = 'none';
    if (state.settings.aiProvider === 'openai' && !state.settings.oaiKey) state.settings.aiProvider = 'none';
    store.set('settings', state.settings);
    store.set('tipSeen', true);
    toast('Ajustes salvos.');
    if (state.center || state.area.type === 'poly') runSearch(); else render();
  }
  dlg.returnValue = '';
});
$('#btn-clear').addEventListener('click', () => {
  if (!confirm('Apagar todos os prédios salvos e anúncios deste aparelho?')) return;
  state.favs = {}; state.listings = {}; store.set('favs', {}); store.set('listings', {});
  dlg.close(); drawPins(); render(); toast('Dados apagados.');
});

/* ---------- eventos das novas telas ---------- */
$('#content').addEventListener('click', async (e) => {
  const t = e.target.closest('[data-act]');
  if (!t) return;
  const { act, v, id } = t.dataset;
  const s = state.search;
  switch (act) {
    case 'sc': s.scope = v; s.q = null; render(); break;
    case 'site': s.sites = s.sites.includes(v) ? s.sites.filter((x) => x !== v) : [...s.sites, v]; render(); break;
    case 'xtra': s.extras = s.extras.includes(v) ? s.extras.filter((x) => x !== v) : [...s.extras, v]; s.q = null; render(); break;
    case 'copy-q': navigator.clipboard?.writeText(currentText()).then(() => toast('Consulta copiada.')).catch(() => toast('Não consegui copiar.')); break;
    case 'to-search': state.tab = 'buscar'; s.scope = 'predio'; s.bid = id; s.q = null; state.selectedId = null; drawPins(); render(); $('#content').scrollTop = 0; break;
    case 'sub': state.saved.sub = v; render(); break;
    case 'sort': state.saved.sort = v; render(); break;
    case 'open-settings': openSettings(); break;
    case 'tip-dismiss': store.set('tipSeen', true); render(); break;
    case 'extract': { const ta = $('#listing-form textarea[name=paste]'); fillForm(extractAd(ta.value || '')); break; }
    case 'extract-ai': {
      const ta = $('#listing-form textarea[name=paste]');
      if (!ta.value.trim()) { toast('Cole o texto do anúncio primeiro.'); break; }
      t.disabled = true; t.textContent = 'Lendo…';
      try {
        const out = await aiAsk(`Extraia do anúncio de imóvel abaixo e responda SOMENTE um JSON com as chaves: price (número em reais), area (m²), beds, vagas, condo (R$/mês), iptu (R$/ano), contact (telefone), mode ("venda" ou "aluguel"), note (resumo de até 12 palavras). Use null quando a informação não aparecer. Não invente dados.\n\nTexto:\n${ta.value.slice(0, 6000)}`, { json: true });
        fillForm(parseJson(out));
      } catch (err) { toast(`A IA falhou: ${String(err.message).slice(0, 120)}`); }
      t.disabled = false; t.textContent = 'Extrair com IA';
      break;
    }
    case 'ai-compare': {
      const sv = state.saved;
      const items = allListings().filter((i) => sv.cmp.includes(i.l.id)).map((i) => ({ predio: i.b?.name, tipo: i.l.mode || 'venda', preco: i.l.price, area_m2: i.l.area, preco_m2: ppm(i.l) && Math.round(ppm(i.l)), condominio: i.l.condo, iptu_ano: i.l.iptu, quartos: i.l.beds, vagas: i.l.vagas, nota: i.l.rating, status: i.l.status, observacao: i.l.note }));
      sv.aiBusy = true; sv.ai = ''; render();
      try {
        sv.ai = await aiAsk(`Você ajuda a escolher apartamento no Brasil. Compare os anúncios abaixo (JSON). Em português, em no máximo 10 linhas: ranking com justificativa curta, pontos de atenção e 3 perguntas para o vendedor. Use só os dados fornecidos, não invente.\nCritérios do usuário: ${JSON.stringify(state.filters)}\nAnúncios: ${JSON.stringify(items)}`);
      } catch (err) { toast(`A IA falhou: ${String(err.message).slice(0, 120)}`); }
      sv.aiBusy = false; render();
      break;
    }
    default: break;
  }
});
$('#content').addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.s === 'bid') { state.search.bid = t.value; state.search.q = null; render(); return; }
  if (t.dataset.act === 'cmp') {
    const sv = state.saved;
    sv.cmp = t.checked ? [...sv.cmp, t.dataset.lid].slice(0, 4) : sv.cmp.filter((x) => x !== t.dataset.lid);
    sv.ai = ''; render(); return;
  }
  if (t.dataset.act === 'hide') { state.saved.hideDiscard = t.checked; render(); return; }
  if (t.dataset.ls) {
    const arr = state.listings[t.dataset.id] || [];
    const l = arr.find((x) => x.id === t.dataset.lid);
    if (!l) return;
    l[t.dataset.ls] = t.dataset.ls === 'rating' ? +t.value : t.value;
    store.set('listings', state.listings);
    render();
  }
});
$('#content').addEventListener('input', (e) => {
  if (e.target.dataset.s === 'q') { state.search.q = e.target.value; refreshSearchLinks(); }
});

boot();
