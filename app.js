/* ---------- FIPE (mensal) e dados conferidos ---------- */
const FIPE = 'https://parallelum.com.br/fipe/api/v1';
const fipeTipo = v => v.tipo === 'moto' ? 'motos' : 'carros';
const valorBR = s => Number(String(s).replace(/[^\d,]/g, '').replace(',', '.'));
const fipeRef = v => v.fipe || (modeloDe(v) && v.ano ? { marca: 80, modelo: 8071, ano: '2021-5' } : null);
async function fipeWeb() {
  for (const v of db.veiculos) {
    const r = fipeRef(v); if (!r) continue;
    const j = await pegar(`${FIPE}/${fipeTipo(v)}/marcas/${r.marca}/modelos/${r.modelo}/anos/${r.ano}`);
    const valor = valorBR(j.Valor), mes = String(j.MesReferencia).trim(); if (!valor) throw new Error('sem valor');
    const h = (v.fipeHist || []).filter(x => x.mes !== mes);
    v.fipeHist = [...h, { mes, valor }].slice(-24); v.fipeCodigo = j.CodigoFipe; v.fipeNome = j.Modelo;
  }
}
fipeWeb.rotulo = 'Tabela FIPE';
async function dadosWeb() {
  if (!location.protocol.startsWith('http')) return;
  db.cfg.dados = await pegar('dados.json');
}
dadosWeb.rotulo = 'dados do app';
async function vincularFipe(v) {
  const base = `${FIPE}/${fipeTipo(v)}/marcas`;
  const escolher = (titulo, lista, depois) => form(titulo, [{ k: 'x', t: titulo, tipo: 'select', op: lista.map(i => [i.codigo, i.nome]) }], {}, o => { setTimeout(() => depois(o.x).catch(falha)); });
  const falha = () => alert('A Tabela FIPE não respondeu. Tente de novo mais tarde.');
  toast('Buscando…');
  try {
    escolher('Marca', await pegar(base), async marca => {
      form('Modelo', [{ k: 'q', t: 'Parte do nome do modelo (ex.: Fan 160)', req: true }], {}, o => { setTimeout(async () => {
        try {
          const palavras = o.q.toLowerCase().split(/\s+/), l = (await pegar(`${base}/${marca}/modelos`)).modelos.filter(m => palavras.every(p => m.nome.toLowerCase().includes(p)));
          if (!l.length) return alert('Nenhum modelo com esse nome.');
          escolher('Versão', l, async modelo => escolher('Ano do modelo', (await pegar(`${base}/${marca}/modelos/${modelo}/anos`)).filter(a => !a.codigo.startsWith('32000')), async ano => { v.fipe = { marca, modelo, ano }; delete v.fipeHist; save(); atualizarWeb(true); }));
        } catch (e) { falha(); }
      }); });
    });
  } catch (e) { falha(); }
}
function fipeCaixa(v) {
  const h = v.fipeHist || [], u = h[h.length - 1], a = h[h.length - 2];
  const corpo = u ? `<div class="valor">${brl(u.valor)}</div>` + vazio(`${esc(v.fipeNome || '')} · código ${esc(v.fipeCodigo || '')} · referência de ${esc(u.mes)}${a ? ` · ${u.valor >= a.valor ? 'subiu' : 'caiu'} ${brl(Math.abs(u.valor - a.valor))}` : ''}`) + (h.length > 1 ? grafico(h.slice(-6).map(x => [x.mes.slice(0, 3), x.valor]), n => dec(n / 1000, 1) + ' mil') : '')
    : vazio(fipeRef(v) ? 'O valor aparece assim que a Tabela FIPE responder.' : 'Escolha o modelo na FIPE para acompanhar o valor todo mês.');
  return caixa('Valor na Tabela FIPE', corpo + `<div class="acts">${bt(fipeRef(v) ? 'Trocar modelo' : 'Escolher modelo', () => vincularFipe(v))}${fipeRef(v) ? bt('Atualizar', () => atualizarWeb(true)) : ''}</div>`);
}
function refCombustivel() {
  const c = db.cfg.dados?.combustivel; if (!c) return '';
  return caixa('Referência de preço em ' + esc(c.local), linha('Gasolina comum', brl(c.gasolina)) + linha('Etanol', brl(c.etanol)) + vazio(`Média da ANP, pesquisa de ${esc(c.periodo)}. Pela regra dos 70%, ${c.etanol / c.gasolina <= .7 ? 'o etanol compensa' : 'a gasolina compensa'}.`));
}
/* ---------- extras inspirados em apps da área ---------- */
const CHECK = { moto: ['Pneus: calibragem e sulco', 'Freios dianteiro e traseiro', 'Luzes, seta e buzina', 'Nível do óleo', 'Corrente: folga e lubrificação', 'Retrovisores', 'Capacete e viseira', 'Documento e CNH'], carro: ['Pneus e estepe', 'Óleo e água do radiador', 'Luzes e setas', 'Freios', 'Limpador e água do para-brisa', 'Documento e CNH'] };
function checklist(v) {
  form('Antes de sair', CHECK[v.tipo === 'moto' ? 'moto' : 'carro'].map((t, i) => ({ k: 'c' + i, t, tipo: 'check' })), {}, o => {
    const falta = Object.values(o).filter(x => !x).length;
    db.cfg['check_' + v.id] = { data: hoje(), falta };
    setTimeout(() => toast(falta ? `${falta} item(ns) sem conferir` : 'Tudo conferido. Boa viagem!'), 100);
  });
}
function cuidado(v, inicio, rotulo) {
  const p = db.plano.find(x => x.veiculo === v.id && x.nome.startsWith(inicio)); if (!p) return toast('Item não está no plano');
  if (!confirm(`Registrar “${rotulo}” hoje, aos ${dec(kmAtual(v), 0)} km?`)) return;
  db.manutencoes.push({ id: uid(), veiculo: v.id, item: p.id, data: hoje(), km: kmAtual(v), total: 0, desc: rotulo }); commit(); toast('Registrado');
}
function cuidadosCaixa(v) {
  const c = db.cfg['check_' + v.id];
  return caixa('Antes de sair e cuidados rápidos', vazio(c ? `Última conferência ${quando(c.data)}${c.falta ? `, com ${c.falta} item(ns) sem conferir` : ', completa'}.` : 'Faça a conferência antes de pegar a estrada.')
    + `<div class="acts">${bt(ic('lista') + 'Conferir agora', () => checklist(v), 'pri')}</div><div class="acts">${v.tipo === 'moto' ? bt('Lubrifiquei a corrente', () => cuidado(v, 'Corrente', 'Corrente lubrificada')) : ''}${bt('Calibrei os pneus', () => cuidado(v, 'Calibragem', 'Pneus calibrados'))}</div>`);
}
function orcamentoCaixa(v) {
  const meta = +db.cfg.orcamento || 0, mes = hoje().slice(0, 7), g = gastos().filter(x => x.data.startsWith(mes)).reduce((a, x) => a + x.valor, 0);
  const editarMeta = () => form('Orçamento mensal', [{ k: 'v', t: 'Quanto pretende gastar por mês (R$)', tipo: 'money' }], { v: meta || '' }, o => { db.cfg.orcamento = +o.v || 0; });
  return caixa('Orçamento do mês', (meta ? linha('Gasto', `${brl(g)} de ${brl(meta)}`) + `<div class="bar"><i style="width:${Math.min(100, g / meta * 100)}%"></i></div>` + vazio(g > meta ? `Passou ${brl(g - meta)}.` : `Ainda pode gastar ${brl(meta - g)}.`) : vazio('Defina um limite para acompanhar os gastos.')) + `<div class="acts">${bt(meta ? 'Mudar limite' : 'Definir limite', editarMeta)}</div>`);
}
const CPN = [{ k: 'pos', t: 'Posição', tipo: 'select', op: ['Dianteiro', 'Traseiro', 'Estepe'] }, { k: 'marca', t: 'Marca e medida' }, { k: 'data', t: 'Instalado em', tipo: 'date', req: true }, { k: 'km', t: 'Km na instalação', tipo: 'number', req: true }, { k: 'vida', t: 'Duração esperada (km)', tipo: 'number', req: true }];
const pneu = i => editar('pneus', 'pneu', CPN, i, { veiculo: atual().id, pos: 'Dianteiro', data: hoje(), km: kmAtual(atual()), vida: atual().tipo === 'moto' ? 15000 : 40000 });
function pneusCaixa(v) {
  return caixa('Pneus', (doV('pneus').map(p => { const uso = Math.max(0, kmAtual(v) - p.km), pc = p.vida ? Math.min(100, uso / p.vida * 100) : 0; return linha(`${esc(p.pos)}${p.marca ? ' · ' + esc(p.marca) : ''}<div class="small ${pc >= 80 ? 'warn' : ''}">${dec(uso, 0)} km rodados · ${dec(pc, 0)}% da duração esperada</div><div class="bar"><i style="width:${pc}%"></i></div>`, '', () => pneu(p)); }).join('') || vazio('Cadastre os pneus para acompanhar o desgaste.')) + `<div class="acts">${bt('+ Pneu', () => pneu())}</div>` + vazio('É uma estimativa pela quilometragem. Olhe sempre o sulco.'));
}
function eventos(v) {
  return [...doV('abastecimentos').map(x => [x.data, 'Abastecimento', `${dec(+x.litros || 0, 1)} L · ${brl(x.total)} · ${dec(+x.km || 0, 0)} km`]),
    ...doV('manutencoes').map(x => [x.data, db.plano.find(p => p.id === x.item)?.nome || 'Serviço', `${x.desc || ''} ${+x.total ? brl(x.total) : ''} · ${dec(+x.km || 0, 0)} km`]),
    ...doV('despesas').map(x => [x.data, x.cat, `${x.desc || ''} ${brl(x.total)}`]),
    ...doV('leituras').map(x => [x.data, 'Leitura de km', `${dec(x.km, 0)} km`]),
    ...doV('percursos').map(x => [x.data, 'Percurso', `${x.destino} · ${dec(+x.dist || 0, 0)} km`])].sort((a, b) => b[0].localeCompare(a[0]));
}
async function compartilhar(v) {
  const texto = `Histórico: ${v.nome} ${v.marca || ''} ${v.ano || ''}\nKm atual: ${dec(kmAtual(v), 0)}\n\n` + eventos(v).filter(e => e[1] !== 'Leitura de km').map(e => `${br(e[0])} - ${e[1]} - ${e[2].trim()}`).join('\n');
  picking = Date.now();
  try { if (navigator.share) await navigator.share({ title: 'Histórico do veículo', text: texto }); else baixar('historico-veiculo.txt', texto, 'text/plain'); } catch (e) { }
  picking = 0;
}
function historicoCaixa(v) {
  const l = eventos(v);
  return caixa('Histórico completo', (l.length ? `<details><summary>${l.length} registro(s)</summary>${l.slice(0, 60).map(e => linha(`${esc(e[1])}<div class="small">${br(e[0])} · ${esc(e[2])}</div>`)).join('')}</details><div class="acts">${bt('Enviar para o mecânico', () => compartilhar(v))}</div>` : vazio('Tudo o que você registrar aparece aqui, em ordem de data.')));
}
const CCT = [{ k: 'nome', t: 'Nome', req: true }, { k: 'tipo', t: 'Tipo', tipo: 'select', op: ['Oficina', 'Borracharia', 'Posto', 'Seguro', 'Guincho', 'Outro'] }, { k: 'tel', t: 'Telefone' }, { k: 'obs', t: 'Observação' }];
const contato = i => editar('contatos', 'contato', CCT, i, { tipo: 'Oficina' });
const fone = t => String(t || '').replace(/[^\d+]/g, '');
const mapa = q => 'https://www.google.com/maps/search/' + encodeURIComponent(q + ' perto de mim');
function contatosCaixa() {
  return caixa('Oficinas e contatos', (db.contatos.map(c => linha(`${esc(c.nome)}<div class="small">${esc(c.tipo)} ${esc(c.tel || '')} ${esc(c.obs || '')}</div>`, ic('editar'), () => contato(c)) + (fone(c.tel) ? link('tel:' + fone(c.tel), 'Ligar para ' + esc(c.nome)) : '')).join('') || vazio('Guarde o telefone da sua oficina e do guincho.')) + `<div class="acts">${bt('+ Contato', () => contato())}</div>` + link(mapa('posto de gasolina'), 'Postos perto de mim') + link(mapa('oficina de moto'), 'Oficinas perto de mim') + link(mapa('borracharia'), 'Borracharias perto de mim'));
}
function sosCaixa() {
  const s = db.cfg.sos || {};
  const editarSos = () => form('Ficha de emergência', [{ k: 'sangue', t: 'Tipo sanguíneo' }, { k: 'nome', t: 'Contato de emergência' }, { k: 'tel', t: 'Telefone do contato' }, { k: 'obs', t: 'Alergias, remédios, plano de saúde', tipo: 'area' }], s, o => { db.cfg.sos = o; });
  return caixa('Emergência', (s.sangue ? linha('Tipo sanguíneo', esc(s.sangue)) : '') + (s.nome ? linha('Avisar', esc(s.nome)) : '') + (s.obs ? linha(esc(s.obs)) : '') + (fone(s.tel) ? link('tel:' + fone(s.tel), 'Ligar para o contato') : '') + link('tel:192', 'SAMU 192') + link('tel:193', 'Bombeiros 193') + `<div class="acts">${bt('Preencher ficha', editarSos)}</div>`);
}
/* ---------- tempo para rodar e previsão no caminho ---------- */
const HORAS = 'temperature_2m,precipitation_probability,precipitation,wind_gusts_10m,weather_code';
const previsaoHoras = async c => (await pegar(`https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lon}&hourly=${HORAS}&forecast_days=16&timezone=America%2FSao_Paulo`)).hourly;
function naHora(h, quandoISO) {
  const i = h.time.indexOf(quandoISO); if (i < 0) return null;
  return { t: Math.round(h.temperature_2m[i]), chance: h.precipitation_probability[i] ?? 0, mm: h.precipitation[i] || 0, vento: Math.round(h.wind_gusts_10m[i] || 0), cod: h.weather_code[i] };
}
function avaliar(p, moto) {
  const m = []; let n = 0;
  const pior = (x, txt) => { n = Math.max(n, x); m.push(txt); };
  if (p.cod >= 95) pior(2, 'risco de temporal');
  else if (p.mm >= 4 || p.chance >= 80) pior(moto ? 2 : 1, 'chuva provável');
  else if (p.chance >= 40 || p.mm > 0) pior(1, 'pode chover');
  if (p.cod === 45 || p.cod === 48) pior(1, 'neblina');
  if (p.vento >= (moto ? 60 : 80)) pior(2, 'rajadas muito fortes'); else if (moto && p.vento >= 40) pior(1, 'vento forte');
  if (moto && p.t <= 12) pior(1, 'frio na estrada'); if (p.t >= 33) pior(1, 'calor forte');
  return { n, motivo: m.join(', ') || 'tempo firme' };
}
const VEREDITO = moto => [['ok', moto ? 'Bom para sair de moto' : 'Bom para sair'], ['warn', 'Saia com atenção'], ['red', 'Melhor adiar, se puder']];
const DICA = (n, moto, motivo) => !moto || !n ? '' : /chov|chuva|temporal/.test(motivo) ? 'Leve capa e luvas, aumente a distância e evite pintura de faixa molhada.' : /vento/.test(motivo) ? 'Reduza a velocidade e cuidado ao passar por caminhões.' : /neblina/.test(motivo) ? 'Farol baixo e mais distância.' : /frio/.test(motivo) ? 'Vá agasalhado, com luvas.' : 'Beba água e faça pausas.';
const horaISO = (d, h) => `${d}T${String(h).padStart(2, '0')}:00`;
/* agora, na sua cidade (junto com as outras atualizações) */
async function rodarWeb() {
  const c = db.cfg.cidade; if (!c) return;
  const h = await previsaoHoras(c), agoraH = new Date().getHours();
  db.cfg.horas = [0, 1, 2, 3, 6].map(k => { const d = new Date(); d.setHours(agoraH + k); const q = horaISO(iso(d), d.getHours()); const p = naHora(h, q); return p && { q, ...p }; }).filter(Boolean);
}
rodarWeb.rotulo = 'tempo por hora';
function rodarCaixa(v) {
  const moto = v.tipo === 'moto', c = db.cfg.cidade, agoraQ = horaISO(hoje(), new Date().getHours()), l = (db.cfg.horas || []).filter(x => x.q >= agoraQ);
  if (!c || !l.length) return '';
  const piores = l.slice(0, 4).map(p => avaliar(p, moto)).sort((a, b) => b.n - a.n)[0], [cls, txt] = VEREDITO(moto)[piores.n];
  return caixa('Sair agora, em ' + esc(c.nome), `<div class="valor ${cls}">${txt}</div>` + vazio(`Próximas horas: ${piores.motivo}. ${DICA(piores.n, moto, piores.motivo)}`) + l.map(p => linha(`${+p.q.slice(11, 13)}h<div class="small">Chuva ${p.chance}% · rajadas ${p.vento} km/h</div>`, p.t + '°')).join(''));
}
/* viagem: saída, meio do caminho e chegada, no horário estimado de cada ponto */
async function acharCidade(nome) {
  const [n, uf] = nome.split(/\s*[,\-\/]\s*(?=[A-Za-z]{2}$)/);
  const l = (await pegar('https://geocoding-api.open-meteo.com/v1/search?count=10&language=pt&countryCode=BR&name=' + encodeURIComponent(n.trim()))).results || [];
  return l.map(x => ({ nome: x.name, uf: x.admin1 || '', lat: x.latitude, lon: x.longitude }));
}
function reta(a, b) { const r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos((a.lat + b.lat) * r / 2), y = (b.lat - a.lat) * r; return Math.sqrt(x * x + y * y) * 6371; }
async function rota(a, b) {
  try {
    const j = await pegar(`https://router.project-osrm.org/route/v1/driving/${a.lon},${a.lat};${b.lon},${b.lat}?overview=simplified&geometries=geojson`), r = j.routes[0], g = r.geometry.coordinates, m = g[Math.floor(g.length / 2)];
    return { km: r.distance / 1000, h: r.duration / 3600, meio: { lat: m[1], lon: m[0] } };
  } catch (e) { const km = reta(a, b) * 1.3; return { km, h: km / 65, meio: { lat: (a.lat + b.lat) / 2, lon: (a.lon + b.lon) / 2 }, aprox: true }; }
}
async function calcularViagem(de, para, dia, hora) {
  const r = await rota(de, para), saida = new Date(`${dia}T${hora}:00`);
  const pontos = [['Saída', de.nome, de, 0], ['Meio do caminho', '', r.meio, r.h / 2], ['Chegada', para.nome, para, r.h]];
  const lista = [];
  for (const [rot, nome, c, depois] of pontos) {
    const t = new Date(saida.getTime() + depois * 36e5), q = horaISO(iso(t), t.getHours()), p = naHora(await previsaoHoras(c), q);
    lista.push({ rot, nome, q, p });
  }
  db.cfg.viagem = { de: de.nome, para: para.nome, dia, hora, km: Math.round(r.km), horas: r.h, aprox: !!r.aprox, lista, em: Date.now() };
}
function planejarViagem() {
  const c = db.cfg.cidade;
  form('Para onde você vai?', [{ k: 'de', t: 'Saindo de (cidade, UF)', req: true }, { k: 'para', t: 'Indo para (cidade, UF)', req: true }, { k: 'dia', t: 'Dia (até 15 dias à frente)', tipo: 'date', req: true }, { k: 'hora', t: 'Horário de saída', tipo: 'time', req: true }], { de: c?.nome || '', dia: hoje(), hora: new Date().toTimeString().slice(0, 5) }, o => {
    if (o.dia < hoje() || dias(hoje(), o.dia) > 14) { alert('Escolha um dia entre hoje e os próximos 14 dias.'); return false; }
    setTimeout(async () => {
      toast('Consultando a previsão…');
      try {
        const lados = [c && o.de === c.nome ? [c] : await acharCidade(o.de), await acharCidade(o.para)];
        if (lados.some(l => !l.length)) return alert('Não achei uma das cidades. Escreva como “Cidade, UF”.');
        const escolher = () => { const i = lados.findIndex(l => l.length > 1); if (i < 0) return calcularViagem(lados[0][0], lados[1][0], o.dia, o.hora).then(() => { commit(); toast('Previsão pronta'); }).catch(falhou);
          form(i ? 'Qual destino?' : 'Qual saída?', [{ k: 'x', t: 'Cidade', tipo: 'select', op: lados[i].map((x, n) => [n, `${x.nome} · ${x.uf}`]) }], {}, s => { lados[i] = [lados[i][+s.x]]; setTimeout(escolher); }); };
        escolher();
      } catch (e) { falhou(); }
    });
  });
}
const falhou = () => alert('Não consegui a previsão agora. Confira a internet e tente de novo.');
function viagemCaixa(v) {
  const moto = v.tipo === 'moto', x = db.cfg.viagem, botao = `<div class="acts">${bt(ic('rota') + (x ? 'Outra viagem' : 'Vou viajar'), planejarViagem, 'pri')}</div>`;
  if (!x || x.dia < hoje()) return caixa('Previsão para viagem', vazio('Diga para onde e quando vai. Mostro o tempo na saída, no caminho e na chegada.') + botao);
  const av = x.lista.filter(l => l.p).map(l => avaliar(l.p, moto)).sort((a, b) => b.n - a.n)[0];
  const c = consumos(v), kml = c.length ? media(c.map(y => y.kml)) : 0, h = Math.floor(x.horas), min = Math.round((x.horas - h) * 60);
  return caixa(`${esc(x.de)} → ${esc(x.para)}`, (av ? `<div class="valor ${VEREDITO(moto)[av.n][0]}">${VEREDITO(moto)[av.n][1]}</div>` + vazio(`${av.motivo}. ${DICA(av.n, moto, av.motivo)}`) : vazio('Sem previsão para esse horário.'))
    + vazio(`${br(x.dia)} às ${x.hora} · cerca de ${x.km} km, ${h} h ${min} min${x.aprox ? ' (distância aproximada)' : ''}${kml ? ` · ${dec(x.km / kml, 1)} L de combustível` : ''}`)
    + x.lista.map(l => linha(`${l.rot}${l.nome ? ': ' + esc(l.nome) : ''}<div class="small">${br(l.q.slice(0, 10)).slice(0, 5)} ${+l.q.slice(11, 13)}h${l.p ? ` · chuva ${l.p.chance}% · rajadas ${l.p.vento} km/h` : ''}</div>`, l.p ? l.p.t + '°' : '—')).join('')
    + vazio(`Consultado ${new Date(x.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}. A previsão muda: confira de novo antes de sair.`) + botao, 'wide');
}

/* ---------- ficha do modelo: manual oficial Honda CG 160 Fan/Titan 2021 (D2203-MAN-1255) ---------- */
const FAN = {
  nome: 'Honda CG 160 Fan 2021',
  manual: 'https://www.honda.com.br/pos-venda/motos/sites/customer_service_motos/files/manuais/MP%20CG%20160%20FAN_TITAN%20(2021)%20D2203-MAN-1255_WEB.pdf',
  padrao: { tanque: 16.1, oleo: '10W-30 SL JASO MA · 1,0 L na troca', pneu: '80/100-18 (diant.) e 90/90-18 (tras.)', libras: '25 / 29 psi (33 com garupa)', combustivel: 'Flex' },
  ficha: [['Óleo do motor', 'SAE 10W-30 SL ou superior (JASO MA). 1,0 L na troca; 1,2 L após desmontar o motor.'], ['Pneu dianteiro', '80/100-18 · 25 psi · sulco mínimo 1,5 mm'], ['Pneu traseiro', '90/90-18 · 29 psi sozinho, 33 psi com garupa · sulco mínimo 2,0 mm'], ['Corrente', 'Folga de 15 a 25 mm (não rode acima de 50 mm) · 118 elos · pinhão 15, coroa 44'], ['Vela', 'NGK CPR8EA-9 · folga 0,80 a 0,90 mm'], ['Bateria', '12 V 4 Ah (DTZ5)'], ['Fusíveis', 'Principal 15 A · demais 10 A'], ['Folgas', 'Embreagem (manete) 10 a 20 mm · pedal do freio traseiro 20 a 30 mm'], ['Tanque', '16,1 L, com cerca de 3,1 L de reserva'], ['Fluido de freio', 'DOT 4, de embalagem lacrada, trocar a cada 2 anos']],
  /* [nome, km, meses] */
  plano: [['Óleo do motor', 6000, 12], ['Filtro de óleo (tela e centrífugo): limpar', 12000, 0], ['Filtro de ar (trocar, não soprar)', 18000, 0], ['Filtro de combustível', 12000, 0], ['Vela de ignição', 12000, 0], ['Folga das válvulas', 6000, 0], ['Corrente: limpar e lubrificar', 1000, 0], ['Calibragem dos pneus', 1000, 1], ['Freios: pastilha e sapata', 6000, 0], ['Fluido de freio (DOT 4)', 0, 24], ['Embreagem, acelerador e cavalete', 6000, 0], ['Rodas, pneus, suspensões e guia da corrente', 6000, 0], ['Coluna de direção, suspensões e articulações (revisão maior)', 18000, 0]],
  relatos: [['Partida falhando, com cara de bateria fraca', 'Um dono de CG 160 Fan com 9 meses de uso relatou no Reclame Aqui.', 'Teste bateria e terminais antes de viajar.'], ['Painel falhando ao virar o guidão', 'Tutorial de oficina aponta mau contato no chicote (CG 160 2021).', 'Gire o guidão com a chave ligada e observe o painel.'], ['Carenagens e pontos de ferrugem', 'Citados em resumo de opiniões de donos da Fan 2021.', 'Lave e seque; reaperte carenagens.'], ['Pouco torque', 'Citado no mesmo resumo.', 'É característica do motor, não defeito.'], ['Desgaste cedo da balança, luz de injeção acesa, ruído no freio traseiro e câmbio', 'Relatos de donos de CG 160, sem ano definido.', 'Se notar, registre e leve à concessionária.'], ['Freio pouco firme', 'Opiniões de donos de CG 150/160, de anos variados.', 'Confira a regulagem e as folgas.']]
};
const nomeModelo = v => `${v.marca || v.nome} ${v.ano || ''}`.trim();
const modeloDe = v => v.tipo === 'moto' && /(cg|fan|titan)\W*160|160\W*(fan|titan)/i.test(`${v.marca} ${v.nome}`) && (!v.ano || +v.ano === 2021) && !/start|cargo/i.test(`${v.marca} ${v.nome}`) ? FAN : null;
function aplicarManual(v) {
  const m = modeloDe(v); if (!m) return;
  const antigos = db.plano.filter(p => p.veiculo === v.id);
  const usado = p => p.ultData || p.ultKm !== '' || db.manutencoes.some(x => x.item === p.id);
  const chave = n => n.toLowerCase().split(/[ :(]/).slice(0, 2).join(' ');
  const manter = new Set();
  m.plano.forEach(([nome, km, meses]) => {
    const p = antigos.find(x => !manter.has(x.id) && chave(x.nome) === chave(nome));
    if (p) { Object.assign(p, { nome, km, meses, dias: 0 }); manter.add(p.id); }
    else { const n = { id: uid(), veiculo: v.id, nome, km, meses, ultData: '', ultKm: '' }; db.plano.push(n); manter.add(n.id); }
  });
  db.plano = db.plano.filter(p => p.veiculo !== v.id || manter.has(p.id) || usado(p));
  Object.entries(m.padrao).forEach(([k, val]) => { if (!v[k]) v[k] = val; });
  v.manual = 1;
}
const busca = q => 'https://www.google.com/search?q=' + encodeURIComponent(q);
const link = (url, t) => `<div class="acts"><a href="${esc(url)}" target="_blank" rel="noopener" style="flex:1"><button type="button" style="width:100%">${t}</button></a></div>`;
function fichaModelo() {
  const v = atual(); if (!v) return semVeiculo();
  const m = modeloDe(v), n = nomeModelo(v);
  if (!m) return caixa(esc(n), vazio('Ainda não tenho a ficha deste modelo dentro do app. O app não pesquisa sozinho: use os botões abaixo ou peça para eu incluir o modelo.') + link(busca(`manual do proprietário ${n} pdf`), 'Procurar o manual') + link(busca(`${n} problemas relatados por donos`), 'Procurar relatos') + link(busca(`recall ${n}`), 'Procurar recall'));
  return seletor() + caixa(m.nome, (v.manual ? vazio('Plano de manutenção do manual em uso.') : vazio('Seu cadastro ainda usa o plano genérico.') + `<div class="acts">${bt('Usar o plano do manual', () => { aplicarManual(v); commit(); toast('Plano atualizado'); }, 'pri')}</div>`) + m.ficha.map(([k, t]) => `<details><summary>${k}</summary><p>${t}</p></details>`).join('') + link(m.manual, 'Abrir o manual oficial (PDF)'), 'wide')
    + caixa('O que donos relataram', vazio('São relatos soltos na internet, sem estatística. Não quer dizer que a sua vai ter.') + m.relatos.map(([t, o, d]) => `<details><summary>${t}</summary><p class="small">${o}</p><p>${d}</p></details>`).join(''))
    + caixa('Recall', vazio('Nas buscas de 28/12/2026 não achei recall para a Fan 2021. O recall do garfo vale para motos fabricadas de maio/2017 a abril/2018. Confirme pelo chassi na Honda (0800 701 3432).') + link(busca('recall Honda CG 160 Fan 2021'), 'Verificar novamente'));
}

/* ---------- quilometragem: registro a cada entrada e relatório do período ---------- */
const leiturasDe = v => db.leituras.filter(x => x.veiculo === v.id).sort((a, b) => a.data.localeCompare(b.data) || a.km - b.km);
/* todos os pontos (data, km) conhecidos do veículo */
const pontosKm = v => [...db.leituras, ...db.abastecimentos, ...db.manutencoes, ...db.percursos].filter(x => x.veiculo === v.id && +x.km).map(x => ({ data: x.data, km: +x.km })).sort((a, b) => a.data.localeCompare(b.data) || a.km - b.km);
/* média por dia dos últimos 180 dias; precisa de pelo menos 7 dias de histórico */
function kmDia(v) {
  const l = pontosKm(v).filter(p => p.data >= addDias(hoje(), -180)); if (l.length < 2) return 0;
  const a = l[0], b = l[l.length - 1], d = dias(a.data, b.data);
  return d >= 7 && b.km > a.km ? (b.km - a.km) / d : 0;
}
const previsao = (v, falta) => { const r = kmDia(v); return r && falta > 0 && falta / r < 1500 ? ' · por volta de ' + br(addDias(hoje(), Math.ceil(falta / r))) : ''; };
/* próximo marco de cada item por km: pelo registro, ou pelos múltiplos do intervalo */
function proximos(v) {
  const km = kmAtual(v);
  return db.plano.filter(p => p.veiculo === v.id && +p.km).map(p => {
    const u = ultima(p), tem = u.ultKm !== '' && u.ultKm != null;
    const alvo = tem ? +u.ultKm + +p.km : (Math.floor(km / p.km) + 1) * p.km;
    return { p, alvo, falta: alvo - km, tem };
  }).sort((a, b) => a.falta - b.falta);
}
function relatorio(v, antes, depois) {
  const rod = antes ? depois.km - antes.km : 0, d = antes ? dias(antes.data, depois.data) : 0;
  const plano = db.plano.filter(p => p.veiculo === v.id);
  const venc = plano.map(p => ({ p, s: situacao(p, v) })).filter(x => x.s.cls === 'red' || x.s.cls === 'warn');
  const cruzou = antes ? plano.filter(p => +p.km && ultima(p).ultKm === '' && Math.floor(depois.km / p.km) > Math.floor(antes.km / p.km)) : [];
  const gasto = antes ? gastos().filter(x => x.veiculo === v.id && x.data > antes.data && x.data <= depois.data).reduce((a, x) => a + x.valor, 0) : 0;
  const c = consumos(v), kml = c.length ? media(c.map(x => x.kml)) : 0;
  const li = l => l.length ? '<ul>' + l.map(t => `<li>${t}</li>`).join('') + '</ul>' : '';
  const dl = $('#dlg');
  dl.innerHTML = `<h2>Seu relatório · ${dec(depois.km, 0)} km</h2>`
    + (antes ? `<p>Desde ${br(antes.data)}: <b>${dec(rod, 0)} km</b> em ${d} dia(s)${d > 0 ? ` (${dec(rod / d, 1)} km por dia)` : ''}.${kml && rod ? ` Cerca de ${dec(rod / kml, 1)} L de combustível.` : ''}${gasto ? ` Gastos registrados: ${brl(gasto)}.` : ''}</p>` : '<p>Primeira leitura guardada. No próximo registro eu comparo.</p>')
    + (venc.length ? '<h3 class="red">Fazer agora</h3>' + li(venc.map(x => `${esc(x.p.nome)}: ${x.s.resta}`)) : '')
    + (cruzou.length ? '<h3 class="warn">Você passou destes marcos do manual. Foi feito?</h3>' + li(cruzou.map(p => `${esc(p.nome)} (a cada ${dec(+p.km, 0)} km)`)) + '<p class="small">Registre em Revisão para o app parar de perguntar.</p>' : '')
    + '<h3>Próximos</h3>' + li(proximos(v).filter(x => x.falta >= 0).slice(0, 5).map(x => `${esc(x.p.nome)}: aos ${dec(x.alvo, 0)} km (faltam ${dec(x.falta, 0)})${previsao(v, x.falta)}`))
    + `<p class="small">Calibre os pneus ${v.libras ? '(' + esc(v.libras) + ') ' : ''}e confira óleo, freios e luzes.</p><button type="button" class="pri" id="okr" style="width:100%">Entendi</button>`;
  dl.querySelector('#okr').onclick = () => dl.close();
  if (!dl.open) dl.showModal();
}
function registrarKm(v) {
  if (!v) return;
  const antes = leiturasDe(v).pop() || (kmAtual(v) ? { data: pontosKm(v).pop()?.data || hoje(), km: kmAtual(v) } : null);
  form(`Quantos km tem ${v.nome} hoje?`, [{ k: 'km', t: antes ? `Último: ${dec(antes.km, 0)} km em ${br(antes.data)}` : 'Km no painel', tipo: 'number', req: true }], {}, o => {
    const km = +o.km;
    if (!(km >= 0)) return false;
    if (antes && km < antes.km && !confirm(`${dec(km, 0)} é menor que o último (${dec(antes.km, 0)}). Corrigir mesmo assim?`)) return false;
    if (antes && km < antes.km) { db.leituras = db.leituras.filter(x => x.veiculo !== v.id || x.km <= km); v.km = km; }
    db.leituras = db.leituras.filter(x => !(x.veiculo === v.id && x.data === hoje()));
    const nova = { id: uid(), veiculo: v.id, data: hoje(), km }; db.leituras.push(nova);
    setTimeout(() => relatorio(v, antes && km >= antes.km ? antes : null, nova), 50);
  });
}
function painelKm(v) {
  const r = kmDia(v), p = pontosKm(v), mes = hoje().slice(0, 7);
  const meses = [...Array(6)].map((_, i) => addMeses(mes + '-01', i - 5).slice(0, 7));
  const fimDe = m => Math.max(0, ...p.filter(x => x.data.slice(0, 7) <= m).map(x => x.km));
  const noMes = m => { const antes = fimDe(addMeses(m + '-01', -1).slice(0, 7)) || (p.find(x => x.data.startsWith(m))?.km || 0); return Math.max(0, fimDe(m) - antes); };
  const ab = db.abastecimentos.filter(x => x.veiculo === v.id), sv = db.manutencoes.filter(x => x.veiculo === v.id), g = gastos().filter(x => x.veiculo === v.id);
  return caixa('Meus km por mês', grafico(meses.map(m => [m.slice(5) + '/' + m.slice(2, 4), noMes(m)]), n => dec(n, 0)) + linha('Média por dia', r ? dec(r, 1) + ' km' : 'aguardando 7 dias') + linha('Rodados desde o 1º registro', p.length > 1 ? dec(Math.max(...p.map(x => x.km)) - p[0].km, 0) + ' km' : '—'))
    + caixa('Tudo que você já fez', linha('Abastecimentos', `${ab.length} · ${dec(ab.reduce((a, x) => a + (+x.litros || 0), 0), 1)} L`) + linha('Serviços', sv.length) + linha('Vistorias', db.vistorias.filter(x => x.veiculo === v.id).length) + linha('Gasto total', brl(g.reduce((a, x) => a + x.valor, 0))))
    + caixa('Próximas revisões', proximos(v).slice(0, 6).map(x => linha(`${esc(x.p.nome)}<div class="small">aos ${dec(x.alvo, 0)} km${previsao(v, x.falta)}${x.tem ? '' : ' · marco do manual, sem registro seu'}</div>`, x.falta < 0 ? `<span class="tag red">passou</span>` : dec(x.falta, 0) + ' km')).join('') || vazio('Sem itens por km.'))
    + caixa('Leituras de km', porData(leiturasDe(v)).slice(0, 8).map(x => linha(br(x.data), dec(x.km, 0) + ' km', () => { if (confirm('Excluir esta leitura?')) { db.leituras = db.leituras.filter(q => q.id !== x.id); commit(); } })).join('') || vazio('Nenhuma ainda.'));
}
const T = v => ic(v.tipo === 'moto' ? 'moto' : 'carro');
const atual = () => db.veiculos.find(v => v.id === db.cfg.veiculo) || db.veiculos[0];
const doV = c => db[c].filter(x => x.veiculo === atual()?.id);
const porData = l => [...l].sort((a, b) => b.data.localeCompare(a.data) || (b.km || 0) - (a.km || 0));
const kmAtual = v => Math.max(+v.km || 0, ...db.abastecimentos.filter(x => x.veiculo === v.id).map(x => +x.km || 0), ...db.manutencoes.filter(x => x.veiculo === v.id).map(x => +x.km || 0), ...db.leituras.filter(x => x.veiculo === v.id).map(x => +x.km || 0));

/* intervalos de partida (média do mercado). O manual do veículo manda. [nome, km, meses] */
const PLANO = {
  carro: [['Óleo do motor e filtro', 10000, 12], ['Filtro de ar', 10000, 12], ['Filtro de combustível', 10000, 12], ['Filtro de cabine', 0, 12], ['Calibragem dos pneus (com estepe)', 0, 1], ['Alinhamento e balanceamento', 10000, 12], ['Rodízio dos pneus', 8000, 0], ['Troca dos pneus', 0, 60], ['Fluido de freio', 0, 12], ['Pastilhas e discos (inspeção)', 10000, 0], ['Arrefecimento (aditivo)', 0, 24], ['Correia dentada', 50000, 36], ['Velas', 40000, 0], ['Bateria (teste)', 0, 12], ['Palhetas e luzes', 0, 12]],
  moto: [['Óleo do motor', 5000, 6], ['Filtro de óleo', 10000, 12], ['Filtro de ar', 12000, 12], ['Corrente: limpar e lubrificar', 500, 1], ['Kit relação (inspeção)', 10000, 0], ['Calibragem dos pneus', 0, 1], ['Freios: pastilhas e lonas (inspeção)', 5000, 6], ['Fluido de freio', 0, 12], ['Cabos (embreagem e acelerador)', 5000, 6], ['Vela', 12000, 0], ['Bateria (teste)', 0, 12], ['Suspensão e rolamentos', 10000, 12], ['Luzes, buzina e setas', 0, 1]]
};
function criarPlano(v) { PLANO[v.tipo].forEach(([nome, km, meses]) => db.plano.push({ id: uid(), veiculo: v.id, nome, km, meses, ultData: '', ultKm: '' })); }

/* última vez = a mais recente entre o informado no plano e o histórico */
function ultima(p) {
  const h = porData(db.manutencoes.filter(m => m.item === p.id))[0];
  if (h && (!p.ultData || h.data >= p.ultData)) return { ...p, ultData: h.data, ultKm: h.km };
  return p;
}
function situacao(item, v) {
  const p = ultima(item);
  if (!p.ultData && p.ultKm === '') return { n: 1, cls: 'small', txt: 'Sem registro', resta: 'informe a última vez' };
  const partes = []; let pior = 9;
  const pesa = (n, t) => { partes.push(t); pior = Math.min(pior, n); };
  if (+p.km && p.ultKm !== '') { const r = +p.ultKm + +p.km - kmAtual(v); pesa(r / +p.km, r < 0 ? `passou ${dec(-r, 0)} km` : `faltam ${dec(r, 0)} km`); }
  let venc = '';
  if ((+p.meses || +p.dias) && p.ultData) { venc = addDias(addMeses(p.ultData, +p.meses || 0), +p.dias || 0); const d = dias(hoje(), venc); pesa(d / (dias(p.ultData, venc) || 1), d < 0 ? `venceu ${quando(venc)}` : `${br(venc)} (${quando(venc)})`); }
  if (pior === 9) return { n: 1, cls: 'small', txt: 'Sem registro', resta: 'complete km ou data' };
  return { n: pior, venc, cls: pior < 0 ? 'red' : pior <= .15 ? 'warn' : 'ok', txt: pior < 0 ? 'Vencido' : pior <= .15 ? 'Está perto' : 'Em dia', resta: partes.join(' · ') };
}

const prazo = p => [+p.meses ? p.meses + (+p.meses === 1 ? ' mês' : ' meses') : '', +p.dias ? p.dias + (+p.dias === 1 ? ' dia' : ' dias') : ''].filter(Boolean).join(' e ');

/* MG 2027: Resolução SEF 6.097/2026. Vencimentos por final de placa */
const CAL = { 1: ['02-15', '03-15', '04-14'], 2: ['02-15', '03-15', '04-14'], 3: ['02-16', '03-16', '04-15'], 4: ['02-16', '03-16', '04-15'], 5: ['02-17', '03-17', '04-16'], 6: ['02-17', '03-17', '04-16'], 7: ['02-18', '03-18', '04-19'], 8: ['02-18', '03-18', '04-19'], 9: ['02-19', '03-19', '04-20'], 0: ['02-19', '03-19', '04-20'] };
function ipva(v) {
  const isento = v.ano && 2027 - v.ano >= 20;
  const venal = +v.venal || v.fipeHist?.at(-1)?.valor || 0;
  const valor = +v.ipva || (venal ? venal * (v.tipo === 'moto' ? .02 : .04) : 0);
  const fim = String(v.placa || '').replace(/\D/g, '').slice(-1);
  return { isento, valor: isento ? 0 : valor, datas: fim === '' ? [] : CAL[fim].map(d => '2027-' + d) };
}
/* obrigações e lembretes de um veículo, em ordem de data */
function obrigacoes(v) {
  const l = [], i = ipva(v), feito = k => db.cfg['pg_' + v.id + '_' + k];
  if (!i.isento) i.datas.forEach((d, n) => l.push({ k: 'ipva' + n, data: d, t: `IPVA 2027 · ${n === 0 ? 'cota única ou 1ª parcela' : (n + 1) + 'ª parcela'}`, valor: i.valor ? (n === 0 ? `${brl(i.valor * .97)} à vista ou ${brl(i.valor / 3)}` : brl(i.valor / 3)) : '' }));
  l.push({ k: 'lic', data: '2027-03-31', t: 'Taxa de licenciamento 2027', valor: brl(db.cfg.dados?.licenciamento || 36.09) });
  if (v.seguroFim) l.push({ k: 'seg' + v.seguroFim, data: v.seguroFim, t: 'Fim do seguro', valor: v.seguradora || '' });
  return l.filter(x => !feito(x.k)).map(x => ({ ...x, id: v.id + '_' + x.k, pagar: () => {
    const chaves = x.k === 'ipva0' && confirm('Pagou o IPVA à vista (cota única)?\nOK = baixa as 3 parcelas · Cancelar = só a 1ª parcela') ? ['ipva0', 'ipva1', 'ipva2'] : [x.k];
    chaves.forEach(k => db.cfg['pg_' + v.id + '_' + k] = hoje()); commit(); toast('Marcado como feito'); }, v }));
}
const todasObrig = () => db.veiculos.flatMap(obrigacoes).sort((a, b) => a.data.localeCompare(b.data));

/* ---------- consumo: entre dois tanques cheios ---------- */
function consumos(v) {
  const l = db.abastecimentos.filter(x => x.veiculo === v.id && +x.km).sort((a, b) => a.km - b.km);
  const r = []; let ini = null, litros = 0, gasto = 0;
  l.forEach(a => {
    if (a.furo || !+a.litros) { ini = a.cheio ? a : null; litros = 0; gasto = 0; return; }
    if (ini) { litros += +a.litros; gasto += +a.total; }
    if (a.cheio) { if (ini && a.km > ini.km && litros) r.push({ data: a.data, kml: (a.km - ini.km) / litros, rkm: gasto / (a.km - ini.km), comb: a.comb }); ini = a; litros = 0; gasto = 0; }
  });
  return r;
}
const media = l => l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0;

/* ---------- formulários ---------- */
const CV = [{ k: 'nome', t: 'Apelido ou nome (ex.: Fan 160)', req: true }, { k: 'tipo', t: 'Tipo', tipo: 'select', op: [['carro', 'Carro'], ['moto', 'Moto']] }, { k: 'marca', t: 'Marca e modelo' }, { k: 'ano', t: 'Ano de fabricação', tipo: 'number' }, { k: 'placa', t: 'Placa' }, { k: 'km', t: 'Quilometragem atual', tipo: 'number' }, { k: 'cor', t: 'Cor' }, { k: 'combustivel', t: 'Combustível', tipo: 'select', op: ['Flex', 'Gasolina', 'Etanol', 'Diesel', 'Elétrico'] }, { k: 'tanque', t: 'Tanque (litros)', tipo: 'number' }, { k: 'venal', t: 'Valor venal/FIPE (R$), para estimar o IPVA', tipo: 'money' }, { k: 'ipva', t: 'Valor oficial do IPVA 2027 (se já consultou)', tipo: 'money' }, { k: 'oleo', t: 'Óleo (tipo e quantidade, do manual)' }, { k: 'pneu', t: 'Medida dos pneus' }, { k: 'libras', t: 'Calibragem (dianteiro / traseiro)' }, { k: 'seguradora', t: 'Seguradora e telefone 24h' }, { k: 'seguroFim', t: 'Seguro vence em', tipo: 'date' }, { k: 'obs', t: 'Observações (chassi, Renavam, filtros…)', tipo: 'area' }];
const novoVeiculo = item => editar('veiculos', 'veículo', CV, item, { tipo: 'carro' }, v => { db.cfg.veiculo = v.id; if (!item) criarPlano(v); if (!v.manual) aplicarManual(v); });
const precisa = () => { if (atual()) return true; novoVeiculo(); return false; };
const dv = () => ({ veiculo: atual().id, data: hoje(), km: kmAtual(atual()) || '' });
const CA = [{ k: 'data', t: 'Data', tipo: 'date', req: true }, { k: 'km', t: 'Km no painel', tipo: 'number', req: true }, { k: 'comb', t: 'Combustível', tipo: 'select', op: ['Gasolina', 'Etanol', 'Diesel', 'Gasolina aditivada'] }, { k: 'litros', t: 'Litros (ou informe preço e total)', tipo: 'number' }, { k: 'preco', t: 'Preço por litro (R$)', tipo: 'money' }, { k: 'total', t: 'Total pago (R$)', tipo: 'money', req: true }, { k: 'furo', t: 'Esqueci de registrar o abastecimento anterior', tipo: 'check' }, { k: 'cheio', t: 'Encheu o tanque', tipo: 'check', v: true }, { k: 'posto', t: 'Posto' }];
const abastecer = i => { if (precisa()) editar('abastecimentos', 'abastecimento', CA, i, dv(), a => { if (!+a.litros && +a.preco) a.litros = Math.round(a.total / a.preco * 1000) / 1000; if (!+a.litros) alert('Sem litros ou preço, este abastecimento não entra no consumo.'); }); };
const CM = () => [{ k: 'item', t: 'Item do plano', tipo: 'select', op: [['', 'Outro serviço'], ...doV('plano').map(p => [p.id, p.nome])] }, { k: 'desc', t: 'Descrição' }, { k: 'data', t: 'Data', tipo: 'date', req: true }, { k: 'km', t: 'Km', tipo: 'number' }, { k: 'total', t: 'Valor (R$)', tipo: 'money' }, { k: 'oficina', t: 'Oficina' }, { k: 'garantia', t: 'Garantia até', tipo: 'date' }];
function manutencao(i, item) {
  if (!precisa()) return;
  editar('manutencoes', 'serviço', CM(), i, { ...dv(), item: item || '' });
}
const CATS = ['Seguro', 'IPVA', 'Licenciamento', 'Estacionamento', 'Pedágio', 'Lavagem', 'Acessórios', 'Documentação', 'Financiamento', 'Outros'];
const despesa = i => { if (precisa()) editar('despesas', 'despesa', [{ k: 'cat', t: 'Categoria', tipo: 'select', op: CATS }, { k: 'desc', t: 'Descrição' }, { k: 'data', t: 'Data', tipo: 'date', req: true }, { k: 'total', t: 'Valor (R$)', tipo: 'money', req: true }], i, { veiculo: atual().id, data: hoje() }); };
const PLC = [{ k: 'nome', t: 'Item', req: true }, { k: 'km', t: 'A cada quantos km (0 = não usa)', tipo: 'number' }, { k: 'meses', t: 'A cada quantos meses (0 = não usa)', tipo: 'number' }, { k: 'dias', t: 'E/ou a cada quantos dias (0 = não usa)', tipo: 'number' }, { k: 'ultData', t: 'Última vez (data)', tipo: 'date' }, { k: 'ultKm', t: 'Última vez (km)', tipo: 'number' }];
const NAT = { Leve: [88.38, 3], 'Média': [130.16, 4], Grave: [195.23, 5], 'Gravíssima': [293.47, 7] };
const multa = i => { if (precisa()) editar('multas', 'multa', [{ k: 'desc', t: 'Infração', req: true }, { k: 'data', t: 'Data da infração', tipo: 'date', req: true }, { k: 'natureza', t: 'Natureza', tipo: 'select', op: Object.keys(NAT) }, { k: 'total', t: 'Valor (vazio = valor da tabela)', tipo: 'money' }, { k: 'venc', t: 'Vencimento', tipo: 'date' }, { k: 'paga', t: 'Já paguei', tipo: 'check' }, { k: 'minha', t: 'Os pontos são da minha CNH', tipo: 'check', v: true }], i, { veiculo: atual().id, data: hoje() }, m => { if (m.total === '') m.total = NAT[m.natureza][0]; }); };
function pontos() {
  const l = db.multas.filter(m => m.minha && m.data > addMeses(hoje(), -12));
  const grav = l.filter(m => m.natureza === 'Gravíssima').length;
  return { p: l.reduce((a, m) => a + NAT[m.natureza][1], 0), lim: grav >= 2 ? 20 : grav === 1 ? 30 : 40 };
}
const gastos = () => ['abastecimentos', 'manutencoes', 'despesas', 'multas'].flatMap(c => db[c].filter(x => c !== 'multas' || x.paga).map(x => ({ veiculo: x.veiculo, data: x.data, valor: +x.total || 0, tipo: { abastecimentos: 'Combustível', manutencoes: 'Manutenção', despesas: x.cat, multas: 'Multas' }[c], desc: x.desc || x.posto || x.natureza || x.comb || '', km: x.km })));

/* ---------- lembretes, percursos, receitas, vistoria ---------- */
const CL = [{ k: 'titulo', t: 'Lembrar de', req: true }, { k: 'data', t: 'Na data', tipo: 'date' }, { k: 'km', t: 'Ou ao chegar no km', tipo: 'number' }, { k: 'meses', t: 'Repetir a cada (meses)', tipo: 'number' }, { k: 'cadaDias', t: 'E/ou repetir a cada (dias)', tipo: 'number' }, { k: 'cadaKm', t: 'Repetir a cada (km)', tipo: 'number' }];
const lembrete = i => { if (precisa()) editar('lembretes', 'lembrete', CL, i, { veiculo: atual().id }); };
const venceu = (l, v) => (l.data && l.data <= addDias(hoje(), 7)) || (+l.km && kmAtual(v) >= l.km - 200);
function concluirLembrete(l) {
  if (!confirm('Concluir: ' + l.titulo + '?')) return;
  if (+l.meses || +l.cadaDias || +l.cadaKm) { if (+l.meses || +l.cadaDias) l.data = addDias(addMeses(hoje(), +l.meses || 0), +l.cadaDias || 0); else l.data = ''; l.km = +l.cadaKm ? kmAtual(atual()) + +l.cadaKm : ''; }
  else db.lembretes = db.lembretes.filter(x => x.id !== l.id);
  commit();
}
const lembretesCaixa = () => caixa('Meus lembretes', (doV('lembretes').map(l => linha(`${esc(l.titulo)}<div class="small ${venceu(l, atual()) ? 'red' : ''}">${[l.data ? br(l.data) + ' · ' + quando(l.data) : '', +l.km ? 'aos ' + dec(+l.km, 0) + ' km' : ''].filter(Boolean).join(' · ')}</div>`, ic('circulo'), () => concluirLembrete(l))).join('') || vazio('Ex.: trocar capacete, vistoria, mensalidade.'))
  + `<div class="acts">${bt('+ Lembrete', () => lembrete(), 'pri')}${doV('lembretes').length ? bt('Editar', () => form('Editar lembrete', [{ k: 'id', t: 'Qual', tipo: 'select', op: doV('lembretes').map(l => [l.id, l.titulo]) }], {}, o => { setTimeout(() => lembrete(db.lembretes.find(l => l.id === o.id))); })) : ''}</div>`);
const percurso = i => { if (precisa()) editar('percursos', 'percurso', [{ k: 'data', t: 'Data', tipo: 'date', req: true }, { k: 'destino', t: 'Trajeto', req: true }, { k: 'dist', t: 'Distância (km)', tipo: 'number', req: true }, { k: 'motivo', t: 'Motivo' }], i, { veiculo: atual().id, data: hoje() }); };
const receita = i => { if (precisa()) editar('receitas', 'receita', [{ k: 'data', t: 'Data', tipo: 'date', req: true }, { k: 'desc', t: 'De onde (carona, entrega, reembolso…)', req: true }, { k: 'total', t: 'Valor (R$)', tipo: 'money', req: true }], i, { veiculo: atual().id, data: hoje() }); };
const VIST = { carro: ['Pneus e estepe', 'Nível do óleo', 'Água do radiador', 'Freios', 'Luzes e setas', 'Palhetas', 'Macaco, triângulo e chave de roda', 'CNH e CRLV no celular'], moto: ['Pneus', 'Nível do óleo', 'Corrente', 'Freios', 'Faróis, setas e buzina', 'Retrovisores', 'Capacete e viseira', 'CNH e CRLV no celular'] };
function vistoriar() {
  if (!precisa()) return;
  const itens = VIST[atual().tipo];
  form('Vistoria: marque o que está OK', [...itens.map((t, i) => ({ k: 'i' + i, t, tipo: 'check' })), { k: 'obs', t: 'Problemas encontrados', tipo: 'area' }], {}, o => { const ruins = itens.filter((_, i) => !o['i' + i]); db.vistorias.push({ id: uid(), veiculo: atual().id, data: hoje(), ruins, obs: o.obs }); });
}
function viagem() {
  const v = atual(), c = consumos(v);
  form('Calculadora de viagem', [{ k: 'dist', t: 'Distância total, ida e volta (km)', tipo: 'number', req: true }, { k: 'kml', t: 'Consumo (km/l)', tipo: 'number', req: true, v: c.length ? Math.round(media(c.map(x => x.kml)) * 10) / 10 : '' }, { k: 'preco', t: 'Preço do litro (R$)', tipo: 'money', req: true }, { k: 'ped', t: 'Pedágios (R$)', tipo: 'money' }, { k: 'pes', t: 'Dividir entre quantas pessoas', tipo: 'number', v: 1 }], {}, o => {
    if (!(o.dist > 0 && o.kml > 0)) { alert('Informe distância e consumo.'); return false; }
    const lit = o.dist / o.kml, tot = lit * o.preco + (+o.ped || 0);
    alert(`Combustível: ${dec(lit, 1)} litros\nCusto total: ${brl(tot)}\nPor pessoa: ${brl(tot / Math.max(1, +o.pes || 1))}`); return false;
  });
}

/* custo por km: todos os gastos dividido pela distância entre o primeiro e o último registro */
function custoKm(v) {
  const l = gastos().filter(x => x.veiculo === v.id && +x.km);
  if (l.length < 2) return 0;
  const min = Math.min(...l.map(x => +x.km)), max = Math.max(...l.map(x => +x.km)), ini = l.filter(x => +x.km === min).map(x => x.data).sort()[0];
  return max - min >= 100 ? gastos().filter(x => x.veiculo === v.id && (+x.km ? +x.km > min : x.data > ini)).reduce((a, x) => a + x.valor, 0) / (max - min) : 0;
}

/* ---------- telas ---------- */
const seletor = () => db.veiculos.length > 1 ? `<div class="chips">${db.veiculos.map(v => bt(T(v) + ' ' + esc(v.nome), () => { db.cfg.veiculo = v.id; commit(); }, v.id === atual().id ? 'on' : '')).join('')}</div>` : '';
const semVeiculo = () => caixa('Comece por aqui', vazio('Cadastre seu carro ou sua moto. O app cria o plano de manutenção e o calendário de 2027 sozinho.') + `<div class="acts">${bt('Cadastrar veículo', () => novoVeiculo(), 'pri')}</div>`);

function vInicio() {
  const v = atual(); if (!v) return semVeiculo();
  const c = consumos(v), mes = hoje().slice(0, 7), g = gastos().filter(x => x.veiculo === v.id);
  const alertas = doV('plano').map(p => ({ p, s: situacao(p, v) })).filter(x => x.s.cls === 'red' || x.s.cls === 'warn').sort((a, b) => a.s.n - b.s.n);
  const sem = doV('plano').filter(p => situacao(p, v).txt === 'Sem registro').length;
  const prox = obrigacoes(v).sort((a, b) => a.data.localeCompare(b.data)).slice(0, 4), pt = pontos();
  const meses = [...Array(6)].map((_, i) => addMeses(mes + '-01', i - 5).slice(0, 7));
  return seletor() + `<div class="hero">${T(v)} ${esc(v.marca || v.nome)} ${esc(v.placa || '')}<big>${dec(kmAtual(v), 0)} km</big><div class="small">${alertas.length ? alertas.length + ' item(ns) pedindo atenção' : sem ? sem + ' itens sem registro: preencha em Manutenção' : 'Manutenção em dia'}</div></div>`
    + `<div class="quick">${bt(ic('bomba') + 'Abasteci', () => abastecer(), 'pri')}${bt(ic('chave') + 'Serviço', () => manutencao())}${bt(ic('dinheiro') + 'Despesa', () => despesa())}${bt(ic('pino') + 'Informar km', () => registrarKm(v))}</div>`
    + `<div class="kpis"><div class="box">Gasto no mês<b>${brl(g.filter(x => x.data.startsWith(mes)).reduce((a, x) => a + x.valor, 0))}</b></div><div class="box">Consumo médio<b>${c.length ? dec(media(c.map(x => x.kml))) + ' km/l' : '—'}</b></div><div class="box">Combustível por km<b>${c.length ? brl(media(c.map(x => x.rkm))) : '—'}</b></div><div class="box">Custo total por km<b>${custoKm(v) ? brl(custoKm(v)) : '—'}</b></div><div class="box">Autonomia (tanque cheio)<b>${c.length && +v.tanque ? dec(media(c.map(x => x.kml)) * v.tanque, 0) + ' km' : '—'}</b></div><div class="box">Pontos na CNH (12 m)<b class="${pt.p >= pt.lim * .7 ? 'red' : ''}">${pt.p} de ${pt.lim}</b></div></div><div class="grid">`
    + caixa('Próximos vencimentos', prox.length ? prox.map(o => linha(`${esc(o.t)}<div class="small">${br(o.data)} · ${quando(o.data)} ${o.valor ? '· ' + esc(o.valor) : ''}</div>`, ic('circulo'), () => { if (confirm('Marcar como pago/feito: ' + o.t + '?')) o.pagar(); })).join('') + vazio('Toque para marcar como pago.') : vazio('Nada pendente.'))
    + caixa('Pede atenção', alertas.length ? alertas.slice(0, 6).map(({ p, s }) => linha(`${esc(p.nome)}<div class="small">${s.resta}</div>`, `<span class="tag ${s.cls}">${s.txt}</span>`, () => manutencao(null, p.id))).join('') : vazio('Nenhum item vencido ou perto de vencer.'))
    + rodarCaixa(v) + viagemCaixa(v) + cuidadosCaixa(v) + orcamentoCaixa(v) + fipeCaixa(v) + tempoCaixa() + painelKm(v) + lembretesCaixa() + caixa('Gastos dos últimos 6 meses', grafico(meses.map(m => [m.slice(5) + '/' + m.slice(2, 4), g.filter(x => x.data.startsWith(m)).reduce((a, x) => a + x.valor, 0)]), n => dec(n, 0)), 'wide') + '</div>';
}
function postos(v) {
  const m = {}; db.abastecimentos.filter(a => a.veiculo === v.id && a.posto && +a.litros).forEach(a => { const k = a.posto.trim() + ' · ' + a.comb; m[k] = m[k] || [0, 0]; m[k][0] += +a.total; m[k][1] += +a.litros; });
  return Object.entries(m).map(([k, [t, l]]) => [k, t / l]).sort((a, b) => a[1] - b[1]).map(([k, p]) => linha(esc(k), brl(p) + '/L')).join('') || vazio('Informe o posto nos abastecimentos para comparar.');
}
function vAbast() {
  const v = atual(); if (!v) return semVeiculo();
  const c = consumos(v), l = porData(doV('abastecimentos'));
  return seletor() + `<div class="acts" style="margin-bottom:12px">${bt('+ Abastecimento', () => abastecer(), 'pri')}${bt(ic('rota') + 'Viagem', viagem)}</div><div class="grid">` + refCombustivel()
    + (v.tipo && v.combustivel === 'Flex' ? caixa('Etanol ou gasolina?', `<label for="pe">Preço do etanol (R$)</label><input id="pe" inputmode="decimal"><label for="pg">Preço da gasolina (R$)</label><input id="pg" inputmode="decimal"><p id="res" class="small">Digite os dois preços.</p>`) : '')
    + caixa('Preço médio por posto', postos(v)) + caixa('Consumo (km/l)', c.length ? grafico(c.slice(-8).map(x => [br(x.data).slice(0, 5), x.kml]), n => dec(n)) : vazio('Aparece depois de 2 abastecimentos com tanque cheio.'))
    + caixa('Histórico', l.length ? l.map(a => linha(`${br(a.data)} · ${esc(a.comb)}<div class="small">${dec(+a.litros, 2)} L · ${brl(a.total / a.litros || 0)}/L · ${dec(+a.km, 0)} km ${esc(a.posto || '')}</div>`, brl(a.total), () => abastecer(a))).join('') : vazio('Nenhum abastecimento ainda.'), 'wide') + '</div>';
}
document.addEventListener('input', e => {
  if (e.target.id !== 'pe' && e.target.id !== 'pg') return;
  const a = num($('#pe').value), g = num($('#pg').value), v = atual(); if (!a || !g) return;
  const kml = f => media(consumos(v).filter(x => f(x.comb)).map(x => x.kml));
  const e1 = kml(c => c === 'Etanol'), g1 = kml(c => c.startsWith('Gasolina')), lim = e1 && g1 ? e1 / g1 : .7;
  $('#res').innerHTML = `<b>Abasteça com ${a / g <= lim ? 'ETANOL' : 'GASOLINA'}</b>. O etanol está em ${dec(a / g * 100, 0)}% da gasolina; vale a pena até ${dec(lim * 100, 0)}% (${e1 && g1 ? 'pelo seu consumo' : 'regra geral'}).`;
});
function vManut() {
  const v = atual(); if (!v) return semVeiculo();
  const plano = doV('plano').map(p => ({ p, s: situacao(p, v) })).sort((a, b) => a.s.n - b.s.n);
  const h = porData(doV('manutencoes'));
  return seletor() + `<div class="acts" style="margin-bottom:12px">${bt('+ Serviço feito', () => manutencao(), 'pri')}${bt(ic('lista') + 'Vistoria', vistoriar)}${bt('+ Item no plano', () => editar('plano', 'item', PLC, null, { veiculo: v.id, km: 0, meses: 0 }))}</div><div class="grid">`
    + caixa('Plano de manutenção', vazio('Toque para informar a última vez ou ajustar o intervalo. ' + (atual().manual ? 'Intervalos do manual da sua moto.' : 'Os prazos são médias; confira o manual.')) + plano.map(({ p, s }) => linha(`${esc(p.nome)}<div class="small">${[+p.km ? dec(+p.km, 0) + ' km' : '', prazo(p)].filter(Boolean).join(' ou ')} · ${s.resta}</div>`, `<span class="tag ${s.cls}">${s.txt}</span>`, () => editar('plano', 'item', PLC, p))).join(''))
    + caixa('Vistorias', porData(doV('vistorias')).slice(0, 8).map(x => linha(`${br(x.data)}<div class="small">${esc([x.ruins.length ? 'Verificar: ' + x.ruins.join(', ') : 'Tudo OK', x.obs].filter(Boolean).join(' · '))}</div>`, '', () => { if (confirm('Excluir esta vistoria?')) { db.vistorias = db.vistorias.filter(q => q.id !== x.id); commit(); } })).join('') || vazio('Nenhuma vistoria.')) + caixa('Histórico de serviços', h.length ? h.map(m => linha(`${esc(db.plano.find(p => p.id === m.item)?.nome || m.desc || 'Serviço')}<div class="small">${br(m.data)} ${m.km ? '· ' + dec(+m.km, 0) + ' km' : ''} ${esc(m.oficina || '')}${m.garantia && m.garantia >= hoje() ? ' · garantia até ' + br(m.garantia) : ''}</div>`, m.total !== '' ? brl(m.total) : '', () => manutencao(m))).join('') : vazio('Nada registrado.')) + '</div>';
}
function vDocs() {
  const v = atual(); if (!v) return semVeiculo() + cnh();
  const i = ipva(v), o = obrigacoes(v).sort((a, b) => a.data.localeCompare(b.data));
  return seletor() + '<div class="grid">'
    + caixa('Vencimentos (MG, 2027)', (i.isento ? vazio('Pelo ano informado, o veículo tem 20 anos ou mais: isento de IPVA (o licenciamento continua).') : !i.datas.length ? vazio('Informe a placa no cadastro para ver as datas do IPVA.') : '') + o.map(x => linha(`${esc(x.t)}<div class="small">${br(x.data)} · ${quando(x.data)} ${x.valor ? '· ' + esc(x.valor) : ''}</div>`, ic('circulo'), () => { if (confirm('Marcar como feito: ' + x.t + '?')) x.pagar(); })).join('')
      + vazio(`Cota única tem 3% de desconto; o “Bom Pagador” pode dar mais 3% a quem quitou tudo de 2025 e 2026. Valor por estimativa: ${v.tipo === 'moto' ? '2%' : '4%'} do valor venal. Confirme no site da SEF-MG, MG App ou 155.`)
      + `<div class="acts">${bt(ic('calendario') + 'Lembretes no Calendário', () => { const ev = [...todasObrig().map(x => ({ id: x.id, titulo: `${x.t} (${x.v.nome})`, data: x.data })), ...db.lembretes.filter(l => l.data >= hoje()).map(l => ({ id: l.id, titulo: l.titulo, data: l.data }))]; if (!ev.length) return alert('Nada pendente.'); baixar('garagem-lembretes.ics', ics(ev), 'text/calendar'); }, 'pri')}${bt('Desfazer “feito”', () => { if (confirm('Voltar a mostrar tudo que foi marcado como feito neste veículo?')) { Object.keys(db.cfg).filter(k => k.startsWith('pg_' + v.id)).forEach(k => delete db.cfg[k]); commit(); } })}</div>`)
    + cnh() + multas() + '</div>';
}
function cnh() {
  const val = db.cfg.cnhVal;
  return caixa('Minha CNH', (val ? linha(`Validade ${br(val)}<div class="small">${quando(val)}</div>`, `<span class="tag ${val < hoje() ? 'red' : dias(hoje(), val) < 60 ? 'warn' : 'ok'}">${val < hoje() ? 'Vencida' : 'Válida'}</span>`) : vazio('Informe a validade que está no documento.'))
    + `<div class="acts">${bt('Editar CNH', () => form('Minha CNH', [{ k: 'cnhVal', t: 'Validade', tipo: 'date' }, { k: 'cnhCat', t: 'Categoria', tipo: 'select', op: ['AB', 'A', 'B', 'C', 'D', 'E'] }], db.cfg, o => { Object.assign(db.cfg, o); }))}</div>`
    + vazio('Até 49 anos a validade é de 10 anos (o médico pode reduzir). Renovação automática (Lei 15.428/2026) exige cadastro no RNPC e nenhum ponto em 12 meses; exames médicos continuam. Dirigir com CNH vencida há mais de 30 dias é infração gravíssima.'));
}
function multas() {
  const l = porData(doV('multas')), pt = pontos();
  return caixa('Multas e pontos', `<div>${pt.p} de ${pt.lim} pontos nos últimos 12 meses</div><div class="bar"><i style="width:${Math.min(100, pt.p / pt.lim * 100)}%"></i></div>`
    + l.map(m => linha(`${esc(m.desc)}<div class="small">${br(m.data)} · ${m.natureza} · ${NAT[m.natureza][1]} pts · ${m.paga ? 'paga' : 'em aberto' + (m.venc ? ', vence ' + br(m.venc) : '')}</div>`, brl(m.total), () => multa(m))).join('')
    + `<div class="acts">${bt('+ Multa', () => multa())}</div>` + vazio('Limite: 40 pontos sem gravíssima, 30 com uma, 20 com duas ou mais. Pelo SNE, sem recurso, há desconto de até 40% em multas elegíveis. Multas com fator multiplicador: digite o valor real.'));
}
const GUIA = [
  ['Telefones de emergência', 'SAMU 192 · Bombeiros 193 · Polícia Militar 190 · PRF 191 · Polícia Militar Rodoviária de MG 198.'],
  ['Bati o veículo', '1. Pisca-alerta e triângulo. 2. Se houver ferido, ligue 192 ou 193 e não o mova sem necessidade. 3. Sem feridos, tire o veículo da via. 4. Fotografe tudo, anote placa e contato. 5. Acione o seguro e registre o boletim.'],
  ['Pneu furou (carro)', 'Pare em lugar plano e seguro, puxe o freio de mão, sinalize. Afrouxe os parafusos antes de levantar, use o ponto certo do macaco (manual) e aperte em cruz. Calibre o estepe.'],
  ['Pneu furou (moto)', 'Não ande com pneu vazio. Sinalize, saia da pista e chame socorro ou borracheiro.'],
  ['Não dá partida', 'Luzes fracas indicam bateria. Verifique corta-corrente e descanso lateral (moto), neutro ou embreagem, e combustível. Não insista várias vezes seguidas.'],
  ['Esquentou demais', 'Pare e desligue. NUNCA abra o reservatório quente. Espere esfriar, veja o nível e chame socorro.'],
  ['Antes de viajar', 'Pneus e estepe, óleo, água, freios, luzes, palhetas, corrente (moto), CNH, CRLV digital, telefone do seguro.'],
  ['Toda semana', 'Calibragem com pneus frios, nível do óleo, vazamentos no chão, luzes e freios.'],
  ['Documentos', 'CNH e CRLV valem em formato digital no app CNH do Brasil (antes Carteira Digital de Trânsito). Baixe antes de sair, para abrir sem internet.']
];
const vGuia = () => (atual() ? fichaModelo() : semVeiculo()) + caixa('Guia rápido', GUIA.map(([t, x]) => `<details><summary>${t}</summary><p>${x}</p></details>`).join(''));
function vMais() {
  const v = atual(), g = gastos(), ano = hoje().slice(0, 4);
  const porCat = {}; g.filter(x => x.data.startsWith(ano)).forEach(x => porCat[x.tipo] = (porCat[x.tipo] || 0) + x.valor);
  const tot = Object.values(porCat).reduce((a, b) => a + b, 0);
  return '<div class="grid">' + (v ? historicoCaixa(v) + pneusCaixa(v) : '') + contatosCaixa() + sosCaixa() + caixa('Veículos', db.veiculos.map(x => linha(`${T(x)} ${esc(x.nome)}<div class="small">${esc(x.marca || '')} ${esc(x.placa || '')} ${x.libras ? '· calibragem ' + esc(x.libras) : ''}</div>`, ic('editar'), () => novoVeiculo(x))).join('') + `<div class="acts">${bt('+ Veículo', () => novoVeiculo(), 'pri')}</div>`)
    + caixa('Relatório de ' + ano + ' (todos)', tot ? Object.entries(porCat).sort((a, b) => b[1] - a[1]).map(([k, n]) => linha(`${esc(k)}<div class="bar"><i style="width:${n / tot * 100}%"></i></div>`, brl(n))).join('') + linha('<b>Total</b>', brl(tot)) : vazio('Sem gastos neste ano.'))
    + caixa('Outras despesas', (v ? porData(doV('despesas')).map(d => linha(`${esc(d.cat)}<div class="small">${br(d.data)} ${esc(d.desc || '')}</div>`, brl(d.total), () => despesa(d))).join('') : '') + `<div class="acts">${bt('+ Despesa', () => despesa())}${bt('Exportar planilha (CSV)', () => csv('garagem-gastos.csv', [['Data', 'Veículo', 'Tipo', 'Descrição', 'Km', 'Valor'], ...porData(gastos()).map(x => [br(x.data), db.veiculos.find(q => q.id === x.veiculo)?.nome, x.tipo, x.desc, x.km || '', x.valor.toFixed(2).replace('.', ',')])]))}</div>`)
    + caixa('Ajuda', `<details><summary>Como começar</summary><p>1. Cadastre o veículo. 2. Em Manutenção, toque nos itens e informe a última vez. 3. A cada tanque, toque em “Abasteci”. 4. Faça backup todo mês.</p></details><details><summary>Lembretes</summary><p>O app não avisa fechado. Use “Lembretes no Calendário” e abra o arquivo com o Calendário da Samsung.</p></details>`)
    + caixa('Percursos', (v ? porData(doV('percursos')).slice(0, 15).map(p => linha(`${esc(p.destino)}<div class="small">${br(p.data)} ${esc(p.motivo || '')}</div>`, dec(+p.dist, 0) + ' km', () => percurso(p))).join('') : '') + `<div class="acts">${bt('+ Percurso', () => percurso())}</div>`)
    + caixa('Receitas', (v ? porData(doV('receitas')).slice(0, 15).map(r => linha(`${esc(r.desc)}<div class="small">${br(r.data)}</div>`, brl(r.total), () => receita(r))).join('') + linha('<b>Total no ano</b>', brl(doV('receitas').filter(r => r.data.startsWith(ano)).reduce((a, r) => a + (+r.total || 0), 0))) : '') + `<div class="acts">${bt('+ Receita', () => receita())}</div>`)
    + vAjustesBase() + '</div>';
}
/* excluir veículo leva junto os registros dele */
const limpar = () => { const ids = new Set(db.veiculos.map(v => v.id)); ['abastecimentos', 'manutencoes', 'despesas', 'multas', 'plano', 'lembretes', 'percursos', 'receitas', 'vistorias', 'leituras', 'pneus'].forEach(c => db[c] = db[c].filter(x => ids.has(x.veiculo))); };
iniciar({ id: 'garagem', nome: 'Minha Garagem', logo: 'carro', colecoes: ['veiculos', 'abastecimentos', 'manutencoes', 'despesas', 'multas', 'plano', 'lembretes', 'percursos', 'receitas', 'vistorias', 'leituras', 'pneus', 'contatos'], fontes: [rodarWeb, fipeWeb, dadosWeb], aoAbrir: () => { limpar(); const tinha = atual(); if (tinha) setTimeout(() => { if (!locked && !$('#dlg').open) registrarKm(atual()); }, 400); },
  telas: [{ id: 'inicio', nome: 'Início', icone: 'inicio', ver: vInicio }, { id: 'abast', nome: 'Tanque', titulo: 'Abastecimentos', icone: 'bomba', ver: vAbast }, { id: 'manut', nome: 'Revisão', titulo: 'Manutenção', icone: 'chave', ver: vManut }, { id: 'docs', nome: 'Docs', titulo: 'Documentos e multas', icone: 'doc', ver: vDocs }, { id: 'guia', nome: 'Moto/Guia', titulo: 'Ficha e guia', icone: 'livro', ver: vGuia }, { id: 'mais', nome: 'Mais', icone: 'ajustes', ver: vMais }] });
