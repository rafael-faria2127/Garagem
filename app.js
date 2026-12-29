const T = v => v.tipo === 'moto' ? '🏍️' : '🚗';
const atual = () => db.veiculos.find(v => v.id === db.cfg.veiculo) || db.veiculos[0];
const doV = c => db[c].filter(x => x.veiculo === atual()?.id);
const porData = l => [...l].sort((a, b) => b.data.localeCompare(a.data) || (b.km || 0) - (a.km || 0));
const kmAtual = v => Math.max(+v.km || 0, ...db.abastecimentos.filter(x => x.veiculo === v.id).map(x => +x.km || 0), ...db.manutencoes.filter(x => x.veiculo === v.id).map(x => +x.km || 0));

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
  if (+p.meses && p.ultData) { venc = addMeses(p.ultData, +p.meses); const d = dias(hoje(), venc); pesa(d / (+p.meses * 30), d < 0 ? `venceu ${quando(venc)}` : br(venc)); }
  if (pior === 9) return { n: 1, cls: 'small', txt: 'Sem registro', resta: 'complete km ou data' };
  return { n: pior, venc, cls: pior < 0 ? 'red' : pior <= .15 ? 'warn' : 'ok', txt: pior < 0 ? 'Vencido' : pior <= .15 ? 'Está perto' : 'Em dia', resta: partes.join(' · ') };
}

/* MG 2027: Resolução SEF 6.097/2026. Vencimentos por final de placa */
const CAL = { 1: ['02-15', '03-15', '04-14'], 2: ['02-15', '03-15', '04-14'], 3: ['02-16', '03-16', '04-15'], 4: ['02-16', '03-16', '04-15'], 5: ['02-17', '03-17', '04-16'], 6: ['02-17', '03-17', '04-16'], 7: ['02-18', '03-18', '04-19'], 8: ['02-18', '03-18', '04-19'], 9: ['02-19', '03-19', '04-20'], 0: ['02-19', '03-19', '04-20'] };
function ipva(v) {
  const isento = v.ano && 2027 - v.ano >= 20;
  const valor = +v.ipva || (+v.venal ? +v.venal * (v.tipo === 'moto' ? .02 : .04) : 0);
  const fim = String(v.placa || '').replace(/\D/g, '').slice(-1);
  return { isento, valor: isento ? 0 : valor, datas: fim === '' ? [] : CAL[fim].map(d => '2027-' + d) };
}
/* obrigações e lembretes de um veículo, em ordem de data */
function obrigacoes(v) {
  const l = [], i = ipva(v), feito = k => db.cfg['pg_' + v.id + '_' + k];
  if (!i.isento) i.datas.forEach((d, n) => l.push({ k: 'ipva' + n, data: d, t: `IPVA 2027 · ${n === 0 ? 'cota única ou 1ª parcela' : (n + 1) + 'ª parcela'}`, valor: i.valor ? (n === 0 ? `${brl(i.valor * .97)} à vista ou ${brl(i.valor / 3)}` : brl(i.valor / 3)) : '' }));
  l.push({ k: 'lic', data: '2027-03-31', t: 'Taxa de licenciamento 2027', valor: brl(36.09) });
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
const CV = [{ k: 'nome', t: 'Apelido', req: true }, { k: 'tipo', t: 'Tipo', tipo: 'select', op: [['carro', 'Carro'], ['moto', 'Moto']] }, { k: 'marca', t: 'Marca e modelo' }, { k: 'ano', t: 'Ano de fabricação', tipo: 'number' }, { k: 'placa', t: 'Placa' }, { k: 'km', t: 'Quilometragem atual', tipo: 'number' }, { k: 'cor', t: 'Cor' }, { k: 'combustivel', t: 'Combustível', tipo: 'select', op: ['Flex', 'Gasolina', 'Etanol', 'Diesel', 'Elétrico'] }, { k: 'tanque', t: 'Tanque (litros)', tipo: 'number' }, { k: 'venal', t: 'Valor venal/FIPE (R$), para estimar o IPVA', tipo: 'money' }, { k: 'ipva', t: 'Valor oficial do IPVA 2027 (se já consultou)', tipo: 'money' }, { k: 'oleo', t: 'Óleo (tipo e quantidade, do manual)' }, { k: 'pneu', t: 'Medida dos pneus' }, { k: 'libras', t: 'Calibragem (dianteiro / traseiro)' }, { k: 'seguradora', t: 'Seguradora e telefone 24h' }, { k: 'seguroFim', t: 'Seguro vence em', tipo: 'date' }, { k: 'obs', t: 'Observações (chassi, Renavam, filtros…)', tipo: 'area' }];
const novoVeiculo = item => editar('veiculos', 'veículo', CV, item, { tipo: 'carro' }, v => { db.cfg.veiculo = v.id; if (!item) criarPlano(v); });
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
const PLC = [{ k: 'nome', t: 'Item', req: true }, { k: 'km', t: 'A cada quantos km (0 = não usa)', tipo: 'number' }, { k: 'meses', t: 'A cada quantos meses (0 = não usa)', tipo: 'number' }, { k: 'ultData', t: 'Última vez (data)', tipo: 'date' }, { k: 'ultKm', t: 'Última vez (km)', tipo: 'number' }];
const NAT = { Leve: [88.38, 3], 'Média': [130.16, 4], Grave: [195.23, 5], 'Gravíssima': [293.47, 7] };
const multa = i => { if (precisa()) editar('multas', 'multa', [{ k: 'desc', t: 'Infração', req: true }, { k: 'data', t: 'Data da infração', tipo: 'date', req: true }, { k: 'natureza', t: 'Natureza', tipo: 'select', op: Object.keys(NAT) }, { k: 'total', t: 'Valor (vazio = valor da tabela)', tipo: 'money' }, { k: 'venc', t: 'Vencimento', tipo: 'date' }, { k: 'paga', t: 'Já paguei', tipo: 'check' }, { k: 'minha', t: 'Os pontos são da minha CNH', tipo: 'check', v: true }], i, { veiculo: atual().id, data: hoje() }, m => { if (m.total === '') m.total = NAT[m.natureza][0]; }); };
function pontos() {
  const l = db.multas.filter(m => m.minha && m.data > addMeses(hoje(), -12));
  const grav = l.filter(m => m.natureza === 'Gravíssima').length;
  return { p: l.reduce((a, m) => a + NAT[m.natureza][1], 0), lim: grav >= 2 ? 20 : grav === 1 ? 30 : 40 };
}
const gastos = () => ['abastecimentos', 'manutencoes', 'despesas', 'multas'].flatMap(c => db[c].filter(x => c !== 'multas' || x.paga).map(x => ({ veiculo: x.veiculo, data: x.data, valor: +x.total || 0, tipo: { abastecimentos: 'Combustível', manutencoes: 'Manutenção', despesas: x.cat, multas: 'Multas' }[c], desc: x.desc || x.posto || x.natureza || x.comb || '', km: x.km })));

/* ---------- lembretes, percursos, receitas, vistoria ---------- */
const CL = [{ k: 'titulo', t: 'Lembrar de', req: true }, { k: 'data', t: 'Na data', tipo: 'date' }, { k: 'km', t: 'Ou ao chegar no km', tipo: 'number' }, { k: 'meses', t: 'Repetir a cada (meses)', tipo: 'number' }, { k: 'cadaKm', t: 'Repetir a cada (km)', tipo: 'number' }];
const lembrete = i => { if (precisa()) editar('lembretes', 'lembrete', CL, i, { veiculo: atual().id }); };
const venceu = (l, v) => (l.data && l.data <= addDias(hoje(), 7)) || (+l.km && kmAtual(v) >= l.km - 200);
function concluirLembrete(l) {
  if (!confirm('Concluir: ' + l.titulo + '?')) return;
  if (+l.meses || +l.cadaKm) { if (+l.meses) l.data = addMeses(hoje(), +l.meses); else l.data = ''; l.km = +l.cadaKm ? kmAtual(atual()) + +l.cadaKm : ''; }
  else db.lembretes = db.lembretes.filter(x => x.id !== l.id);
  commit();
}
const lembretesCaixa = () => caixa('Meus lembretes', (doV('lembretes').map(l => linha(`${esc(l.titulo)}<div class="small ${venceu(l, atual()) ? 'red' : ''}">${[l.data ? br(l.data) + ' · ' + quando(l.data) : '', +l.km ? 'aos ' + dec(+l.km, 0) + ' km' : ''].filter(Boolean).join(' · ')}</div>`, '✓', () => concluirLembrete(l))).join('') || vazio('Ex.: trocar capacete, vistoria, mensalidade.'))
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
    + `<div class="acts" style="margin-bottom:12px">${bt('⛽ Abasteci', () => abastecer(), 'pri')}${bt('🔧 Serviço', () => manutencao())}${bt('💸 Despesa', () => despesa())}${bt('Atualizar km', () => form('Quilometragem', [{ k: 'km', t: 'Km no painel', tipo: 'number', req: true }], { km: kmAtual(v) }, o => { v.km = o.km; }))}</div>`
    + `<div class="kpis"><div class="box">Gasto no mês<b>${brl(g.filter(x => x.data.startsWith(mes)).reduce((a, x) => a + x.valor, 0))}</b></div><div class="box">Consumo médio<b>${c.length ? dec(media(c.map(x => x.kml))) + ' km/l' : '—'}</b></div><div class="box">Combustível por km<b>${c.length ? brl(media(c.map(x => x.rkm))) : '—'}</b></div><div class="box">Custo total por km<b>${custoKm(v) ? brl(custoKm(v)) : '—'}</b></div><div class="box">Autonomia (tanque cheio)<b>${c.length && +v.tanque ? dec(media(c.map(x => x.kml)) * v.tanque, 0) + ' km' : '—'}</b></div><div class="box">Pontos na CNH (12 m)<b class="${pt.p >= pt.lim * .7 ? 'red' : ''}">${pt.p} de ${pt.lim}</b></div></div><div class="grid">`
    + caixa('Próximos vencimentos', prox.length ? prox.map(o => linha(`${esc(o.t)}<div class="small">${br(o.data)} · ${quando(o.data)} ${o.valor ? '· ' + esc(o.valor) : ''}</div>`, '✓', () => { if (confirm('Marcar como pago/feito: ' + o.t + '?')) o.pagar(); })).join('') + vazio('Toque para marcar como pago.') : vazio('Nada pendente.'))
    + caixa('Pede atenção', alertas.length ? alertas.slice(0, 6).map(({ p, s }) => linha(`${esc(p.nome)}<div class="small">${s.resta}</div>`, `<span class="tag ${s.cls}">${s.txt}</span>`, () => manutencao(null, p.id))).join('') : vazio('Nenhum item vencido ou perto de vencer.'))
    + lembretesCaixa() + caixa('Gastos dos últimos 6 meses', grafico(meses.map(m => [m.slice(5) + '/' + m.slice(2, 4), g.filter(x => x.data.startsWith(m)).reduce((a, x) => a + x.valor, 0)]), n => dec(n, 0)), 'wide') + '</div>';
}
function postos(v) {
  const m = {}; db.abastecimentos.filter(a => a.veiculo === v.id && a.posto && +a.litros).forEach(a => { const k = a.posto.trim() + ' · ' + a.comb; m[k] = m[k] || [0, 0]; m[k][0] += +a.total; m[k][1] += +a.litros; });
  return Object.entries(m).map(([k, [t, l]]) => [k, t / l]).sort((a, b) => a[1] - b[1]).map(([k, p]) => linha(esc(k), brl(p) + '/L')).join('') || vazio('Informe o posto nos abastecimentos para comparar.');
}
function vAbast() {
  const v = atual(); if (!v) return semVeiculo();
  const c = consumos(v), l = porData(doV('abastecimentos'));
  return seletor() + `<div class="acts" style="margin-bottom:12px">${bt('+ Abastecimento', () => abastecer(), 'pri')}${bt('🧭 Viagem', viagem)}</div><div class="grid">`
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
  return seletor() + `<div class="acts" style="margin-bottom:12px">${bt('+ Serviço feito', () => manutencao(), 'pri')}${bt('📋 Vistoria', vistoriar)}${bt('+ Item no plano', () => editar('plano', 'item', PLC, null, { veiculo: v.id, km: 0, meses: 0 }))}</div><div class="grid">`
    + caixa('Plano de manutenção', vazio('Toque para informar a última vez ou ajustar o intervalo. Os prazos são médias; confira o manual.') + plano.map(({ p, s }) => linha(`${esc(p.nome)}<div class="small">${[+p.km ? dec(+p.km, 0) + ' km' : '', +p.meses ? p.meses + (+p.meses === 1 ? ' mês' : ' meses') : ''].filter(Boolean).join(' ou ')} · ${s.resta}</div>`, `<span class="tag ${s.cls}">${s.txt}</span>`, () => editar('plano', 'item', PLC, p))).join(''))
    + caixa('Vistorias', porData(doV('vistorias')).slice(0, 8).map(x => linha(`${br(x.data)}<div class="small">${esc([x.ruins.length ? 'Verificar: ' + x.ruins.join(', ') : 'Tudo OK', x.obs].filter(Boolean).join(' · '))}</div>`, '', () => { if (confirm('Excluir esta vistoria?')) { db.vistorias = db.vistorias.filter(q => q.id !== x.id); commit(); } })).join('') || vazio('Nenhuma vistoria.')) + caixa('Histórico de serviços', h.length ? h.map(m => linha(`${esc(db.plano.find(p => p.id === m.item)?.nome || m.desc || 'Serviço')}<div class="small">${br(m.data)} ${m.km ? '· ' + dec(+m.km, 0) + ' km' : ''} ${esc(m.oficina || '')}${m.garantia && m.garantia >= hoje() ? ' · garantia até ' + br(m.garantia) : ''}</div>`, m.total !== '' ? brl(m.total) : '', () => manutencao(m))).join('') : vazio('Nada registrado.')) + '</div>';
}
function vDocs() {
  const v = atual(); if (!v) return semVeiculo() + cnh();
  const i = ipva(v), o = obrigacoes(v).sort((a, b) => a.data.localeCompare(b.data));
  return seletor() + '<div class="grid">'
    + caixa('Vencimentos (MG, 2027)', (i.isento ? vazio('Pelo ano informado, o veículo tem 20 anos ou mais: isento de IPVA (o licenciamento continua).') : !i.datas.length ? vazio('Informe a placa no cadastro para ver as datas do IPVA.') : '') + o.map(x => linha(`${esc(x.t)}<div class="small">${br(x.data)} · ${quando(x.data)} ${x.valor ? '· ' + esc(x.valor) : ''}</div>`, '✓', () => { if (confirm('Marcar como feito: ' + x.t + '?')) x.pagar(); })).join('')
      + vazio(`Cota única tem 3% de desconto; o “Bom Pagador” pode dar mais 3% a quem quitou tudo de 2025 e 2026. Valor por estimativa: ${v.tipo === 'moto' ? '2%' : '4%'} do valor venal. Confirme no site da SEF-MG, MG App ou 155.`)
      + `<div class="acts">${bt('📅 Lembretes no Calendário', () => { const ev = [...todasObrig().map(x => ({ id: x.id, titulo: `${x.t} (${x.v.nome})`, data: x.data })), ...db.lembretes.filter(l => l.data >= hoje()).map(l => ({ id: l.id, titulo: l.titulo, data: l.data }))]; if (!ev.length) return alert('Nada pendente.'); baixar('garagem-lembretes.ics', ics(ev), 'text/calendar'); }, 'pri')}${bt('Desfazer “feito”', () => { if (confirm('Voltar a mostrar tudo que foi marcado como feito neste veículo?')) { Object.keys(db.cfg).filter(k => k.startsWith('pg_' + v.id)).forEach(k => delete db.cfg[k]); commit(); } })}</div>`)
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
const vGuia = () => caixa('Guia rápido', GUIA.map(([t, x]) => `<details><summary>${t}</summary><p>${x}</p></details>`).join(''));
function vMais() {
  const v = atual(), g = gastos(), ano = hoje().slice(0, 4);
  const porCat = {}; g.filter(x => x.data.startsWith(ano)).forEach(x => porCat[x.tipo] = (porCat[x.tipo] || 0) + x.valor);
  const tot = Object.values(porCat).reduce((a, b) => a + b, 0);
  return '<div class="grid">' + caixa('Veículos', db.veiculos.map(x => linha(`${T(x)} ${esc(x.nome)}<div class="small">${esc(x.marca || '')} ${esc(x.placa || '')} ${x.libras ? '· calibragem ' + esc(x.libras) : ''}</div>`, '✏️', () => novoVeiculo(x))).join('') + `<div class="acts">${bt('+ Veículo', () => novoVeiculo(), 'pri')}</div>`)
    + caixa('Relatório de ' + ano + ' (todos)', tot ? Object.entries(porCat).sort((a, b) => b[1] - a[1]).map(([k, n]) => linha(`${esc(k)}<div class="bar"><i style="width:${n / tot * 100}%"></i></div>`, brl(n))).join('') + linha('<b>Total</b>', brl(tot)) : vazio('Sem gastos neste ano.'))
    + caixa('Outras despesas', (v ? porData(doV('despesas')).map(d => linha(`${esc(d.cat)}<div class="small">${br(d.data)} ${esc(d.desc || '')}</div>`, brl(d.total), () => despesa(d))).join('') : '') + `<div class="acts">${bt('+ Despesa', () => despesa())}${bt('Exportar planilha (CSV)', () => csv('garagem-gastos.csv', [['Data', 'Veículo', 'Tipo', 'Descrição', 'Km', 'Valor'], ...porData(gastos()).map(x => [br(x.data), db.veiculos.find(q => q.id === x.veiculo)?.nome, x.tipo, x.desc, x.km || '', x.valor.toFixed(2).replace('.', ',')])]))}</div>`)
    + caixa('Ajuda', `<details><summary>Como começar</summary><p>1. Cadastre o veículo. 2. Em Manutenção, toque nos itens e informe a última vez. 3. A cada tanque, toque em “Abasteci”. 4. Faça backup todo mês.</p></details><details><summary>Lembretes</summary><p>O app não avisa fechado. Use “Lembretes no Calendário” e abra o arquivo com o Calendário da Samsung.</p></details>`)
    + caixa('Percursos', (v ? porData(doV('percursos')).slice(0, 15).map(p => linha(`${esc(p.destino)}<div class="small">${br(p.data)} ${esc(p.motivo || '')}</div>`, dec(+p.dist, 0) + ' km', () => percurso(p))).join('') : '') + `<div class="acts">${bt('+ Percurso', () => percurso())}</div>`)
    + caixa('Receitas', (v ? porData(doV('receitas')).slice(0, 15).map(r => linha(`${esc(r.desc)}<div class="small">${br(r.data)}</div>`, brl(r.total), () => receita(r))).join('') + linha('<b>Total no ano</b>', brl(doV('receitas').filter(r => r.data.startsWith(ano)).reduce((a, r) => a + (+r.total || 0), 0))) : '') + `<div class="acts">${bt('+ Receita', () => receita())}</div>`)
    + vAjustesBase() + '</div>';
}
/* excluir veículo leva junto os registros dele */
const limpar = () => { const ids = new Set(db.veiculos.map(v => v.id)); ['abastecimentos', 'manutencoes', 'despesas', 'multas', 'plano', 'lembretes', 'percursos', 'receitas', 'vistorias'].forEach(c => db[c] = db[c].filter(x => ids.has(x.veiculo))); };
iniciar({ id: 'garagem', nome: 'Minha Garagem', logo: '🚗', colecoes: ['veiculos', 'abastecimentos', 'manutencoes', 'despesas', 'multas', 'plano', 'lembretes', 'percursos', 'receitas', 'vistorias'], aoAbrir: limpar,
  telas: [{ id: 'inicio', nome: 'Início', icone: '🏠', ver: vInicio }, { id: 'abast', nome: 'Tanque', titulo: 'Abastecimentos', icone: '⛽', ver: vAbast }, { id: 'manut', nome: 'Revisão', titulo: 'Manutenção', icone: '🔧', ver: vManut }, { id: 'docs', nome: 'Docs', titulo: 'Documentos e multas', icone: '📄', ver: vDocs }, { id: 'guia', nome: 'Guia', titulo: 'Guia e emergência', icone: '🆘', ver: vGuia }, { id: 'mais', nome: 'Mais', icone: '⚙️', ver: vMais }] });
