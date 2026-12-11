const ABA_PROJETOS = 'Projetos';
const ABA_HISTORICO = 'Historico_Docs';
const PASTA_RAIZ_ID = '12FkCjC1cTJCV60NT60scWUb4S20pyX_Z';
const PASTA_MODELO_ID = '1CcBZu2CsWUNuNRgrgmcgnEwH1_AnES7q';
const PIN_ACESSO = '1051';
const LARGURA_PROJETOS = 13;
const PASTA_CONTRATO = '03. Contrato e Procuração';
const MIME_GOOGLE_DOC = 'application/vnd.google-apps.document';
const MIME_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const SUBPASTAS_PADRAO = [
  '01. Documentos Prefeitura',
  '02. Documentos Cliente',
  '03. Contrato e Procuração',
  '04. Estudo Preliminar',
  '05. Arquitetônico',
  '06. Estrutural',
  '07. Hidrossanitário',
  '08. Elétrico',
  '09. Levantamento Topográfico',
  '10. ART',
  '11. 26XXXX CONSTRUÇÃO - Entrega',
  '12. Placa de Obra',
  '13. NF',
  '14. Render'
];

const ETAPAS_VALIDAS = [
  'Em Elaboração',
  'Pronto p/ Protocolo',
  'Em Análise',
  'Com Pendências',
  'Aprovado / Concluído'
];

const CAMPOS_META = [
  'tipoPessoa', 'contratante', 'cpf', 'razaoSocial', 'cnpj', 'representanteLegal',
  'cpfRepresentante', 'tipoEmpreendimento', 'contatoResponsavel', 'responsavel',
  'parceiro', 'tituloCard', 'protocoloInterno', 'contato', 'art', 'endereco',
  'numero', 'bairro', 'cidade', 'cep', 'lote', 'quadra', 'imobiliaria',
  'areaTerreno', 'areaConstruida', 'taxaOcupacao', 'coefAproveitamento', 'disciplinas', 'escopo',
  'prazo', 'orgao', 'resumo', 'docContrato', 'docProcuracao'
];

function doGet(e) {
  const pin = e && e.parameter ? texto_(e.parameter.pin) : '';
  if (pin !== PIN_ACESSO) {
	return jsonResponse_({ ok: false, erro: 'PIN incorreto.', authErro: true });
  }
  try {
	return jsonResponse_(getDadosCompletos_());
  } catch (err) {
	return jsonResponse_({ ok: false, erro: mensagemErro_(err) });
  }
}

function doPost(e) {
  let body;
  try {
	body = JSON.parse(e && e.postData && e.postData.contents ? e.postData.contents : '{}');
  } catch (err) {
	return jsonResponse_({ ok: false, erro: 'Corpo JSON inválido.' });
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) body = {};
  if (texto_(body.pin) !== PIN_ACESSO) {
	return jsonResponse_({ ok: false, erro: 'PIN incorreto.', authErro: true });
  }

  try {
	const acao = texto_(body.acao);
	let resultado;
	if (acao === 'analisarDocumentoIA') {
	  resultado = analisarDocumentoComGemini_(body.arquivoBase64, body.arquivoNome, body.arquivoTipo, body.projetoIdHint || '');
	} else if (acao === 'confirmarImportacaoIA') {
	  resultado = confirmarImportacaoIA_(body.dados || {});
	} else if (acao === 'salvarProjeto') {
	  resultado = salvarProjetoManual_(body.dados || {});
	} else if (acao === 'alterarStatus') {
	  resultado = alterarStatusProjeto_(body.id, body.status);
	} else if (acao === 'excluirProjeto') {
	  resultado = excluirProjeto_(body.id);
	} else if (acao === 'sincronizarPastasDrive') {
	  resultado = sincronizarPastasDrive_(body.projetoId || '');
	} else if (acao === 'gerarDocumentoModeloDocs') {
	  resultado = gerarDocumentoModeloDocs_(body);
	} else {
	  resultado = { ok: false, erro: 'Ação inválida.' };
	}
	return jsonResponse_(resultado);
  } catch (err) {
	return jsonResponse_({ ok: false, erro: mensagemErro_(err) });
  }
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj || { ok: false, erro: 'Resposta vazia.' }))
	.setMimeType(ContentService.MimeType.JSON);
}

function mensagemErro_(err) {
  return err && err.message ? String(err.message) : String(err || 'Erro desconhecido.');
}

function texto_(valor) {
  if (valor === null || valor === undefined) return '';
  const texto = String(valor).trim();
  return /^(undefined|null)$/i.test(texto) ? '' : texto;
}

function valorPreferido_(principal, alternativo) {
  const primeiro = texto_(principal);
  return primeiro !== '' ? primeiro : texto_(alternativo);
}

function obterChave_(obj, chave) {
  return obj && Object.prototype.hasOwnProperty.call(obj, chave);
}

function getSheet_(nome) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(nome);
  if (!sheet && nome === ABA_HISTORICO) {
	sheet = ss.insertSheet(ABA_HISTORICO);
	sheet.appendRow([
	  'Data/Hora', 'ID Projeto', 'Cliente / Projeto', 'Tipo Documento',
	  'Subpasta Destino', 'Protocolo / Ref.', 'Resumo IA', 'Link Arquivo Drive', 'Ref. Financeiro'
	]);
  }
  if (!sheet) throw new Error('Aba "' + nome + '" não encontrada.');
  return sheet;
}

function normalizarStatus_(st) {
  const s = texto_(st);
  if (!s) return 'Em Elaboração';
  if (s === 'Aprovado' || s === 'Concluído' || s === 'Concluido' || s === 'Aprovado / Concluído') return 'Aprovado / Concluído';
  if (s === 'Com Pendências' || s === 'Com Pendencias') return 'Com Pendências';
  if (s === 'Em análise' || s === 'Em Analise' || s === 'Em Análise') return 'Em Análise';
  if (s === 'Pronto p/ Protocolo') return 'Pronto p/ Protocolo';
  if (s === 'Em Elaboração' || s === 'Em Elaboracao') return 'Em Elaboração';
  return ETAPAS_VALIDAS.indexOf(s) >= 0 ? s : 'Em Elaboração';
}

function limparPrefixoCronologico_(nomePasta) {
  return texto_(nomePasta).replace(/^\d+\.\s*/, '').trim();
}

function limparProtocoloInicial_(valor) {
  return texto_(valor).replace(/^(?:\d{6}\s*-?\s*)+/i, '').trim();
}

function normalizarTextoBusca_(valor) {
  return texto_(valor).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function normalizarUrlPasta_(url) {
  const valor = texto_(url);
  if (!valor) return '';
  const id = valor.match(/(?:folders\/|id=)([-\w]{20,})/i) || valor.match(/[-\w]{25,}/);
  return id ? 'drive-id:' + (id[1] || id[0]) : valor.split(/[?#]/)[0].replace(/\/+$/, '').toLowerCase();
}

function extrairProtocoloInterno_(valor) {
  const match = texto_(valor).match(/(?:^|\D)(\d{6})(?:\D|$)/);
  return match ? match[1] : '';
}

function tituloCanonico_(dados) {
  const d = dados || {};
  const protocolo = texto_(d.protocoloInterno);
  const empreendimento = limparProtocoloInicial_(d.tipoEmpreendimento || d.empreendimento).toUpperCase();
  const responsavel = [d.contatoResponsavel, d.responsavel, d.contratante, d.cliente, d.razaoSocial]
	.map(limparProtocoloInicial_).find(Boolean) || '';
  const identificacao = [protocolo, empreendimento].filter(Boolean).join(' ');
  return [identificacao, responsavel].filter(Boolean).join(identificacao && responsavel ? ' - ' : '') || limparProtocoloInicial_(d.codigoPasta) || 'Novo Projeto';
}

function nomePrincipal_(dados) {
  const d = dados || {};
  const pj = texto_(d.tipoPessoa).toUpperCase() === 'PJ';
  return pj
	? (texto_(d.razaoSocial) || texto_(d.contratante) || texto_(d.cliente) || texto_(d.representanteLegal))
	: (texto_(d.contratante) || texto_(d.cliente) || texto_(d.representanteLegal) || texto_(d.razaoSocial));
}

function gerarProximoProtocoloInterno_(projetosExistentes) {
  const agora = new Date();
  const yy = Utilities.formatDate(agora, 'America/Sao_Paulo', 'yy');
  const mm = Utilities.formatDate(agora, 'America/Sao_Paulo', 'MM');
  const prefixo = yy + mm;
  let maxSeq = 0;
  (projetosExistentes || []).forEach(p => {
	[texto_(p.protocoloInterno), texto_(p.codigoPasta)].forEach(txt => {
	  const match = txt.match(new RegExp('(?:^|\\D)' + prefixo + '(\\d{2})(?:\\D|$)'));
	  if (match) maxSeq = Math.max(maxSeq, parseInt(match[1], 10));
	});
  });
  return prefixo + String(maxSeq + 1).padStart(2, '0');
}

function parseMetaTecnica_(raw) {
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  const txt = texto_(raw);
  if (!txt) return {};
  try {
	if (txt.charAt(0) === '{') return JSON.parse(txt);
	const idx = txt.indexOf('||META||');
	if (idx >= 0) {
	  const meta = JSON.parse(txt.slice(idx + 8));
	  return meta && typeof meta === 'object' && !Array.isArray(meta) ? meta : {};
	}
  } catch (err) {
	return {};
  }
  return {};
}

function comporResumoComMeta_(resumoTexto, meta) {
  const limpo = texto_(resumoTexto).replace(/\|\|META\|\|[\s\S]*$/, '').trim();
  const dadosMeta = {};
  CAMPOS_META.forEach(chave => { dadosMeta[chave] = texto_(meta && meta[chave]); });
  const temValor = Object.keys(dadosMeta).some(chave => dadosMeta[chave] !== '');
  return temValor ? limpo + '\n||META||' + JSON.stringify(dadosMeta) : limpo;
}

function extrairResumoVisivel_(raw) {
  return texto_(raw).replace(/\|\|META\|\|[\s\S]*$/, '').trim();
}

function metaProjeto_(dados, existente, preservarVazios) {
  const d = dados || {};
  const anterior = existente || {};
  const meta = {};
  CAMPOS_META.forEach(chave => {
	let novo;
	if (chave === 'responsavel') {
	  novo = obterChave_(d, 'responsavel') ? texto_(d.responsavel) : texto_(d.contatoResponsavel);
	} else if (chave === 'contatoResponsavel') {
	  novo = obterChave_(d, 'contatoResponsavel') ? texto_(d.contatoResponsavel) : texto_(d.responsavel);
	} else if (chave === 'disciplinas') {
	  novo = obterChave_(d, 'disciplinas') ? texto_(d.disciplinas) : texto_(d.escopo);
	} else if (chave === 'escopo') {
	  novo = obterChave_(d, 'escopo') ? texto_(d.escopo) : texto_(d.disciplinas);
	} else if (chave === 'tipoEmpreendimento') {
	  novo = obterChave_(d, 'tipoEmpreendimento') ? texto_(d.tipoEmpreendimento) : texto_(d.empreendimento);
	} else if (chave === 'contratante') {
	  novo = obterChave_(d, 'contratante') ? texto_(d.contratante) : texto_(d.cliente);
	} else if (chave === 'tituloCard') {
	  novo = obterChave_(d, 'tituloCard') ? texto_(d.tituloCard) : texto_(d.titulo);
	} else {
	  novo = texto_(d[chave]);
	}
	const valorAnterior = texto_(anterior[chave]);
	if (!preservarVazios && !novo && valorAnterior) novo = valorAnterior;
	meta[chave] = novo;
  });

  meta.tipoEmpreendimento = valorPreferido_(meta.tipoEmpreendimento, anterior.empreendimento);
  meta.contatoResponsavel = valorPreferido_(meta.contatoResponsavel, meta.responsavel);
  meta.responsavel = meta.contatoResponsavel;
  meta.disciplinas = valorPreferido_(meta.disciplinas, meta.escopo);
  meta.escopo = meta.disciplinas;
  const tipoPessoa = texto_(meta.tipoPessoa).toUpperCase();
  meta.tipoPessoa = tipoPessoa === 'PJ' ? 'PJ' : (tipoPessoa === 'PF' ? 'PF' : (texto_(anterior.tipoPessoa).toUpperCase() === 'PJ' ? 'PJ' : 'PF'));
  meta.protocoloInterno = valorPreferido_(meta.protocoloInterno, anterior.protocoloInterno);
  meta.tituloCard = valorPreferido_(meta.tituloCard, tituloCanonico_(Object.assign({}, anterior, meta)));
  return meta;
}

function getDadosCompletos_() {
  const sheet = getSheet_(ABA_PROJETOS);
  const lastRow = sheet.getLastRow();
  const projetos = [];
  const linhas = [];
  if (lastRow >= 2) {
	const values = sheet.getRange(2, 1, lastRow - 1, LARGURA_PROJETOS).getValues();
	let atualizouId = false;
	for (let i = 0; i < values.length; i++) {
	  const r = values[i];
	  if (!texto_(r[1]) && !texto_(r[2])) continue;
	  let id = texto_(r[0]);
	  if (!id) {
		id = 'PRJ-' + Utilities.getUuid().slice(0, 8);
		values[i][0] = id;
		atualizouId = true;
	  }
	  const rawResumo = texto_(r[8]);
	  const metaRaw = parseMetaTecnica_(rawResumo);
	  const nomePasta = limparPrefixoCronologico_(r[1]);
	  const protocolo = texto_(metaRaw.protocoloInterno) || extrairProtocoloInterno_(nomePasta);
	  const meta = metaProjeto_(metaRaw, { protocoloInterno: protocolo }, false);
	  meta.protocoloInterno = protocolo;
	  meta.tituloCard = texto_(metaRaw.tituloCard) || tituloCanonico_(Object.assign({}, meta, {
		protocoloInterno: protocolo,
		tipoEmpreendimento: meta.tipoEmpreendimento || meta.empreendimento,
		codigoPasta: nomePasta,
		cliente: r[2]
	  }));
	  const item = {
		id: id,
		codigoPasta: nomePasta,
		titulo: meta.tituloCard,
		tituloCard: meta.tituloCard,
		protocoloInterno: protocolo,
		tipoPessoa: meta.tipoPessoa,
		contratante: texto_(meta.contratante),
		cpf: texto_(meta.cpf),
		razaoSocial: texto_(meta.razaoSocial),
		cnpj: texto_(meta.cnpj),
		representanteLegal: texto_(meta.representanteLegal),
		cpfRepresentante: texto_(meta.cpfRepresentante),
		tipoEmpreendimento: texto_(meta.tipoEmpreendimento),
		empreendimento: texto_(meta.tipoEmpreendimento),
		contatoResponsavel: texto_(meta.contatoResponsavel),
		responsavel: texto_(meta.contatoResponsavel),
		parceiro: texto_(meta.parceiro),
		contato: texto_(meta.contato),
		art: texto_(meta.art),
		endereco: texto_(meta.endereco),
		numero: texto_(meta.numero),
		bairro: texto_(meta.bairro),
		cidade: texto_(meta.cidade),
		cep: texto_(meta.cep),
		lote: texto_(meta.lote),
		quadra: texto_(meta.quadra),
		imobiliaria: texto_(meta.imobiliaria),
		areaTerreno: texto_(meta.areaTerreno),
		areaConstruida: texto_(meta.areaConstruida),
		taxaOcupacao: texto_(meta.taxaOcupacao),
		coefAproveitamento: texto_(meta.coefAproveitamento),
		disciplinas: texto_(meta.disciplinas || r[4]),
		escopo: texto_(meta.disciplinas || r[4]),
		cliente: texto_(r[2]),
		orgao: texto_(r[3]) || 'Florianópolis',
		protocolo: texto_(r[5]),
		status: normalizarStatus_(r[6]),
		prazo: formatarData_(r[7]),
		resumo: extrairResumoVisivel_(rawResumo),
		pastaDrive: texto_(r[9]),
		docProtocolo: texto_(r[10]),
		docEntrega: texto_(r[11]),
		docContrato: texto_(meta.docContrato),
		docProcuracao: texto_(meta.docProcuracao),
		atualizadoEm: formatarDataHora_(r[12])
	  };
	  projetos.push(item);
	  linhas.push({ id: id, projeto: item });
	}
	if (atualizouId) sheet.getRange(2, 1, values.length, 1).setValues(values.map(row => [texto_(row[0])]));
  }

  const historicoMap = {};
  const histSheet = getSheet_(ABA_HISTORICO);
  const hLast = histSheet.getLastRow();
  if (hLast >= 2) {
	const hVals = histSheet.getRange(2, 1, hLast - 1, Math.min(9, Math.max(9, histSheet.getLastColumn()))).getValues();
	for (let j = hVals.length - 1; j >= 0; j--) {
	  const hr = hVals[j];
	  const pid = texto_(hr[1]);
	  if (!pid) continue;
	  if (!historicoMap[pid]) historicoMap[pid] = [];
	  if (historicoMap[pid].length < 50) {
		const item = {
		  dataHora: formatarDataHora_(hr[0]),
		  tipoDoc: texto_(hr[3]) || 'Movimentação',
		  subpasta: texto_(hr[4]),
		  protocolo: texto_(hr[5]),
		  resumo: extrairResumoVisivel_(hr[6]),
		  link: texto_(hr[7]),
		  refFinanceiro: texto_(hr[8])
		};
		historicoMap[pid].push(item);
		const projeto = projetos.find(p => p.id === pid);
		if (projeto && item.link) {
		  const tipo = normalizarTextoBusca_(item.tipoDoc);
		  if (tipo.indexOf('contrato') >= 0 && !projeto.docContrato) projeto.docContrato = item.link;
		  if (tipo.indexOf('procuracao') >= 0 && !projeto.docProcuracao) projeto.docProcuracao = item.link;
		}
	  }
	}
  }
  projetos.forEach(p => { p.historico = historicoMap[p.id] || []; });
  return { ok: true, projetos: projetos, proximoProtocoloInterno: gerarProximoProtocoloInterno_(projetos) };
}

function analisarDocumentoComGemini_(base64Data, fileName, mimeType, projetoIdHint, dadosAtuaisPrecarregados, bytesDiretos) {
  const apiKey = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (!apiKey) throw new Error('GEMINI_API_KEY não configurada nas Propriedades do Script.');
  const dadosAtuais = dadosAtuaisPrecarregados || getDadosCompletos_();
  const listaProjetos = dadosAtuais.projetos.map(p =>
	'ID: ' + p.id + ' | Pasta: ' + p.codigoPasta + ' | Protocolo: ' + p.protocoloInterno + ' | Cliente: ' + p.cliente + ' | Responsável: ' + p.responsavel + ' | Processo: ' + p.protocolo
  ).join('\n');
  const prompt = [
	'Você é o assistente técnico de projetos da Arka Engenharia & Soluções Ltda. (Grande Florianópolis/SC).',
	'Analise o documento anexado e extraia os dados estruturados solicitados em JSON.',
	'Projetos cadastrados:', listaProjetos || '(Nenhum cadastrado)',
	projetoIdHint ? 'Dica: pertence ao projeto ID ' + texto_(projetoIdHint) + '. Não invente nem altere o protocoloInterno: devolva exatamente o já cadastrado se identificado; caso contrário, string vazia.' : '',
	!projetoIdHint ? 'Próximo protocolo interno sugerido: ' + dadosAtuais.proximoProtocoloInterno + '.' : '',
	'Extraia projetoIdExistente, tipoPessoa (PF/PJ), contratante/proprietário, CPF, razão social, CNPJ, representante legal, CPF do representante, tipo de empreendimento, cliente, responsável, contato, órgão, escopo, protocolo, protocoloInterno AAMMNN, ART, status, prazo, endereço, número, bairro, cidade/UF, CEP, lote, quadra, inscrição imobiliária, área do terreno, área construída, taxa de ocupação, coeficiente de aproveitamento, resumo técnico breve, tipoDocumento, subpastaDestino e refFinanceiro.',
	'NUNCA extraia Arka Engenharia, Karla Linhares Araujo Müller, Arthur Müller de Azevedo ou o profissional técnico emissor de ART/TRT/RRT/levantamento topográfico (engenheiro, arquiteto ou topógrafo) nos campos cliente, responsavel, cpf, cnpj, razaoSocial ou representanteLegal. Sempre identifique e extraia o Contratante / Proprietário do imóvel.',
	'escopo deve conter exclusivamente uma ou mais destas disciplinas, separadas por " + ": Arquitetônico Legal, Arquitetônico Executivo, Estrutural, Hidrossanitário Legal, Hidrossanitário Executivo, Elétrico, PPCI, Regularização, Levantamento Topográfico. Nunca copie a lista de atividades técnicas do CREA.',
	'Só preencha prazo se o documento for explicitamente notificação, ofício ou parecer de órgão público/prefeitura com data limite de resposta/atendimento. Nunca use previsão de término de obra de ART, data de levantamento topográfico, data de NF ou assinatura de contrato como prazo.',
	'Use status dentre: ' + ETAPAS_VALIDAS.join(' | ') + '. Se não houver status ou prazo explícito elegível no documento, retorne string vazia.',
	'Use subpastaDestino dentre: ' + SUBPASTAS_PADRAO.join(' | ') + '.',
	'Para campos ausentes, retorne string vazia. Não retorne a palavra undefined.'
  ].filter(Boolean).join('\n');
  const propriedades = {
	projetoIdExistente: { type: 'STRING' }, tipoPessoa: { type: 'STRING' }, contratante: { type: 'STRING' }, cpf: { type: 'STRING' },
	razaoSocial: { type: 'STRING' }, cnpj: { type: 'STRING' }, representanteLegal: { type: 'STRING' },
	cpfRepresentante: { type: 'STRING' }, tipoEmpreendimento: { type: 'STRING' }, cliente: { type: 'STRING' },
	responsavel: { type: 'STRING' }, contato: { type: 'STRING' }, orgao: { type: 'STRING' }, escopo: { type: 'STRING' },
	protocolo: { type: 'STRING' }, protocoloInterno: { type: 'STRING' }, art: { type: 'STRING' }, status: { type: 'STRING' }, prazo: { type: 'STRING' },
	endereco: { type: 'STRING' }, numero: { type: 'STRING' }, bairro: { type: 'STRING' }, cidade: { type: 'STRING' },
	cep: { type: 'STRING' }, lote: { type: 'STRING' }, quadra: { type: 'STRING' }, imobiliaria: { type: 'STRING' },
	areaTerreno: { type: 'STRING' }, areaConstruida: { type: 'STRING' }, taxaOcupacao: { type: 'STRING' }, coefAproveitamento: { type: 'STRING' },
	resumo: { type: 'STRING' }, tipoDocumento: { type: 'STRING' }, subpastaDestino: { type: 'STRING' }, refFinanceiro: { type: 'STRING' }
  };
  const tipoMime = texto_(mimeType) || 'application/pdf';
  const bytes = bytesDiretos || Utilities.base64Decode(base64Data);
  const payload = {
	contents: [{ parts: [{ text: prompt }] }],
	generationConfig: {
	  temperature: 0.1,
	  responseMimeType: 'application/json',
	  responseSchema: { type: 'OBJECT', properties: propriedades, required: Object.keys(propriedades) }
	}
  };
  let arquivoTemporarioNome = '';
  try {
	if (bytes.length <= 4 * 1024 * 1024) {
	  const dadosBase64 = texto_(base64Data) || Utilities.base64Encode(bytes);
	  payload.contents[0].parts.push({ inlineData: { mimeType: tipoMime, data: dadosBase64 } });
	} else {
	  const uploadUrl = 'https://generativelanguage.googleapis.com/upload/v1beta/files?key=' + encodeURIComponent(apiKey);
	  const uploadResponse = UrlFetchApp.fetch(uploadUrl, {
		method: 'post',
		contentType: tipoMime,
		headers: { 'X-Goog-Upload-Protocol': 'raw' },
		payload: bytes,
		muteHttpExceptions: true
	  });
	  const uploadCode = uploadResponse.getResponseCode();
	  let uploadJson;
	  try { uploadJson = JSON.parse(uploadResponse.getContentText()); } catch (err) {
		throw new Error('Resposta inválida no upload Gemini File API (HTTP ' + uploadCode + ').');
	  }
	  const arquivoEnviado = uploadJson.file || uploadJson;
	  if (uploadCode < 200 || uploadCode >= 300 || !arquivoEnviado.uri || !arquivoEnviado.name) {
		throw new Error('Falha no upload Gemini File API: ' + texto_(uploadJson.error && uploadJson.error.message || 'HTTP ' + uploadCode));
	  }
	  arquivoTemporarioNome = texto_(arquivoEnviado.name);
	  payload.contents[0].parts.push({ fileData: { mimeType: tipoMime, fileUri: texto_(arquivoEnviado.uri) } });
	}
	const url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=' + encodeURIComponent(apiKey);
	const res = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: JSON.stringify(payload), muteHttpExceptions: true });
	const code = res.getResponseCode();
	let json;
	try { json = JSON.parse(res.getContentText()); } catch (err) { throw new Error('Resposta inválida da API Gemini (HTTP ' + code + ').'); }
	if (code !== 200 || !json.candidates || !json.candidates.length) {
	  throw new Error('Falha na API Gemini: ' + texto_(json.error && json.error.message || 'HTTP ' + code));
	}
	const analise = JSON.parse(json.candidates[0].content.parts[0].text);
	Object.keys(analise).forEach(chave => { analise[chave] = texto_(analise[chave]); });
	if (analise.status && ETAPAS_VALIDAS.indexOf(analise.status) < 0) analise.status = '';
	return { ok: true, analise: analise };
  } finally {
	if (arquivoTemporarioNome) {
	  const nomeArquivoUrl = encodeURIComponent(arquivoTemporarioNome.replace(/^files\//, ''));
	  try {
		UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/files/' + nomeArquivoUrl + '?key=' + encodeURIComponent(apiKey), {
		  method: 'delete',
		  muteHttpExceptions: true
		});
	  } catch (cleanupError) {
		console.error('Falha ao excluir arquivo temporário Gemini ' + arquivoTemporarioNome + ': ' + mensagemErro_(cleanupError));
	  }
	}
  }
}

function localizarLinhaProjeto_(sheet, dados, registros) {
  const id = texto_(dados && (dados.id || dados.projetoIdExistente));
  const url = normalizarUrlPasta_(dados && (dados.pastaDrive || dados.pastaUrl));
  const nome = normalizarTextoBusca_(limparPrefixoCronologico_(dados && (dados.codigoPasta || dados.tituloCard || '')));
  const proto = texto_(dados && dados.protocoloInterno) || extrairProtocoloInterno_(dados && dados.codigoPasta);
  if (!registros || !registros.length) return null;
  for (let i = 0; i < registros.length; i++) {
	const p = registros[i];
	if (id && p.id === id) return p;
  }
  for (let i = 0; i < registros.length; i++) {
	const p = registros[i];
	if (url && normalizarUrlPasta_(p.pastaDrive) === url) return p;
  }
  for (let i = 0; i < registros.length; i++) {
	const p = registros[i];
	const pastaExistente = normalizarUrlPasta_(p.pastaDrive);
	if (url && pastaExistente && pastaExistente !== url) continue;
	const mesmoNome = nome && normalizarTextoBusca_(limparPrefixoCronologico_(p.codigoPasta)) === nome;
	const mesmoProto = proto && texto_(p.protocoloInterno) === proto;
	if (mesmoNome || mesmoProto) return p;
  }
  return null;
}

function lerLinhaProjeto_(sheet, rowIndex) {
  if (!rowIndex || rowIndex < 2) return null;
  const row = sheet.getRange(rowIndex, 1, 1, LARGURA_PROJETOS).getValues()[0];
  const meta = parseMetaTecnica_(row[8]);
  return {
	id: texto_(row[0]), codigoPasta: limparPrefixoCronologico_(row[1]), cliente: texto_(row[2]),
	orgao: texto_(row[3]), escopo: texto_(row[4]), protocolo: texto_(row[5]), status: texto_(row[6]),
	prazo: formatarData_(row[7]), resumo: extrairResumoVisivel_(row[8]), pastaDrive: texto_(row[9]),
	docProtocolo: texto_(row[10]), docEntrega: texto_(row[11]), atualizadoEm: formatarDataHora_(row[12]),
	protocoloInterno: texto_(meta.protocoloInterno), tipoPessoa: texto_(meta.tipoPessoa),
	contratante: texto_(meta.contratante), cpf: texto_(meta.cpf), razaoSocial: texto_(meta.razaoSocial),
	cnpj: texto_(meta.cnpj), representanteLegal: texto_(meta.representanteLegal), cpfRepresentante: texto_(meta.cpfRepresentante),
	tipoEmpreendimento: texto_(meta.tipoEmpreendimento), contatoResponsavel: texto_(meta.contatoResponsavel || meta.responsavel),
	responsavel: texto_(meta.contatoResponsavel || meta.responsavel), parceiro: texto_(meta.parceiro), tituloCard: texto_(meta.tituloCard),
	contato: texto_(meta.contato), art: texto_(meta.art), endereco: texto_(meta.endereco), numero: texto_(meta.numero),
	bairro: texto_(meta.bairro), cidade: texto_(meta.cidade), cep: texto_(meta.cep), lote: texto_(meta.lote), quadra: texto_(meta.quadra),
	imobiliaria: texto_(meta.imobiliaria), areaTerreno: texto_(meta.areaTerreno), areaConstruida: texto_(meta.areaConstruida), taxaOcupacao: texto_(meta.taxaOcupacao),
	coefAproveitamento: texto_(meta.coefAproveitamento), disciplinas: texto_(meta.disciplinas || meta.escopo || row[4]),
	docContrato: texto_(meta.docContrato), docProcuracao: texto_(meta.docProcuracao)
  };
}

function salvarLinhaProjeto_(sheet, rowIndex, dados, existente, pastaInfo, statusLimpo) {
  const meta = metaProjeto_(dados, existente, true);
  const titulo = texto_(meta.tituloCard) || tituloCanonico_(Object.assign({}, existente || {}, dados, meta));
  meta.tituloCard = titulo;
  const codigo = texto_(pastaInfo && pastaInfo.nome) || titulo;
  const principal = nomePrincipal_(Object.assign({}, existente || {}, dados, meta));
  const atual = rowIndex >= 2 ? sheet.getRange(rowIndex, 1, 1, LARGURA_PROJETOS).getValues()[0] : null;
  const clienteSalvo = dados.preservarClienteDaPlanilha && atual && texto_(atual[2]) ? texto_(atual[2]) : principal;
  const id = atual ? texto_(atual[0]) : texto_(dados.id) || 'PRJ-' + Utilities.getUuid().slice(0, 8);
  const row = [
	id,
	codigo,
	clienteSalvo,
	texto_(dados.orgao) || texto_(atual && atual[3]) || texto_(existente && existente.orgao) || 'Florianópolis',
	texto_(meta.disciplinas) || (atual ? texto_(atual[4]) : ''),
	texto_(dados.protocolo) || (atual ? texto_(atual[5]) : '') || texto_(existente && existente.protocolo),
	statusLimpo || normalizarStatus_(atual && atual[6]),
	obterChave_(dados, 'prazo') ? texto_(dados.prazo) : (atual ? atual[7] : ''),
	comporResumoComMeta_(obterChave_(dados, 'resumo') ? texto_(dados.resumo) : texto_(existente && existente.resumo), meta),
	texto_(pastaInfo && pastaInfo.url) || (atual ? texto_(atual[9]) : '') || texto_(existente && existente.pastaDrive),
	texto_(dados.docProtocolo) || (atual ? texto_(atual[10]) : ''),
	texto_(dados.docEntrega) || (atual ? texto_(atual[11]) : ''),
	Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'dd/MM/yyyy HH:mm')
  ];
  if (rowIndex >= 2) sheet.getRange(rowIndex, 1, 1, LARGURA_PROJETOS).setValues([row]);
  else {
	rowIndex = sheet.getLastRow() + 1;
	sheet.getRange(rowIndex, 1, 1, LARGURA_PROJETOS).setValues([row]);
  }
  return { id: id, rowIndex: rowIndex, codigoPasta: codigo, cliente: principal, meta: meta, pastaDrive: row[9] };
}

function salvarProjetoManual_(dados) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
	const sheet = getSheet_(ABA_PROJETOS);
	const completos = getDadosCompletos_();
	let existente = localizarLinhaProjeto_(sheet, dados, completos.projetos);
	let rowIndex = existente ? encontrarIndiceLinhaPorId_(sheet, existente.id) : -1;
	const proto = texto_(dados.protocoloInterno) || texto_(existente && existente.protocoloInterno) || gerarProximoProtocoloInterno_(completos.projetos);
	const dadosFinal = Object.assign({}, dados, { protocoloInterno: proto });
	const meta = metaProjeto_(dadosFinal, existente, true);
	dadosFinal.tituloCard = texto_(meta.tituloCard) || tituloCanonico_(Object.assign({}, existente || {}, dadosFinal, meta));
	dadosFinal.tituloCard = texto_(dadosFinal.tituloCard);
	const principal = nomePrincipal_(Object.assign({}, existente || {}, dadosFinal, meta));
	let pastaInfo = null;
	const codigoPreferido = dadosFinal.tituloCard || tituloCanonico_(Object.assign({}, dadosFinal, { cliente: principal }));
	const urlExistente = texto_(dados.pastaDrive) || texto_(existente && existente.pastaDrive);
	if (urlExistente || principal) {
	  pastaInfo = obterOuCriarPastaProjeto_(codigoPreferido, proto, principal, meta.contatoResponsavel, urlExistente, dadosFinal.tipoEmpreendimento,
		texto_(dados.renomearPastaDrive).toLowerCase() === 'true' || dados.renomearPastaDrive === true);
	}
	if (!pastaInfo) pastaInfo = { nome: codigoPreferido, url: urlExistente };
	const salvo = salvarLinhaProjeto_(sheet, rowIndex, dadosFinal, existente, pastaInfo, normalizarStatus_(dados.status));
	registrarHistorico_(salvo.id, salvo.cliente, existente ? 'Atualização Manual' : 'Cadastro', '-', texto_(dados.protocolo) || proto,
	  texto_(dados.resumo) || (existente ? 'Dados do projeto atualizados.' : 'Projeto criado no painel.'), '', '');
	return { ok: true, id: salvo.id, pastaDrive: salvo.pastaDrive, codigoPasta: salvo.codigoPasta, tituloCard: salvo.meta.tituloCard };
  } finally {
	lock.releaseLock();
  }
}

function confirmarImportacaoIA_(dados) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
	const sheet = getSheet_(ABA_PROJETOS);
	const completos = getDadosCompletos_();
	let existente = localizarLinhaProjeto_(sheet, dados, completos.projetos);
	const rowIndex = existente ? encontrarIndiceLinhaPorId_(sheet, existente.id) : -1;
	const proto = texto_(dados.protocoloInterno) || texto_(existente && existente.protocoloInterno) || gerarProximoProtocoloInterno_(completos.projetos);
	const dadosFinal = Object.assign({}, dados, { protocoloInterno: proto });
	const meta = metaProjeto_(dadosFinal, existente, false);
	Object.keys(meta).forEach(chave => { dadosFinal[chave] = meta[chave]; });
	dadosFinal.tituloCard = texto_(meta.tituloCard) || tituloCanonico_(Object.assign({}, existente || {}, dadosFinal, meta));
	const principal = nomePrincipal_(Object.assign({}, existente || {}, dadosFinal, meta));
	const urlExistente = texto_(dados.pastaDrive) || texto_(existente && existente.pastaDrive);
	const pastaInfo = obterOuCriarPastaProjeto_(dadosFinal.tituloCard, proto, principal, meta.contatoResponsavel, urlExistente, meta.tipoEmpreendimento);

	const isEntrega = texto_(dados.tipoDocumento) === 'ART' || texto_(dados.tipoDocumento) === 'Prancha / Entrega' ||
	  /^10\.|^11\./.test(texto_(dados.subpastaDestino));
	const subpasta = obterOuCriarSubpasta_(pastaInfo.folder, texto_(dados.subpastaDestino) || SUBPASTAS_PADRAO[0]);
	let linkArquivo = '';
	if (texto_(dados.arquivoBase64) && texto_(dados.arquivoNome)) {
	  const bytes = Utilities.base64Decode(texto_(dados.arquivoBase64));
	  const prefixo = (texto_(dados.tipoDocumento) || 'Doc').replace(/[^a-zA-Z0-9_-]/g, '_');
	  const extensao = dados.arquivoNome.indexOf('.') >= 0 ? dados.arquivoNome.substring(dados.arquivoNome.lastIndexOf('.')) : '.pdf';
	  const nomeFinal = prefixo + '_' + Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyyMMdd_HHmmss') + extensao;
	  linkArquivo = subpasta.createFile(Utilities.newBlob(bytes, texto_(dados.arquivoTipo) || 'application/pdf', nomeFinal)).getUrl();
	}
	if (linkArquivo) {
	  if (isEntrega) dadosFinal.docEntrega = linkArquivo;
	  else dadosFinal.docProtocolo = linkArquivo;
	}
	const salvo = salvarLinhaProjeto_(sheet, rowIndex, dadosFinal, existente, pastaInfo, normalizarStatus_(dados.status));
	const agora = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'dd/MM/yyyy HH:mm');
	const hist = getSheet_(ABA_HISTORICO);
	hist.appendRow([
	  agora, salvo.id, salvo.cliente, texto_(dados.tipoDocumento) || 'Documento',
	  texto_(dados.subpastaDestino) || SUBPASTAS_PADRAO[0], texto_(dados.protocolo) || texto_(dados.art) || proto,
	  texto_(dados.resumo), linkArquivo, texto_(dados.refFinanceiro)
	]);
	return { ok: true, id: salvo.id, pastaUrl: salvo.pastaDrive, arquivoUrl: linkArquivo, tituloCard: salvo.meta.tituloCard };
  } finally {
	lock.releaseLock();
  }
}

function encontrarIndiceLinhaPorId_(sheet, id) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2 || !texto_(id)) return -1;
  const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) if (texto_(ids[i][0]) === texto_(id)) return i + 2;
  return -1;
}

function alterarStatusProjeto_(id, novoStatus) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sheet = getSheet_(ABA_PROJETOS);
    const rowIndex = encontrarIndiceLinhaPorId_(sheet, id);
    if (rowIndex < 2) return { ok: false, erro: 'Registro não encontrado.' };
    const status = normalizarStatus_(novoStatus);
    const cliente = texto_(sheet.getRange(rowIndex, 3).getValue());
    const protocolo = texto_(sheet.getRange(rowIndex, 6).getValue());
    sheet.getRange(rowIndex, 7).setValue(status);
    sheet.getRange(rowIndex, 13).setValue(Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'dd/MM/yyyy HH:mm'));
    registrarHistorico_(id, cliente, 'Mudança de Etapa', '-', protocolo, 'Etapa alterada para: ' + status, '', '');
    return { ok: true, id: texto_(id), status: status };
  } finally {
    lock.releaseLock();
  }
}

function excluirProjeto_(id) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sheet = getSheet_(ABA_PROJETOS);
    const rowIndex = encontrarIndiceLinhaPorId_(sheet, id);
    if (rowIndex < 2) return { ok: false, erro: 'Registro não encontrado.' };
    sheet.deleteRow(rowIndex);
    return { ok: true, id: texto_(id) };
  } finally {
    lock.releaseLock();
  }
}

function montarLinhaHistorico_(idProjeto, cliente, tipoDoc, subpasta, protocolo, resumo, link, refFinanceiro) {
  const agora = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'dd/MM/yyyy HH:mm');
  return [
	agora, texto_(idProjeto), texto_(cliente), texto_(tipoDoc) || 'Movimentação', texto_(subpasta),
	texto_(protocolo), texto_(resumo), texto_(link), texto_(refFinanceiro)
  ];
}

function registrarHistorico_(idProjeto, cliente, tipoDoc, subpasta, protocolo, resumo, link, refFinanceiro) {
  getSheet_(ABA_HISTORICO).appendRow(
	montarLinhaHistorico_(idProjeto, cliente, tipoDoc, subpasta, protocolo, resumo, link, refFinanceiro)
  );
}

function removerLinhasErroDuplicadas_(historico, linhasErroPorId, fileId, manterLinha) {
  const linhasErro = linhasErroPorId[fileId] || [];
  linhasErro.filter(linha => linha !== manterLinha).sort((a, b) => b - a).forEach(linhaRemovida => {
	historico.deleteRow(linhaRemovida);
	Object.keys(linhasErroPorId).forEach(id => {
	  const linhas = linhasErroPorId[id]
		.filter(linha => linha !== linhaRemovida)
		.map(linha => linha > linhaRemovida ? linha - 1 : linha);
	  if (linhas.length) linhasErroPorId[id] = linhas;
	  else delete linhasErroPorId[id];
	});
  });
  if (manterLinha) linhasErroPorId[fileId] = [manterLinha];
  else delete linhasErroPorId[fileId];
}

function registrarHistoricoProcessamento_(historico, fileId, linhasErroPorId, dados, falha = false) {
  if (!texto_(historico.getRange(1, 9).getValue())) historico.getRange(1, 9).setValue('Ref. Financeiro');
  const linhasErro = fileId && linhasErroPorId[fileId]
	? linhasErroPorId[fileId].slice().sort((a, b) => a - b)
	: [];
  if (!linhasErro.length) {
	historico.appendRow(montarLinhaHistorico_(dados.idProjeto, dados.cliente, dados.tipoDoc, dados.subpasta,
	  dados.protocolo, dados.resumo, dados.link, dados.refFinanceiro));
	if (falha && fileId) linhasErroPorId[fileId] = [historico.getLastRow()];
	return;
  }

  const linhaAtualizada = linhasErro[0];
  if (falha) {
	historico.getRange(linhaAtualizada, 1).setValue(Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'dd/MM/yyyy HH:mm'));
	historico.getRange(linhaAtualizada, 7).setValue(texto_(dados.resumo));
	removerLinhasErroDuplicadas_(historico, linhasErroPorId, fileId, linhaAtualizada);
	return;
  }

  removerLinhasErroDuplicadas_(historico, linhasErroPorId, fileId, linhaAtualizada);
  historico.getRange(linhaAtualizada, 1, 1, 9).setValues([montarLinhaHistorico_(dados.idProjeto, dados.cliente,
	dados.tipoDoc, dados.subpasta, dados.protocolo, dados.resumo, dados.link, dados.refFinanceiro)]);
  delete linhasErroPorId[fileId];
}

function sincronizarPastasDrive_(projetoIdAlvo = '') {
  const idAlvo = texto_(projetoIdAlvo);
  if (idAlvo) {
    const processamentoAlvo = processarNovosDocumentosDasPastasComIA_(8, idAlvo);
    return {
      ok: true,
      adicionados: 0,
      documentosLidos: processamentoAlvo.documentosLidos,
      restantes: processamentoAlvo.restantes,
      erros: processamentoAlvo.erros
    };
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  let adicionados = 0;
  try {
	const raiz = DriveApp.getFolderById(PASTA_RAIZ_ID);
	const sheet = getSheet_(ABA_PROJETOS);
	const completos = getDadosCompletos_();
	const existentes = completos.projetos.slice();
	const hoje = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'dd/MM/yyyy HH:mm');
	const folders = raiz.getFolders();
	while (folders.hasNext()) {
	  const folder = folders.next();
	  const nomeOriginal = texto_(folder.getName());
	  if (/^00\./.test(nomeOriginal)) continue;
	  const nomeLimpo = limparPrefixoCronologico_(nomeOriginal);
	  const url = folder.getUrl();
	  const proto = extrairProtocoloInterno_(nomeLimpo);
	  const normUrl = normalizarUrlPasta_(url);
	  const normNome = normalizarTextoBusca_(nomeLimpo);
	  const jaExiste = existentes.some(p => {
		const pastaExistente = normalizarUrlPasta_(p.pastaDrive);
		if (normUrl && pastaExistente === normUrl) return true;
		if (normUrl && pastaExistente && pastaExistente !== normUrl) return false;
		return (normNome && normalizarTextoBusca_(limparPrefixoCronologico_(p.codigoPasta)) === normNome) ||
		  (proto && texto_(p.protocoloInterno) === proto);
	  });
	  if (jaExiste) continue;
	  const partes = nomeLimpo.split(/\s+-\s+/).map(texto_).filter(Boolean);
	  const responsavel = limparProtocoloInicial_(partes.length > 1 ? partes[partes.length - 1] : '');
	  const empreendimento = limparProtocoloInicial_(partes.length > 1 ? partes.slice(0, -1).join(' - ') : nomeLimpo);
	  const meta = metaProjeto_({
		protocoloInterno: proto, tipoPessoa: 'PF', tipoEmpreendimento: empreendimento,
		contatoResponsavel: responsavel, responsavel: responsavel,
		tituloCard: tituloCanonico_({ protocoloInterno: proto, tipoEmpreendimento: empreendimento, contatoResponsavel: responsavel })
	  }, null, false);
	  const id = 'PRJ-' + Utilities.getUuid().slice(0, 8);
	  const cliente = responsavel || empreendimento || nomeLimpo;
	  sheet.appendRow([
		id, nomeLimpo, cliente, 'Florianópolis', '', '', 'Em Elaboração', '',
		comporResumoComMeta_('Importado da pasta do Google Drive.', meta), url, '', '', hoje
	  ]);
	  existentes.push({ id: id, codigoPasta: nomeLimpo, cliente: cliente, pastaDrive: url, protocoloInterno: proto });
	  adicionados++;
	}
  } finally {
	lock.releaseLock();
  }
  const processamento = processarNovosDocumentosDasPastasComIA_();
  return {
	ok: true,
	adicionados: adicionados,
	documentosLidos: processamento.documentosLidos,
	restantes: processamento.restantes,
	erros: processamento.erros
  };
}

function coletarArquivosAteProfundidade_(pasta, profundidade, limiteProfundidade, resultado) {
  const arquivos = pasta.getFiles();
  while (arquivos.hasNext()) resultado.push(arquivos.next());
  if (profundidade >= limiteProfundidade) return resultado;
  const subpastas = pasta.getFolders();
  while (subpastas.hasNext()) coletarArquivosAteProfundidade_(subpastas.next(), profundidade + 1, limiteProfundidade, resultado);
  return resultado;
}

function processarNovosDocumentosDasPastasComIA_(limiteArquivosPorExecucao = 6, projetoIdAlvo = '') {
  const limite = Math.max(1, Math.floor(Number(limiteArquivosPorExecucao) || 6));
  const idAlvo = texto_(projetoIdAlvo);
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  const resultado = { ok: true, documentosLidos: 0, erros: [] };
  try {
	const raiz = DriveApp.getFolderById(PASTA_RAIZ_ID);
	const sheet = getSheet_(ABA_PROJETOS);
	const historico = getSheet_(ABA_HISTORICO);
	if (!texto_(historico.getRange(1, 9).getValue())) historico.getRange(1, 9).setValue('Ref. Financeiro');
	const dadosAtuais = getDadosCompletos_();
	const todosProjetos = dadosAtuais.projetos;
	const projetosAtivos = idAlvo
	  ? todosProjetos.filter(p => p.id === idAlvo)
	  : todosProjetos.filter(p => texto_(p.status) !== 'Aprovado / Concluído');
	if (idAlvo && !projetosAtivos.length) throw new Error('Projeto não encontrado.');
	const arquivosConcluidos = {};
	const linhasErroPorId = {};
	const arquivosTentadosNestaExecucao = {};
	const lastHistoryRow = historico.getLastRow();
	if (lastHistoryRow >= 2) {
	  historico.getRange(2, 4, lastHistoryRow - 1, 5).getValues().forEach((row, indice) => {
		const tipoDocumento = texto_(row[0]);
		const fileId = extrairIdDrive_(row[4]);
		if (!fileId) return;
		if (tipoDocumento.indexOf('Erro IA') === 0) {
		  if (!linhasErroPorId[fileId]) linhasErroPorId[fileId] = [];
		  linhasErroPorId[fileId].push(indice + 2);
		} else {
		  arquivosConcluidos[fileId] = true;
		}
	  });
	}
	const palavrasPrioridade1 = ['prefeitura', 'cliente', 'contrato', 'procuracao', 'topografico', 'art', 'nf', 'correcoes', 'pmf', 'visa'];
	const palavrasPrioridade2 = ['arquitetonico', 'estrutural', 'hidrossanitario', 'eletrico'];
	const mimeTypesPermitidos = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
	const filaPrioridade1 = [];
	const filaPrioridade2 = [];
	const pastasProjeto = [];
	if (idAlvo) {
	  const projetoAlvo = projetosAtivos[0];
	  const pastaUrl = texto_(projetoAlvo.pastaDrive);
	  const pastaId = extrairIdDrive_(pastaUrl);
	  if (pastaUrl && !pastaId) throw new Error('Referência da pasta do projeto é inválida.');
	  if (pastaId) {
		pastasProjeto.push(DriveApp.getFolderById(pastaId));
	  } else {
		const pastasRaiz = raiz.getFolders();
		const nomesProjeto = [projetoAlvo.codigoPasta, projetoAlvo.tituloCard, projetoAlvo.titulo, projetoAlvo.tipoEmpreendimento]
		  .map(nome => normalizarTextoBusca_(limparPrefixoCronologico_(texto_(nome))))
		  .filter(Boolean);
		while (pastasRaiz.hasNext()) {
		  const pasta = pastasRaiz.next();
		  const nomePasta = texto_(pasta.getName());
		  const nomeNormalizado = normalizarTextoBusca_(limparPrefixoCronologico_(nomePasta));
		  if (nomesProjeto.indexOf(nomeNormalizado) >= 0) {
			pastasProjeto.push(pasta);
			break;
		  }
		}
	  }
	  if (!pastasProjeto.length) throw new Error('Pasta do projeto não encontrada no Google Drive.');
	} else {
	  const pastasRaiz = [];
	  const iterPastasRaiz = raiz.getFolders();
	  while (iterPastasRaiz.hasNext()) pastasRaiz.push(iterPastasRaiz.next());
	  projetosAtivos.forEach(projeto => {
		try {
		  const pastaUrl = texto_(projeto.pastaDrive);
		  const pastaId = extrairIdDrive_(pastaUrl);
		  if (pastaUrl && !pastaId) throw new Error('Referência da pasta é inválida.');
		  if (pastaId) {
			const folder = DriveApp.getFolderById(pastaId);
			folder.getName();
			pastasProjeto.push({ folder: folder, projeto: projeto });
			return;
		  }
		  const nomesProjeto = [projeto.codigoPasta, projeto.tituloCard, projeto.titulo]
			.map(nome => normalizarTextoBusca_(limparPrefixoCronologico_(texto_(nome))))
			.filter(Boolean);
		  const pasta = pastasRaiz.find(item => nomesProjeto.indexOf(normalizarTextoBusca_(limparPrefixoCronologico_(item.getName()))) >= 0);
		  if (pasta) pastasProjeto.push({ folder: pasta, projeto: projeto });
		} catch (err) {
		  resultado.erros.push('Projeto ' + projeto.id + ': ' + mensagemErro_(err));
		}
	  });
	}
	for (let iPasta = 0; iPasta < pastasProjeto.length; iPasta++) {
	  const itemPasta = pastasProjeto[iPasta];
	  const folder = itemPasta.folder || itemPasta;
	  const projeto = itemPasta.projeto || projetosAtivos[0];
	  const nomePasta = texto_(folder.getName());
	  if (/^00\./.test(nomePasta)) continue;
	  const precisaPrioridade2 = ['endereco', 'art', 'lote', 'quadra', 'areaTerreno', 'areaConstruida'].some(campo => !texto_(projeto[campo]));
	  const subpastas = folder.getFolders();
	  while (subpastas.hasNext()) {
		const subpasta = subpastas.next();
		const palavrasSubpasta = normalizarTextoBusca_(limparPrefixoCronologico_(subpasta.getName())).split(/[^a-z0-9]+/).filter(Boolean);
		const prioridade = palavrasPrioridade1.some(palavra => palavrasSubpasta.indexOf(palavra) >= 0) ? 1
		  : (precisaPrioridade2 && palavrasPrioridade2.some(palavra => palavrasSubpasta.indexOf(palavra) >= 0) ? 2 : 0);
		if (!prioridade) continue;
		const arquivosSubpasta = coletarArquivosAteProfundidade_(subpasta, 0, 2, []);
		arquivosSubpasta.forEach(file => {
		  const mimeType = texto_(file.getMimeType());
		  if (mimeTypesPermitidos.indexOf(mimeType) < 0) return;
		  const fileId = extrairIdDrive_(file.getId());
		  const fileUrl = file.getUrl();
		  if (fileId && (arquivosConcluidos[fileId] || arquivosTentadosNestaExecucao[fileId])) return;
		  if (fileId) arquivosTentadosNestaExecucao[fileId] = true;
		  const tarefa = { projeto: projeto, subpasta: subpasta, file: file, mimeType: mimeType, fileUrl: fileUrl, fileId: fileId };
		  if (prioridade === 1) filaPrioridade1.push(tarefa);
		  else filaPrioridade2.push(tarefa);
		});
	  }
	}
	const fila = filaPrioridade1.concat(filaPrioridade2);
	let processados = 0;
	for (let i = 0; i < fila.length && processados < limite; i++) {
	  const tarefa = fila[i];
	  const projeto = tarefa.projeto;
	  const subpasta = tarefa.subpasta;
	  const file = tarefa.file;
	  const fileUrl = tarefa.fileUrl;
	  const fileId = tarefa.fileId;
	  processados++;
	  if (file.getSize() > 15 * 1024 * 1024) {
		const resumoIgnorado = 'Arquivo ignorado por exceder 15 MB.';
		registrarHistoricoProcessamento_(historico, fileId, linhasErroPorId, {
		  idProjeto: projeto.id, cliente: projeto.cliente, tipoDoc: 'Ignorado (>15MB)', subpasta: subpasta.getName(),
		  protocolo: projeto.protocoloInterno, resumo: resumoIgnorado, link: fileUrl, refFinanceiro: ''
		});
		if (fileId) arquivosConcluidos[fileId] = true;
		continue;
	  }
	  try {
		const bytes = file.getBlob().getBytes();
		const analise = analisarDocumentoComGemini_('', file.getName(), tarefa.mimeType, projeto.id, dadosAtuais, bytes).analise;
		const rowIndex = encontrarIndiceLinhaPorId_(sheet, projeto.id);
		if (rowIndex < 2) throw new Error('Projeto não encontrado para salvar os dados extraídos.');
		const existente = lerLinhaProjeto_(sheet, rowIndex);
		const dados = Object.assign({}, existente, { preservarClienteDaPlanilha: true });
		if (!texto_(dados.tituloCard) && texto_(existente.codigoPasta)) dados.tituloCard = existente.codigoPasta;
		const camposParaPreencher = [
		  'cpf', 'razaoSocial', 'cnpj', 'representanteLegal', 'cpfRepresentante', 'endereco', 'numero',
		  'bairro', 'cidade', 'cep', 'lote', 'quadra', 'imobiliaria', 'areaTerreno', 'areaConstruida', 'taxaOcupacao',
		  'coefAproveitamento', 'art', 'contato'
		];
		camposParaPreencher.forEach(campo => {
		  if (!texto_(dados[campo]) && texto_(analise[campo])) dados[campo] = analise[campo];
		});
		if (!texto_(dados.tipoPessoa) && /^(PF|PJ)$/i.test(texto_(analise.tipoPessoa))) dados.tipoPessoa = texto_(analise.tipoPessoa).toUpperCase();
		if (!texto_(dados.cliente) && texto_(analise.cliente)) dados.cliente = analise.cliente;
		if (!texto_(dados.contratante) && texto_(analise.contratante || analise.cliente)) dados.contratante = analise.contratante || analise.cliente;
		if (!texto_(dados.contatoResponsavel) && texto_(analise.responsavel)) dados.contatoResponsavel = analise.responsavel;
		if (!texto_(dados.responsavel) && texto_(analise.responsavel)) dados.responsavel = analise.responsavel;
		if (!texto_(dados.tipoEmpreendimento) && texto_(analise.tipoEmpreendimento)) dados.tipoEmpreendimento = analise.tipoEmpreendimento;
		if (!texto_(dados.disciplinas) && texto_(analise.escopo)) dados.disciplinas = analise.escopo;
		if (!texto_(dados.protocolo) && texto_(analise.protocolo)) dados.protocolo = analise.protocolo;
		if (!texto_(dados.prazo) && texto_(analise.prazo)) dados.prazo = analise.prazo;
		const statusExtraido = texto_(analise.status);
		const status = ETAPAS_VALIDAS.indexOf(statusExtraido) >= 0 ? statusExtraido : normalizarStatus_(existente.status);
		if (!texto_(dados.orgao) && texto_(analise.orgao)) dados.orgao = analise.orgao;
		const resumoExtraido = texto_(analise.resumo);
		if (resumoExtraido && (!texto_(existente.resumo) || texto_(existente.resumo) === 'Importado da pasta do Google Drive.')) {
		  dados.resumo = resumoExtraido;
		}
		const pastaInfo = { nome: existente.codigoPasta, url: existente.pastaDrive };
		salvarLinhaProjeto_(sheet, rowIndex, dados, existente, pastaInfo, status);
		registrarHistoricoProcessamento_(historico, fileId, linhasErroPorId, {
		  idProjeto: projeto.id, cliente: existente.cliente, tipoDoc: analise.tipoDocumento || 'Documento',
		  subpasta: subpasta.getName(), protocolo: analise.protocolo || analise.art || analise.protocoloInterno || existente.protocoloInterno,
		  resumo: resumoExtraido, link: fileUrl, refFinanceiro: analise.refFinanceiro
		});
		resultado.documentosLidos++;
		if (fileId) arquivosConcluidos[fileId] = true;
	  } catch (err) {
		const mensagem = mensagemErro_(err);
		resultado.erros.push(file.getName() + ': ' + mensagem);
		registrarHistoricoProcessamento_(historico, fileId, linhasErroPorId, {
		  idProjeto: projeto.id, cliente: projeto.cliente, tipoDoc: 'Erro IA', subpasta: subpasta.getName(),
		  protocolo: projeto.protocoloInterno, resumo: mensagem, link: fileUrl, refFinanceiro: ''
		}, true);
	  }
	}
	resultado.restantes = Math.max(0, fila.length - processados);
  } finally {
	lock.releaseLock();
  }
  return resultado;
}

function instalarGatilhoEstagiario30Min() {
  ScriptApp.getProjectTriggers().forEach(trigger => {
	if (trigger.getHandlerFunction() === 'processarNovosDocumentosDasPastasComIA_') ScriptApp.deleteTrigger(trigger);
  });
  ScriptApp.newTrigger('processarNovosDocumentosDasPastasComIA_').timeBased().everyMinutes(30).create();
  return { ok: true };
}

function obterOuCriarPastaProjeto_(codigoInformado, protoInterno, cliente, responsavel, pastaUrlExistente, tipoEmpreendimento, renomearPastaDrive) {
  const raiz = DriveApp.getFolderById(PASTA_RAIZ_ID);
  const titulo = tituloCanonico_({
	protocoloInterno: protoInterno,
	tipoEmpreendimento: tipoEmpreendimento || empreendimentoDoTitulo_(codigoInformado),
	contatoResponsavel: responsavel,
	contratante: cliente,
	cliente: cliente,
	codigoPasta: codigoInformado
  });
  const codigo = limparPrefixoCronologico_(texto_(codigoInformado) || titulo) || titulo;

  if (pastaUrlExistente) {
	const id = extrairIdDrive_(pastaUrlExistente);
	if (id) {
	  try {
		const folder = DriveApp.getFolderById(id);
		if (renomearPastaDrive && texto_(folder.getName()) !== codigo) folder.setName(codigo);
		return { folder: folder, url: folder.getUrl(), nome: texto_(folder.getName()) };
	  } catch (err) {
		if (String(err.message || '').toLowerCase().indexOf('not found') < 0 && String(err.message || '').toLowerCase().indexOf('does not exist') < 0) throw err;
	  }
	}
  }

  const folders = raiz.getFolders();
  const protocolo = texto_(protoInterno);
  const nomeLimpoBusca = normalizarTextoBusca_(codigo);
  while (folders.hasNext()) {
	const folder = folders.next();
	const nomeExistente = limparPrefixoCronologico_(folder.getName());
	if (/^00\./.test(texto_(folder.getName()))) continue;
	const mesmoNome = nomeLimpoBusca && normalizarTextoBusca_(nomeExistente) === nomeLimpoBusca;
	const mesmoProtocolo = protocolo && extrairProtocoloInterno_(nomeExistente) === protocolo && mesmoNome;
	if (mesmoNome || mesmoProtocolo) {
	  if (renomearPastaDrive && texto_(folder.getName()) !== codigo) folder.setName(codigo);
	  return { folder: folder, url: folder.getUrl(), nome: texto_(folder.getName()) };
	}
  }

  const novaPasta = raiz.createFolder(codigo);
  copiarArvorePastasModelo_(DriveApp.getFolderById(PASTA_MODELO_ID), novaPasta, codigo);
  return { folder: novaPasta, url: novaPasta.getUrl(), nome: texto_(novaPasta.getName()) };
}

function empreendimentoDoTitulo_(titulo) {
  const limpo = texto_(titulo).replace(/^\d{6}\s*/, '');
  const partes = limpo.split(/\s+-\s+/);
  return partes.length > 1 ? partes.slice(0, -1).join(' - ') : limpo;
}

function extrairIdDrive_(urlOuId) {
  const valor = texto_(urlOuId);
  if (!valor) return '';
  const match = valor.match(/(?:folders\/|d\/|id=)([-\w]{20,})/i) || valor.match(/[-\w]{25,}/);
  return match ? (match[1] || match[0]) : '';
}

function copiarArvorePastasModelo_(pastaOrigem, pastaDestino, codigoProjeto) {
  const origens = pastaOrigem.getFolders();
  while (origens.hasNext()) {
	const origem = origens.next();
	let nome = texto_(origem.getName());
	if (!nome) continue;
	if (codigoProjeto && /^11\./.test(nome)) {
	  nome = nome.replace(/26XXXX\s+CONSTRUÇÃO/i, texto_(codigoProjeto)).replace(/\s+/g, ' ').trim();
	}
	const destinos = pastaDestino.getFoldersByName(nome);
	const destino = destinos.hasNext() ? destinos.next() : pastaDestino.createFolder(nome);
	copiarArvorePastasModelo_(origem, destino);
  }
}

function obterOuCriarSubpasta_(pastaProjeto, nomeSubpasta) {
  let nome = texto_(nomeSubpasta) || SUBPASTAS_PADRAO[0];
  const subs = pastaProjeto.getFolders();
  const nomeNormalizado = normalizarTextoBusca_(nome);
  const entrega = /^11\./.test(nomeNormalizado);
  while (subs.hasNext()) {
	const subpasta = subs.next();
	const existenteNormalizado = normalizarTextoBusca_(subpasta.getName());
	if (existenteNormalizado === nomeNormalizado) return subpasta;
	if (entrega && (existenteNormalizado.indexOf('11.') === 0 || existenteNormalizado.indexOf('entrega') >= 0)) return subpasta;
  }
  if (entrega) nome = nome.replace(/26XXXX\s+CONSTRUÇÃO/i, texto_(pastaProjeto.getName()));
  return pastaProjeto.createFolder(nome);
}

function buscarPastaModeloRecursiva_(raiz, nombreNormalizado) {
  if (normalizarTextoBusca_(raiz.getName()) === nombreNormalizado) return raiz;
  const subs = raiz.getFolders();
  while (subs.hasNext()) {
	const encontrada = buscarPastaModeloRecursiva_(subs.next(), nombreNormalizado);
	if (encontrada) return encontrada;
  }
  return null;
}

function coletarArquivosRecursivo_(pasta, resultado) {
  const files = pasta.getFiles();
  while (files.hasNext()) resultado.push(files.next());
  const subs = pasta.getFolders();
  while (subs.hasNext()) coletarArquivosRecursivo_(subs.next(), resultado);
  return resultado;
}

function selecionarModeloDocumento_(pastaModelos, tipoDocumento, tipoPessoa) {
  const arquivos = coletarArquivosRecursivo_(pastaModelos, []);
  const tipo = normalizarTextoBusca_(tipoDocumento).indexOf('procura') >= 0 ? 'procuracao' : 'contrato';
  const perfil = texto_(tipoPessoa).toUpperCase() === 'PJ' ? 'pj' : 'pf';
  const candidatos = arquivos.map(file => {
	const nome = normalizarTextoBusca_(file.getName());
	const eContrato = nome.indexOf('contrato') >= 0;
	const eProcuracao = nome.indexOf('procuracao') >= 0;
	if ((tipo === 'contrato' && !eContrato) || (tipo === 'procuracao' && !eProcuracao)) return null;
	const temPF = /(^|\W)pf($|\W)|pessoa fisica/.test(nome);
	const temPJ = /(^|\W)pj($|\W)|pessoa juridica/.test(nome);
	if (temPF && perfil !== 'pf' || temPJ && perfil !== 'pj') return null;
	const mime = texto_(file.getMimeType());
	const nativo = mime === MIME_GOOGLE_DOC;
	const nomeNativoPreferido = tipo === 'contrato' && nome.indexOf('modelo contrato de prestacao de servico') >= 0 &&
	  ((perfil === 'pf' && temPF) || (perfil === 'pj' && temPJ));
	let score = nativo ? 100 : 0;
	if (perfil === 'pf' && temPF || perfil === 'pj' && temPJ) score += 50;
	if (nome.indexOf('modelo') >= 0) score += 20;
	if (nome.indexOf('prestacao de servico') >= 0) score += 10;
	if (nomeNativoPreferido && nativo) score += 1000;
	if (mime === MIME_DOCX || /\.docx$/i.test(file.getName())) score += 1;
	return { file: file, score: score, nativo: nativo, perfilEspecifico: temPF || temPJ };
  }).filter(Boolean).sort((a, b) => b.score - a.score);
  const selecionado = candidatos.find(item => item.perfilEspecifico) || candidatos[0];
  if (!selecionado) throw new Error('Modelo de ' + tipoDocumento + ' (' + perfil.toUpperCase() + ') não encontrado em "' + PASTA_CONTRATO + '" na pasta modelo.');
  return selecionado.file;
}

function converterDocxParaGoogleDocs_(arquivoDocx, pastaDestino, nomeDoc) {
  if (typeof Drive === 'undefined' || !Drive.Files || !Drive.Files.insert) {
	throw new Error('Para converter modelos DOCX, habilite o serviço avançado Drive API v2 em Serviços no Apps Script e a Google Drive API no projeto Cloud.');
  }
  const recurso = { title: nomeDoc, mimeType: MIME_GOOGLE_DOC, parents: [{ id: pastaDestino.getId() }] };
  const convertido = Drive.Files.insert(recurso, arquivoDocx.getBlob(), { convert: true });
  if (!convertido || !convertido.id) throw new Error('A conversão do DOCX para Google Docs não retornou um arquivo.');
  return DriveApp.getFileById(convertido.id);
}

function escaparRegex_(texto) {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function dataExtenso_(data) {
  const meses = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const dia = Utilities.formatDate(data, 'America/Sao_Paulo', 'dd');
  const mes = parseInt(Utilities.formatDate(data, 'America/Sao_Paulo', 'M'), 10) - 1;
  const ano = Utilities.formatDate(data, 'America/Sao_Paulo', 'yyyy');
  return parseInt(dia, 10) + ' de ' + meses[mes] + ' de ' + ano;
}

function substituirPlaceholdersDocumento_(doc, projeto) {
  const p = projeto || {};
  const endereco = [texto_(p.endereco), texto_(p.numero), texto_(p.bairro), texto_(p.cidade), texto_(p.cep)]
	.filter(Boolean).join(', ');
  const placeholders = {
	'{{PROTOCOLO_INTERNO}}': texto_(p.protocoloInterno),
	'{{NOME_CLIENTE}}': nomePrincipal_(p),
	'{{CPF_CLIENTE}}': texto_(p.tipoPessoa).toUpperCase() === 'PJ' ? texto_(p.cpfRepresentante) : texto_(p.cpf),
	'{{RAZAO_SOCIAL_CLIENTE}}': texto_(p.razaoSocial),
	'{{CNPJ_CLIENTE}}': texto_(p.cnpj),
	'{{NOME_REPRESENTANTE}}': texto_(p.representanteLegal),
	'{{CPF_REPRESENTANTE}}': texto_(p.cpfRepresentante),
	'{{ENDERECO_CLIENTE}}': texto_(p.enderecoCliente) || endereco,
	'{{ENDERECO_OBRA}}': endereco,
	'{{DISCIPLINAS_ESCOPO}}': texto_(p.disciplinas || p.escopo),
	'{{TIPO_EMPREENDIMENTO}}': texto_(p.tipoEmpreendimento || p.empreendimento),
	'{{AREA_CONSTRUIDA}}': texto_(p.areaConstruida),
	'{{CIDADE_FORO}}': (texto_(p.cidade) || texto_(p.orgao)).replace(/\/[A-Za-z]{2}$/, ''),
	'{{DATA_EXTENSO}}': dataExtenso_(new Date()),
	'{{PARCEIRO}}': texto_(p.parceiro),
	'{{CONTATO_RESPONSAVEL}}': texto_(p.contatoResponsavel || p.responsavel),
	'{{RESUMO_PROJETO}}': texto_(p.resumo)
  };
  const camposFaltantes = [];
  const body = doc.getBody();
  const header = doc.getHeader();
  const footer = doc.getFooter();
  Object.keys(placeholders).forEach(token => {
	const existeNoModelo = body.getText().indexOf(token) >= 0 ||
	  (header && header.getText().indexOf(token) >= 0) ||
	  (footer && footer.getText().indexOf(token) >= 0);
	if (!existeNoModelo) return;
	if (!placeholders[token]) {
	  camposFaltantes.push(token.replace(/[{}]/g, ''));
	  placeholders[token] = '________________';
	} else {
	  placeholders[token] = placeholders[token].replace(/\$/g, '$$$$');
	}
	body.replaceText(escaparRegex_(token), placeholders[token]);
	if (header) header.replaceText(escaparRegex_(token), placeholders[token]);
	if (footer) footer.replaceText(escaparRegex_(token), placeholders[token]);
  });
  doc.saveAndClose();
  return camposFaltantes;
}

function gerarDocumentoModeloDocs_(body) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
  const id = texto_(body.id);
  if (!id) return { ok: false, erro: 'ID do projeto não informado.' };
  const tipoDocumento = texto_(body.tipoDocumento);
  if (!/^(contrato|procura[cç][ãa]o)$/i.test(tipoDocumento)) return { ok: false, erro: 'Tipo de documento inválido. Use Contrato ou Procuração.' };
  const sheet = getSheet_(ABA_PROJETOS);
  const rowIndex = encontrarIndiceLinhaPorId_(sheet, id);
  if (rowIndex < 2) return { ok: false, erro: 'Projeto não encontrado na planilha.' };
  const projeto = lerLinhaProjeto_(sheet, rowIndex);
  const perfil = texto_(projeto.tipoPessoa).toUpperCase() === 'PJ' ? 'PJ' : (texto_(body.tipoPessoa).toUpperCase() === 'PJ' ? 'PJ' : 'PF');
  projeto.tipoPessoa = perfil;
  projeto.tituloCard = texto_(projeto.tituloCard) || tituloCanonico_(projeto);
  projeto.cliente = texto_(sheet.getRange(rowIndex, 3).getValue());
  const protocolo = texto_(projeto.protocoloInterno) || extrairProtocoloInterno_(projeto.codigoPasta);
  projeto.protocoloInterno = protocolo;
  const principal = nomePrincipal_(projeto);
  const folderProjeto = obterOuCriarPastaProjeto_(projeto.tituloCard, protocolo, principal, projeto.contatoResponsavel, projeto.pastaDrive, projeto.tipoEmpreendimento);
  const subpasta = obterOuCriarSubpasta_(folderProjeto.folder, PASTA_CONTRATO);
  const modeloRaiz = DriveApp.getFolderById(PASTA_MODELO_ID);
  const pastaModeloDocs = buscarPastaModeloRecursiva_(modeloRaiz, normalizarTextoBusca_(PASTA_CONTRATO));
  if (!pastaModeloDocs) throw new Error('A subpasta modelo "' + PASTA_CONTRATO + '" não foi encontrada.');
  const modelo = selecionarModeloDocumento_(pastaModeloDocs, tipoDocumento, perfil);
  const nomePrincipal = principal || 'Cliente';
  const nomeDoc = [protocolo, tipoDocumento.toLowerCase().indexOf('procura') >= 0 ? 'PROCURAÇÃO' : 'CONTRATO', nomePrincipal]
	.filter(Boolean).join(' - ');
  let novoArquivo;
  if (texto_(modelo.getMimeType()) === MIME_GOOGLE_DOC) {
	novoArquivo = modelo.makeCopy(nomeDoc, subpasta);
  } else if (texto_(modelo.getMimeType()) === MIME_DOCX || /\.docx$/i.test(modelo.getName())) {
	novoArquivo = converterDocxParaGoogleDocs_(modelo, subpasta, nomeDoc);
  } else {
	throw new Error('O modelo encontrado não é um Google Docs nativo nem um arquivo DOCX conversível: ' + modelo.getName());
  }
  const doc = DocumentApp.openById(novoArquivo.getId());
  const camposFaltantes = substituirPlaceholdersDocumento_(doc, projeto);
  const docUrl = 'https://docs.google.com/document/d/' + novoArquivo.getId() + '/edit';
  const nome = novoArquivo.getName();
  const metaRaw = parseMetaTecnica_(sheet.getRange(rowIndex, 9).getValue());
  const meta = metaProjeto_(Object.assign({}, metaRaw, projeto, {
	tipoPessoa: perfil,
	docContrato: tipoDocumento.toLowerCase().indexOf('procura') >= 0 ? texto_(metaRaw.docContrato) : docUrl,
	docProcuracao: tipoDocumento.toLowerCase().indexOf('procura') >= 0 ? docUrl : texto_(metaRaw.docProcuracao)
  }), projeto, false);
  sheet.getRange(rowIndex, 2).setValue(limparPrefixoCronologico_(folderProjeto.nome));
  sheet.getRange(rowIndex, 9).setValue(comporResumoComMeta_(extrairResumoVisivel_(sheet.getRange(rowIndex, 9).getValue()), meta));
  sheet.getRange(rowIndex, 10).setValue(folderProjeto.url);
  sheet.getRange(rowIndex, 13).setValue(Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'dd/MM/yyyy HH:mm'));
  registrarHistorico_(id, nomePrincipal_(projeto), tipoDocumento + ' (' + perfil + ')', PASTA_CONTRATO, protocolo, 'Documento gerado a partir do modelo.', docUrl, '');
  return { ok: true, url: docUrl, titulo: nome, camposFaltantes: camposFaltantes };
  } finally {
    lock.releaseLock();
  }
}

function limparUndefinedNaPlanilha_() {
  const sheet = getSheet_(ABA_PROJETOS);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;
  const range = sheet.getRange(2, 1, lastRow - 1, LARGURA_PROJETOS);
  const values = range.getValues();
  for (let i = 0; i < values.length; i++) {
    for (let c = 0; c < LARGURA_PROJETOS; c++) {
      if (c === 7 || c === 12) continue;
      if (c === 8) {
        const raw = texto_(values[i][8]);
        const visivel = texto_(extrairResumoVisivel_(raw));
        const meta = metaProjeto_(parseMetaTecnica_(raw), null, true);
        values[i][8] = comporResumoComMeta_(visivel, meta);
      } else {
        values[i][c] = texto_(values[i][c]);
      }
    }
  }
  range.setValues(values);
}

function formatarData_(val) {
  if (val instanceof Date) return Utilities.formatDate(val, 'America/Sao_Paulo', 'dd/MM/yyyy');
  return texto_(val);
}

function formatarDataHora_(val) {
  if (val instanceof Date) return Utilities.formatDate(val, 'America/Sao_Paulo', 'dd/MM/yyyy HH:mm');
  return texto_(val);
}