const API_URL = 'https://script.google.com/macros/s/AKfycbx7jD7FIHUZRGyMkXQEuQfQXnRZzpMuX9aRHXoH9nD-gWOmSKMy9p7rIEZrDp-yWkHE/exec';
  const CACHE_KEY = 'arka_projetos_cache_v7';
const BIO_KEY = 'arka_bio_cred_v1';
const BIO_DISMISS_KEY = 'arka_bio_dismissed';
  const ESCOPOS_FIXOS_KEY = 'arka_escopos_fixos_v1';
  const ETAPAS = ['Em Elaboração', 'Pronto p/ Protocolo', 'Em Análise', 'Com Pendências', 'Aprovado / Concluído'];
  const ESCOPOS_BASE = [
    'Arquitetônico Legal',
    'Arquitetônico Executivo',
    'Estrutural',
    'Hidrossanitário Legal',
    'Hidrossanitário Executivo',
    'Elétrico'
  ];
  const PARCEIROS_KEY = 'arka_parceiros_v1';
  const PARCEIROS_BASE = ['Cliente Direto', 'Arq. Ana Braga'];
  let tituloManualAlterado = false;
  let projetoPendenteExclusaoId = '';
  let excluindoProjeto = false;
  let gerandoDocumento = false;

  let pinAtual = lerSessaoPin();
  let projetosGlobais = [];
  let proximoProtInternoServidor = '';
  let abaAtual = 'Ativos';
  let modoVisualizacao = 'cards';
  let hintProjetoId = '';
  let arquivoPendenteIA = null;
  let editandoId = '';
  let detalheProjetoIdAtual = '';
  let detalheAbaAtual = 'visao';
  let filtroDocsDetalheAtual = '';
  let salvandoManual = false;

  function lerSessaoPin() {
    try { return sessionStorage.getItem('arka_pin') || ''; } catch (e) { return ''; }
  }

  function salvarSessaoPin(val) {
    try {
      if (val) sessionStorage.setItem('arka_pin', val);
      else sessionStorage.removeItem('arka_pin');
    } catch (e) {}
  }

  function lerCredencialBio() {
    try {
      const credencial = JSON.parse(localStorage.getItem(BIO_KEY) || 'null');
      if (!credencial || typeof credencial.credId !== 'string' || typeof credencial.pinEnc !== 'string' || !credencial.pinEnc) return null;
      base64UrlParaBuffer(credencial.credId);
      return credencial;
    } catch (e) {
      return null;
    }
  }

  function salvarCredencialBio(credId, pin) {
    localStorage.setItem(BIO_KEY, JSON.stringify({ credId, pinEnc: btoa(pin) }));
  }

  function removerCredencialBio() {
    localStorage.removeItem(BIO_KEY);
  }

  function bufferParaBase64Url(buf) {
    const bytes = new Uint8Array(buf);
    let binario = '';
    bytes.forEach(byte => { binario += String.fromCharCode(byte); });
    return btoa(binario).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  function base64UrlParaBuffer(str) {
    const base64 = str.replace(/-/g, '+').replace(/_/g, '/');
    const binario = atob(base64 + '='.repeat((4 - base64.length % 4) % 4));
    const bytes = new Uint8Array(binario.length);
    for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
    return bytes.buffer;
  }

  async function suporteBiometria() {
    if (!isSecureContext || typeof PublicKeyCredential === 'undefined' ||
        typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function') return false;
    try {
      return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    } catch (e) {
      return false;
    }
  }

  async function atualizarUIBiometria() {
    const botao = document.getElementById('btnBiometria');
    const remover = document.getElementById('btnBioRemover');
    if (!botao || !remover) return;
    botao.style.display = 'none';
    remover.style.display = 'none';
    if (!await suporteBiometria()) return;
    if (lerCredencialBio()) {
      botao.style.display = 'flex';
      remover.style.display = 'block';
    }
  }

  async function ativarBiometria() {
    try {
      if (pinAtual.length !== 4 || !await suporteBiometria()) {
        mostrarToast('Não foi possível ativar o Face ID neste aparelho.');
        return;
      }
      const credential = await navigator.credentials.create({
        publicKey: {
          challenge: crypto.getRandomValues(new Uint8Array(32)),
          rp: { name: 'Arka Projetos', id: location.hostname },
          user: {
            id: crypto.getRandomValues(new Uint8Array(16)),
            name: 'usuario@arka-projetos',
            displayName: 'Arka Projetos'
          },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            userVerification: 'required'
          },
          timeout: 60000,
          attestation: 'none'
        }
      });
      if (!credential) {
        throw new Error('Não foi possível configurar a biometria neste aparelho.');
      }
      salvarCredencialBio(bufferParaBase64Url(credential.rawId), pinAtual);
      document.getElementById('bioPrompt').style.display = 'none';
      await atualizarUIBiometria();
      mostrarToast('Face ID ativado neste aparelho!');
    } catch (err) {
      if (err && (err.name === 'NotAllowedError' || err.name === 'AbortError')) return;
      mostrarToast('Não foi possível ativar o Face ID: ' + valorSeguro(err && err.message || err));
    }
  }

  async function desativarBiometria() {
    try {
      removerCredencialBio();
      await atualizarUIBiometria();
      mostrarToast('Face ID desativado neste aparelho.');
    } catch (err) {
      mostrarToast('Não foi possível desativar o Face ID: ' + valorSeguro(err && err.message || err));
    }
  }

  function dispensarConviteBiometria() {
    try { sessionStorage.setItem(BIO_DISMISS_KEY, '1'); } catch (e) {}
    document.getElementById('bioPrompt').style.display = 'none';
  }

  async function talvezMostrarConviteBiometria() {
    if (!await suporteBiometria() || lerCredencialBio()) return;
    try {
      if (sessionStorage.getItem(BIO_DISMISS_KEY)) return;
    } catch (e) {}
    document.getElementById('bioPrompt').style.display = 'flex';
  }

  async function entrarComBiometria() {
    const credencialSalva = lerCredencialBio();
    if (!credencialSalva) {
      await atualizarUIBiometria();
      return;
    }
    const erro = document.getElementById('pinErro');
    erro.textContent = '';
    try {
      const credential = await navigator.credentials.get({
        publicKey: {
          challenge: crypto.getRandomValues(new Uint8Array(32)),
          allowCredentials: [{
            type: 'public-key',
            id: base64UrlParaBuffer(credencialSalva.credId)
          }],
          userVerification: 'required',
          timeout: 60000
        }
      });
      if (!credential) return;
      const pin = atob(credencialSalva.pinEnc);
      const res = await fetch(`${API_URL}?pin=${encodeURIComponent(pin)}&_t=${Date.now()}`, { cache: 'no-store' });
      const data = await res.json();
      if (!data || !data.ok || data.authErro) {
        removerCredencialBio();
        await atualizarUIBiometria();
        erro.textContent = 'PIN alterado. Digite o PIN novamente.';
        document.getElementById('pinInput').focus();
        return;
      }
      pinAtual = pin;
      salvarSessaoPin(pinAtual);
      exibirAppAposPin(data);
    } catch (err) {
      if (err && (err.name === 'NotAllowedError' || err.name === 'AbortError')) return;
      erro.textContent = 'Falha ao entrar com biometria: ' + valorSeguro(err && err.message || err);
    }
  }

  function normalizarPastaDrive(valor) {
    const pasta = valorSeguro(valor);
    if (!pasta) return '';

    try {
      const url = new URL(pasta);
      const idPasta = url.pathname.match(/\/folders\/([^/]+)/i);
      const idQuery = url.searchParams.get('id');
      if (idPasta) return 'drive-id:' + idPasta[1];
      if (idQuery) return 'drive-id:' + idQuery;
      return (url.origin + url.pathname).replace(/\/+$/, '').toLowerCase();
    } catch (e) {
      const semQuery = pasta.split(/[?#]/)[0].replace(/\/+$/, '');
      const idPasta = semQuery.match(/\/folders\/([^/]+)/i);
      if (idPasta) return 'drive-id:' + idPasta[1];
      return semQuery.toLowerCase();
    }
  }

  function valorSeguro(valor) {
    if (valor === null || valor === undefined) return '';
    const texto = String(valor).trim();
    return texto.toLowerCase() === 'undefined' || texto.toLowerCase() === 'null' ? '' : texto;
  }

  function normalizarIdentificador(valor) {
    return valorSeguro(valor).normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
  }

  function sanitizarItemHistorico(item) {
    const origem = item && typeof item === 'object' ? item : {};
    return {
      dataHora: valorSeguro(origem.dataHora),
      tipoDoc: valorSeguro(origem.tipoDoc),
      subpasta: valorSeguro(origem.subpasta),
      protocolo: valorSeguro(origem.protocolo),
      resumo: valorSeguro(origem.resumo),
      link: valorSeguro(origem.link),
      refFinanceiro: valorSeguro(origem.refFinanceiro)
    };
  }

  function normalizarLinkDocumento(valor) {
    const link = valorSeguro(valor);
    if (!link) return '';
    try {
      const url = new URL(link);
      const idMatch = url.pathname.match(/\/(?:file\/)?d\/([\w-]+)/i);
      const id = idMatch ? idMatch[1] : url.searchParams.get('id');
      if (id) return 'drive-file:' + id;
      url.hash = '';
      url.searchParams.sort();
      return (url.origin + url.pathname + url.search).replace(/\/+$/, '');
    } catch (e) {
      return link.split('#')[0].trim();
    }
  }

  function chaveHistorico(item) {
    const h = sanitizarItemHistorico(item);
    const normalizar = valor => valorSeguro(valor).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
    return [normalizar(h.dataHora), normalizar(h.tipoDoc), normalizarLinkDocumento(h.link), normalizar(h.resumo)].join('|');
  }

  function deduplicarHistorico(lista) {
    const vistos = new Set();
    return (Array.isArray(lista) ? lista : []).map(sanitizarItemHistorico).filter(item => {
      const chave = chaveHistorico(item);
      if (vistos.has(chave)) return false;
      vistos.add(chave);
      return true;
    });
  }

  function sanitizarProjeto(projeto) {
    const limpo = {};
    Object.entries(projeto && typeof projeto === 'object' ? projeto : {}).forEach(([chave, valor]) => {
      limpo[chave] = typeof valor === 'string' ? valorSeguro(valor) : valor;
    });
    limpo.cliente = valorSeguro(limpo.contratante || limpo.cliente);
    limpo.contratante = valorSeguro(limpo.contratante || limpo.cliente);
    limpo.tipoEmpreendimento = valorSeguro(limpo.tipoEmpreendimento || limpo.empreendimento);
    limpo.empreendimento = limpo.tipoEmpreendimento;
    limpo.contatoResponsavel = valorSeguro(limpo.contatoResponsavel || limpo.responsavel);
    limpo.responsavel = limpo.contatoResponsavel;
    limpo.tituloCard = valorSeguro(limpo.tituloCard || limpo.titulo);
    limpo.titulo = limpo.tituloCard;
    limpo.disciplinas = valorSeguro(limpo.disciplinas || limpo.escopo);
    limpo.escopo = limpo.disciplinas;
    const tipoPessoa = valorSeguro(limpo.tipoPessoa).toUpperCase();
    limpo.tipoPessoa = tipoPessoa === 'PJ' || tipoPessoa === 'PF' ? tipoPessoa : '';
    limpo.historico = deduplicarHistorico(limpo.historico);
    return limpo;
  }

  const CAMPOS_FORMULARIO_NOVOS = [
    'tipoPessoa', 'contratante', 'cpf', 'razaoSocial', 'cnpj', 'representanteLegal',
    'cpfRepresentante', 'tipoEmpreendimento', 'contatoResponsavel', 'parceiro', 'areaConstruida',
    'resumo', 'tituloCard', 'disciplinas', 'docContrato', 'docProcuracao', 'updatedAt'
  ];

  function mesclarRespostaComCache(listaServidor) {
    const cache = lerCache();
    const locais = Array.isArray(cache && cache.projetos) ? cache.projetos.map(sanitizarProjeto) : [];
    const porChave = new Map();
    locais.forEach(local => [
      local.id ? 'id:' + local.id : '',
      normalizarPastaDrive(local.pastaDrive),
      local.protocoloInterno ? 'protocolo:' + normalizarIdentificador(local.protocoloInterno) : ''
    ].filter(Boolean).forEach(chave => porChave.set(chave, local)));

    const projetosServidor = Array.isArray(listaServidor) ? listaServidor : [];
    return projetosServidor.map(item => {
      const servidor = sanitizarProjeto(item);
      const chaves = [
        servidor.id ? 'id:' + servidor.id : '',
        normalizarPastaDrive(servidor.pastaDrive),
        servidor.protocoloInterno ? 'protocolo:' + normalizarIdentificador(servidor.protocoloInterno) : ''
      ].filter(Boolean);
      const local = chaves.map(chave => porChave.get(chave)).find(Boolean);
      if (!local) return servidor;
      const localMaisNovo = obterDataAtualizacao(local) > obterDataAtualizacao(servidor);
      CAMPOS_FORMULARIO_NOVOS.forEach(campo => {
        const localTemCampo = Object.prototype.hasOwnProperty.call(local, campo) && local[campo] !== null && local[campo] !== undefined;
        if (localTemCampo && (localMaisNovo || !valorSeguro(servidor[campo]))) servidor[campo] = local[campo];
      });
      servidor.historico = [
        ...(Array.isArray(servidor.historico) ? servidor.historico : []),
        ...(Array.isArray(local.historico) ? local.historico : [])
      ];
      return sanitizarProjeto(servidor);
    });
  }

  function obterDataAtualizacao(projeto) {
    const campos = ['atualizadoEm', 'updatedAt', 'dataAtualizacao', 'ultimaAtualizacao', 'modifiedTime'];
    for (const campo of campos) {
      const valor = projeto[campo];
      if (!valor) continue;
      const br = String(valor).match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?$/);
      if (br) return new Date(+br[3], +br[2] - 1, +br[1], +(br[4] || 0), +(br[5] || 0), +(br[6] || 0)).getTime();
      const data = new Date(valor);
      if (!isNaN(data.getTime())) return data.getTime();
    }
    return 0;
  }

  function formatarDataSync(projeto) {
    const valor = projeto.atualizadoEm || projeto.updatedAt || projeto.dataAtualizacao || projeto.ultimaAtualizacao;
    if (!valor) return '';
    const texto = String(valor).trim();
    if (/^\d{2}\/\d{2}\/\d{4}(?:\s+.*)?$/.test(texto)) return texto;
    const data = new Date(valor);
    if (isNaN(data.getTime())) return '';
    return data.toLocaleString('pt-BR', {
      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });
  }

  function pontuarCompletudeProjeto(projeto) {
    return Object.entries(projeto).reduce((total, [chave, valor]) => {
      if (chave === 'historico' || valor === null || valor === undefined || valor === '') return total;
      if (Array.isArray(valor) && !valor.length) return total;
      return total + 1;
    }, 0);
  }

  function deduplicarProjetos(lista) {
    const itens = Array.isArray(lista) ? lista.filter(p => p && typeof p === 'object' && !Array.isArray(p)).map(sanitizarProjeto) : [];
    const pais = itens.map((_, indice) => indice);
    const encontrar = indice => pais[indice] === indice ? indice : (pais[indice] = encontrar(pais[indice]));
    const unir = (a, b) => {
      const raizA = encontrar(a);
      const raizB = encontrar(b);
      if (raizA !== raizB) pais[raizB] = raizA;
    };
    const vistos = new Map();

    itens.forEach((projeto, indice) => {
      const pastaNormalizada = normalizarPastaDrive(projeto.pastaDrive);
      const chaves = [
        projeto.id ? 'id:' + String(projeto.id).trim() : '',
        pastaNormalizada,
        !pastaNormalizada && projeto.protocoloInterno ? 'protocolo:' + normalizarIdentificador(projeto.protocoloInterno) : ''
      ].filter(Boolean);
      chaves.forEach(chave => {
        if (vistos.has(chave)) unir(indice, vistos.get(chave));
        else vistos.set(chave, indice);
      });
    });

    const grupos = new Map();
    itens.forEach((projeto, indice) => {
      const raiz = encontrar(indice);
      if (!grupos.has(raiz)) grupos.set(raiz, []);
      grupos.get(raiz).push(projeto);
    });

    return Array.from(grupos.values()).map(grupo => {
      const ordenados = grupo.slice().sort((a, b) => {
        const dataA = obterDataAtualizacao(a);
        const dataB = obterDataAtualizacao(b);
        if (dataA && dataB && dataA !== dataB) return dataB - dataA;
        if (dataA !== dataB) return dataB - dataA;
        return pontuarCompletudeProjeto(b) - pontuarCompletudeProjeto(a);
      });
      const consolidado = {};
      ordenados.forEach(projeto => {
        Object.entries(projeto).forEach(([chave, valor]) => {
          const vazio = valor === null || valor === undefined || valor === '' || (Array.isArray(valor) && !valor.length);
          const atualVazio = consolidado[chave] === null || consolidado[chave] === undefined || consolidado[chave] === '' || (Array.isArray(consolidado[chave]) && !consolidado[chave].length);
          if (atualVazio && !vazio && chave !== 'historico') consolidado[chave] = valor;
        });
      });

      const idReal = ordenados.find(p => p.id && !/^temp-/i.test(String(p.id)));
      if (idReal) consolidado.id = idReal.id;
      const historico = deduplicarHistorico(ordenados.reduce((itens, projeto) =>
        itens.concat(Array.isArray(projeto.historico) ? projeto.historico : []), []));
      if (historico.length) consolidado.historico = historico;
      return consolidado;
    });
  }

  function salvarCache() {
    projetosGlobais = deduplicarProjetos(projetosGlobais);
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ projetos: projetosGlobais, proximo: proximoProtInternoServidor })); } catch (e) {}
  }

  function lerCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const cache = JSON.parse(raw);
      if (cache && Array.isArray(cache.projetos)) {
        cache.projetos = cache.projetos.map(sanitizarProjeto);
      }
      return cache;
    } catch (e) { return null; }
  }

  function obterEscoposFixos() {
    try {
      const extras = JSON.parse(localStorage.getItem(ESCOPOS_FIXOS_KEY) || '[]');
      const todos = [...ESCOPOS_BASE];
      (Array.isArray(extras) ? extras : []).forEach(item => {
        const limpo = String(item || '').trim();
        if (limpo && !todos.includes(limpo)) todos.push(limpo);
      });
      return todos;
    } catch (e) {
      return [...ESCOPOS_BASE];
    }
  }

  function salvarEscopoFixo(novoEscopo) {
    const limpo = String(novoEscopo || '').trim();
    if (!limpo) return;
    try {
      const extras = JSON.parse(localStorage.getItem(ESCOPOS_FIXOS_KEY) || '[]');
      if (!ESCOPOS_BASE.includes(limpo) && !extras.includes(limpo)) {
        extras.push(limpo);
        localStorage.setItem(ESCOPOS_FIXOS_KEY, JSON.stringify(extras));
      }
    } catch (e) {}
  }

  function escaparHtml(valor) {
    return valorSeguro(valor).replace(/[&<>"']/g, caractere => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[caractere]));
  }

  function escaparHref(valor) {
    const link = valorSeguro(valor);
    if (!link) return '#';
    try {
      const protocolo = new URL(link, window.location.href).protocol;
      if (protocolo !== 'http:' && protocolo !== 'https:') return '#';
    } catch (e) {
      return '#';
    }
    return escaparHtml(link);
  }

  function atualizarCamposPessoa(prefixo) {
    const tipoPessoa = document.getElementById(prefixo + 'TipoPessoa').value;
    document.getElementById(prefixo + 'CamposPF').style.display = tipoPessoa === 'PF' ? 'grid' : 'none';
    document.getElementById(prefixo + 'CamposPJ').style.display = tipoPessoa === 'PJ' ? 'grid' : 'none';
  }

  function preencherCamposPessoa(prefixo, projeto) {
    const tipoPessoa = valorSeguro(projeto && projeto.tipoPessoa).toUpperCase() === 'PJ' ? 'PJ' : 'PF';
    document.getElementById(prefixo + 'TipoPessoa').value = tipoPessoa;
    document.getElementById(prefixo + 'CpfPF').value = valorSeguro(projeto && projeto.cpf);
    document.getElementById(prefixo + 'RazaoSocial').value = valorSeguro(projeto && projeto.razaoSocial);
    document.getElementById(prefixo + 'Cnpj').value = valorSeguro(projeto && projeto.cnpj);
    document.getElementById(prefixo + 'RepresentanteLegal').value = valorSeguro(projeto && projeto.representanteLegal);
    document.getElementById(prefixo + 'CpfRepresentante').value = valorSeguro(projeto && projeto.cpfRepresentante);
    atualizarCamposPessoa(prefixo);
  }

  function lerCamposPessoa(prefixo) {
    const tipoPessoa = document.getElementById(prefixo + 'TipoPessoa').value;
    return {
      tipoPessoa,
      cpf: document.getElementById(prefixo + 'CpfPF').value.trim(),
      razaoSocial: document.getElementById(prefixo + 'RazaoSocial').value.trim(),
      cnpj: document.getElementById(prefixo + 'Cnpj').value.trim(),
      representanteLegal: document.getElementById(prefixo + 'RepresentanteLegal').value.trim(),
      cpfRepresentante: document.getElementById(prefixo + 'CpfRepresentante').value.trim()
    };
  }

  function popularEscopos(prefixo, valorAtual) {
    const opcoes = obterEscoposFixos();
    const tokens = String(valorAtual || '').split(/\s*\+\s*|\s*,\s*/).map(item => item.trim()).filter(Boolean);
    const conhecidas = opcoes.map(item => item.toLowerCase());
    const selecionados = tokens.filter(item => conhecidas.includes(item.toLowerCase()));
    const outros = tokens.filter(item => !conhecidas.includes(item.toLowerCase()));
    const outrosCheck = document.getElementById(prefixo + 'EscopoOutroCheck');
    const outrosInput = document.getElementById(prefixo + 'EscopoOutro');

    document.getElementById(prefixo + 'EscopoOpcoes').innerHTML = opcoes.map(opcao => {
      const marcado = selecionados.some(item => item.toLowerCase() === opcao.toLowerCase());
      return `<label class="escopo-opcao"><input type="checkbox" value="${escaparHtml(opcao)}" ${marcado ? 'checked' : ''} onchange="atualizarResumoEscopos('${prefixo}')"><span>${escaparHtml(opcao)}</span></label>`;
    }).join('');
    outrosCheck.checked = outros.length > 0;
    outrosInput.value = outros.join(' + ');
    document.getElementById(prefixo + 'EscopoOutrosWrap').style.display = outros.length ? 'flex' : 'none';
    atualizarResumoEscopos(prefixo);
  }

  function alternarEscopos(prefixo) {
    const dropdown = document.getElementById(prefixo + 'EscopoDropdown');
    const abrir = !dropdown.classList.contains('open');
    document.querySelectorAll('.escopo-dropdown.open').forEach(item => item.classList.remove('open'));
    if (abrir) dropdown.classList.add('open');
  }

  function fecharEscoposAoClicarFora(event) {
    const alvo = event.target instanceof Element ? event.target : event.target.parentElement;
    if (alvo && alvo.closest('.campo-escopos')) return;
    document.querySelectorAll('.escopo-dropdown.open').forEach(item => item.classList.remove('open'));
  }

  function aoSelecionarOutroEscopo(prefixo) {
    const check = document.getElementById(prefixo + 'EscopoOutroCheck');
    document.getElementById(prefixo + 'EscopoOutrosWrap').style.display = check.checked ? 'flex' : 'none';
    if (check.checked) document.getElementById(prefixo + 'EscopoOutro').focus();
    atualizarResumoEscopos(prefixo);
  }

  function lerEscopoForm(prefixo) {
    const selecionados = Array.from(document.querySelectorAll(`#${prefixo}EscopoOpcoes input:checked`)).map(input => input.value);
    const outro = document.getElementById(prefixo + 'EscopoOutroCheck').checked
      ? document.getElementById(prefixo + 'EscopoOutro').value.trim()
      : '';
    if (outro) selecionados.push(outro);
    return selecionados.join(' + ');
  }

  function atualizarResumoEscopos(prefixo) {
    const resumo = lerEscopoForm(prefixo);
    const trigger = document.getElementById(prefixo + 'EscopoTrigger');
    if (trigger) trigger.textContent = resumo || 'Selecione disciplinas';
  }

  function fixarEscopo(prefixo) {
    const val = document.getElementById(prefixo + 'EscopoOutro').value.trim();
    if (!val) return mostrarToast('Digite o nome da disciplina para fixar.');
    const selecionados = lerEscopoForm(prefixo).split(/\s*\+\s*/).filter(item => item && item !== val);
    salvarEscopoFixo(val);
    popularEscopos(prefixo, [...selecionados, val].join(' + '));
    document.getElementById(prefixo + 'EscopoOutroCheck').checked = false;
    document.getElementById(prefixo + 'EscopoOutrosWrap').style.display = 'none';
    atualizarResumoEscopos(prefixo);
    mostrarToast('Disciplina adicionada à lista!');
  }

  function obterParceiros() {
    try {
      const salvos = JSON.parse(localStorage.getItem(PARCEIROS_KEY) || '[]');
      const dosProjetos = projetosGlobais.map(projeto => projeto.parceiro || '');
      return [...new Set([...PARCEIROS_BASE, ...(Array.isArray(salvos) ? salvos : []), ...dosProjetos].map(item => String(item || '').trim()).filter(Boolean))];
    } catch (e) {
      return [...PARCEIROS_BASE];
    }
  }

  function atualizarListaParceiros() {
    const parceiros = obterParceiros();
    const datalist = document.getElementById('parceirosLista');
    const filtro = document.getElementById('filtroParceiro');
    if (datalist) datalist.innerHTML = parceiros.map(item => `<option value="${escaparHtml(item)}"></option>`).join('');
    if (filtro) {
      const atual = filtro.value || 'Todos';
      filtro.innerHTML = '<option value="Todos">Todos Parceiros</option>' + parceiros.map(item => `<option value="${escaparHtml(item)}">${escaparHtml(item)}</option>`).join('');
      filtro.value = parceiros.includes(atual) ? atual : 'Todos';
    }
  }

  function fixarParceiro(prefixo) {
    const input = document.getElementById(prefixo + 'Parceiro');
    const parceiro = input.value.trim();
    if (!parceiro) return mostrarToast('Digite o nome do parceiro para fixar.');
    try {
      const parceiros = obterParceiros();
      if (!parceiros.some(item => item.toLowerCase() === parceiro.toLowerCase())) {
        parceiros.push(parceiro);
        localStorage.setItem(PARCEIROS_KEY, JSON.stringify(parceiros));
      }
      atualizarListaParceiros();
      mostrarToast('Parceiro adicionado à lista!');
    } catch (e) {
      mostrarToast('Não foi possível salvar o parceiro neste dispositivo.');
    }
  }

  function aoTrocarEmpreendimento(prefixo) {
    const outro = document.getElementById(prefixo + 'Empreendimento').value === 'Outro';
    document.getElementById(prefixo + 'EmpreendimentoOutro').style.display = outro ? 'block' : 'none';
    atualizarTituloAutomatico(prefixo);
  }

  function lerEmpreendimento(prefixo) {
    const select = document.getElementById(prefixo + 'Empreendimento');
    return select.value === 'Outro' ? document.getElementById(prefixo + 'EmpreendimentoOutro').value.trim() : select.value;
  }

  function preencherEmpreendimento(prefixo, valor) {
    const select = document.getElementById(prefixo + 'Empreendimento');
    const outro = document.getElementById(prefixo + 'EmpreendimentoOutro');
    const tipos = Array.from(select.options).map(option => option.value);
    if (!valor) {
      select.value = '';
      outro.value = '';
      outro.style.display = 'none';
    } else if (tipos.includes(valor)) {
      select.value = valor;
      outro.value = '';
      outro.style.display = valor === 'Outro' ? 'block' : 'none';
    } else {
      select.value = 'Outro';
      outro.value = valor;
      outro.style.display = 'block';
    }
  }

  function gerarTituloProjeto(projeto) {
    const limparProtocoloInicial = valor => valorSeguro(valor).replace(/^(?:\d{6}\s*-?\s*)+/i, '').trim();
    const empreendimento = limparProtocoloInicial(projeto.tipoEmpreendimento || projeto.empreendimento).toUpperCase();
    const protocoloRaw = valorSeguro(projeto.protocoloInterno);
    const protocoloMatch = protocoloRaw.match(/^\d{6}/);
    const protocolo = protocoloMatch ? protocoloMatch[0] : protocoloRaw;
    const partes = [protocolo, empreendimento].filter(Boolean);
    const identificacao = partes.join(' ');
    const responsavel = limparProtocoloInicial(projeto.contatoResponsavel || projeto.responsavel || projeto.contratante || projeto.cliente);
    return [identificacao, responsavel].filter(Boolean).join(identificacao && responsavel ? ' - ' : '') || limparProtocoloInicial(projeto.codigoPasta);
  }

  function cidadePadraoPorOrgao(orgao) {
    const chave = valorSeguro(orgao).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const cidades = {
      florianopolis: 'Florianópolis/SC',
      palhoca: 'Palhoça/SC',
      'sao jose': 'São José/SC',
      biguacu: 'Biguaçu/SC',
      outro: ''
    };
    return cidades[chave] || '';
  }

  function argumentoJsSeguro(valor) {
    return JSON.stringify(String(valor)).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function marcarTituloManualAlterado() {
    tituloManualAlterado = true;
  }

  function atualizarTituloAutomatico(prefixo) {
    if (prefixo !== 'm' || tituloManualAlterado) return;
    document.getElementById('mTitulo').value = gerarTituloProjeto({
      protocoloInterno: document.getElementById('mProtInterno').value,
      tipoEmpreendimento: lerEmpreendimento('m'),
      contatoResponsavel: document.getElementById('mResponsavel').value,
      contratante: document.getElementById('mCliente').value,
      codigoPasta: document.getElementById('mCodigoPasta').value
    });
  }

  function obterTituloProjeto(projeto) {
    if (projeto.titulo) return projeto.titulo;
    if (projeto.empreendimento) return gerarTituloProjeto(projeto);
    return projeto.cliente || projeto.codigoPasta || 'Projeto sem título';
  }

  function montarUrlWhatsApp(contato) {
    let digitos = String(contato || '').replace(/\D/g, '');
    if (!digitos) return '';
    if (digitos.length <= 11 && !digitos.startsWith('55')) {
      digitos = '55' + digitos;
    }
    return 'https://wa.me/' + digitos;
  }

  function atualizarLinkWhatsModal() {
    const url = montarUrlWhatsApp(document.getElementById('mContato').value);
    const link = document.getElementById('mWhatsLink');
    link.href = url || '#';
  }

  function validarCliqueWhats(inputId) {
    const url = montarUrlWhatsApp(document.getElementById(inputId).value);
    if (!url) {
      mostrarToast('Informe um número de contato com DDD.');
      return false;
    }
    return true;
  }

  function formatarResumoEnderecoObj(p) {
    const rua = valorSeguro(p.endereco);
    const numRaw = valorSeguro(p.numero);
    const bairro = valorSeguro(p.bairro);
    const cidade = valorSeguro(p.cidade);
    const cep = valorSeguro(p.cep);

    let ruaComNum = rua;
    if (rua && numRaw) {
      const isSn = numRaw.toLowerCase() === 's/n' || numRaw.toLowerCase() === 'sn';
      ruaComNum = isSn ? `${rua}, s/n` : `${rua}, nº ${numRaw}`;
    } else if (!rua && numRaw) {
      ruaComNum = numRaw.toLowerCase() === 's/n' ? 's/n' : `nº ${numRaw}`;
    }

    const partes = [ruaComNum, bairro, cidade].filter(Boolean);
    let texto = partes.join(' - ');
    if (texto && cep) texto += ` ${cep}`;
    else if (!texto && cep) texto = cep;
    return texto;
  }

  function atualizarResumoEndereco(prefixo) {
    const obj = {
      endereco: document.getElementById(prefixo + 'Endereco').value,
      numero: document.getElementById(prefixo + 'Numero').value,
      bairro: document.getElementById(prefixo + 'Bairro').value,
      cidade: document.getElementById(prefixo + 'Cidade').value,
      cep: document.getElementById(prefixo + 'Cep').value
    };
    const texto = formatarResumoEnderecoObj(obj);
    document.getElementById(prefixo + 'EnderecoResumo').textContent = texto || '-';
    const linkMaps = document.getElementById(prefixo + 'MapsLink');
    linkMaps.href = texto
      ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(texto)
      : '#';
  }

  function copiarResumoEndereco(prefixo) {
    const texto = document.getElementById(prefixo + 'EnderecoResumo').textContent;
    if (!texto || texto === '-') return mostrarToast('Preencha o endereço para copiar.');
    copiarTexto(texto, 'Endereço copiado!');
  }

  function mostrarToast(msg) {
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(mostrarToast._timer);
    mostrarToast._timer = setTimeout(() => t.classList.remove('show'), 2600);
  }

  function isBombeirosItem(p) {
    const txt = (String(p.orgao || '') + ' ' + String(p.escopo || '') + ' ' + String(p.categoria || '')).toLowerCase();
    return txt.includes('cbmsc') || txt.includes('bombeiro') || txt.includes('ppci') || txt.includes('rpci') || txt.includes('e-sci');
  }

  function calcularProximoProtocoloLocal() {
    if (proximoProtInternoServidor) return proximoProtInternoServidor;
    const agora = new Date();
    const yy = String(agora.getFullYear()).slice(-2);
    const mm = String(agora.getMonth() + 1).padStart(2, '0');
    const prefixo = yy + mm;
    let maxSeq = 0;
    projetosGlobais.forEach(p => {
      const m = (String(p.protocoloInterno || '') + ' ' + String(p.codigoPasta || '')).match(new RegExp('\\b' + prefixo + '(\\d{2})\\b'));
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxSeq) maxSeq = n;
      }
    });
    return prefixo + String(maxSeq + 1).padStart(2, '0');
  }

  function parseNumBR(val) {
    if (val === undefined || val === null) return NaN;
    let limpo = String(val).replace(/[^\d,.-]/g, '');
    if (limpo.indexOf(',') >= 0) {
      limpo = limpo.replace(/\./g, '').replace(',', '.');
    } else if ((limpo.match(/\./g) || []).length > 1 || /^-?\d{1,3}(\.\d{3})+$/.test(limpo)) {
      limpo = limpo.replace(/\./g, '');
    }
    return parseFloat(limpo);
  }

  function fmtNum(n) {
    if (isNaN(n) || !isFinite(n)) return '-';
    return n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' m²';
  }

  function recalcularIndices(prefixo) {
    const area = parseNumBR(document.getElementById(prefixo + 'Area').value);
    const toPct = parseNumBR(document.getElementById(prefixo + 'TO').value);
    const ca = parseNumBR(document.getElementById(prefixo + 'CA').value);

    const toMax = (!isNaN(area) && !isNaN(toPct)) ? (area * (toPct / 100)) : NaN;
    const caMax = (!isNaN(area) && !isNaN(ca)) ? (area * ca) : NaN;

    document.getElementById(prefixo + 'TOMaxCalc').textContent = fmtNum(toMax);
    document.getElementById(prefixo + 'CAMaxCalc').textContent = fmtNum(caMax);
  }

  function exibirAppAposPin(data, origemServidor = true) {
    const lista = Array.isArray(data) ? data : (data && data.projetos ? data.projetos : []);
    if (data && data.proximoProtocoloInterno) {
      proximoProtInternoServidor = data.proximoProtocoloInterno;
    }
    const projetosSanitizados = lista.filter(p => p && !isBombeirosItem(p)).map(sanitizarProjeto);
    projetosGlobais = deduplicarProjetos(projetosSanitizados);
    salvarCache();
    document.getElementById('pinScreen').style.display = 'none';
    document.getElementById('appContent').style.display = 'block';
    document.getElementById('loading').style.display = 'none';
    renderizar();
    if (origemServidor) talvezMostrarConviteBiometria();
    if (detalheProjetoIdAtual && document.getElementById('modalDetalhe').classList.contains('open')) {
      abrirDetalheProjeto(detalheProjetoIdAtual);
    }
  }

  function verificarPinAuto() {
    const input = document.getElementById('pinInput');
    input.value = input.value.replace(/\D/g, '').slice(0, 4);
    document.getElementById('pinErro').textContent = '';
    if (input.value.length === 4) validarPin();
  }

  async function validarPin() {
    const input = document.getElementById('pinInput');
    const pinDigitado = input.value.trim();
    if (pinDigitado.length < 4) return;

    const btn = document.querySelector('.pin-btn');
    btn.disabled = true;
    btn.textContent = 'Verificando...';
    document.getElementById('pinErro').textContent = '';

    try {
      const res = await fetch(`${API_URL}?pin=${encodeURIComponent(pinDigitado)}&_t=${Date.now()}`, { cache: 'no-store' });
      const data = await res.json();
      if (!data || !data.ok) {
        document.getElementById('pinErro').textContent = (data && data.erro) || 'PIN incorreto.';
        input.value = '';
        input.focus();
        return;
      }
      pinAtual = pinDigitado;
      salvarSessaoPin(pinAtual);
      exibirAppAposPin(data);
    } catch (err) {
      console.error('Falha ao validar PIN ou processar resposta do servidor:', err);
      document.getElementById('pinErro').textContent = 'Falha ao carregar: ' + valorSeguro(err && err.message || err);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Entrar';
    }
  }

  async function postAPI(payload) {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...payload, pin: pinAtual })
    });
    const data = await res.json();
    if (data && data.authErro) {
      salvarSessaoPin('');
      location.reload();
      throw new Error('Sessão expirada.');
    }
    return data;
  }

  async function carregar(silencioso = false) {
    if (!silencioso && !projetosGlobais.length) {
      document.getElementById('loading').style.display = 'block';
    }
    try {
      const res = await fetch(`${API_URL}?pin=${encodeURIComponent(pinAtual)}&_t=${Date.now()}`, { cache: 'no-store' });
      const data = await res.json();
      if (data && data.authErro) {
        salvarSessaoPin('');
        pinAtual = '';
        document.getElementById('appContent').style.display = 'none';
        document.getElementById('pinScreen').style.display = 'flex';
        atualizarUIBiometria();
        document.getElementById('pinInput').focus();
        return;
      }
      if (!data || !data.ok) throw new Error((data && data.erro) || 'Falha ao carregar.');
      exibirAppAposPin(data);
    } catch (err) {
      document.getElementById('loading').style.display = 'none';
      if (!projetosGlobais.length) {
        document.getElementById('lista').innerHTML = `<div class="vazio">Erro ao carregar: ${err.message}</div>`;
      }
    }
  }

  function mudarAba(aba) {
    abaAtual = aba;
    const abas = [
      ['tabAtivos', 'Ativos'],
      ['tabElaboracao', 'Em Elaboração'],
      ['tabAnalise', 'Em Análise'],
      ['tabPendencias', 'Com Pendências'],
      ['tabConcluidos', 'Aprovado / Concluído']
    ];
    abas.forEach(([id, valor]) => {
      const ativo = aba === valor;
      const botao = document.getElementById(id);
      botao.classList.toggle('active', ativo);
      botao.setAttribute('aria-pressed', String(ativo));
    });
    renderizar();
  }

  function mudarModo(m) {
    if (m !== 'cards' && m !== 'kanban') return;
    modoVisualizacao = m;
    document.getElementById('btnViewCards').classList.toggle('active', m === 'cards');
    document.getElementById('btnViewKanban').classList.toggle('active', m === 'kanban');
    document.getElementById('btnViewCards').setAttribute('aria-pressed', String(m === 'cards'));
    document.getElementById('btnViewKanban').setAttribute('aria-pressed', String(m === 'kanban'));
    renderizar();
  }

  function copiarTexto(txt, msg) {
    if (!txt) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).catch(() => {});
    }
    mostrarToast(msg || ('Copiado: ' + txt));
  }

  function obterArquivosReaisProjeto(projeto) {
    const tiposIgnorados = new Set(['atualizacao manual', 'cadastro', 'mudanca de etapa', 'erro ia', 'ignorado']);
    const normalizar = valor => valorSeguro(valor).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
    const vistos = new Set();
    return (Array.isArray(projeto && projeto.historico) ? projeto.historico : []).filter(item => {
      const link = valorSeguro(item && item.link);
      if (!link) return false;
      const tipo = normalizar(item.tipoDoc);
      if (tiposIgnorados.has(tipo) || tipo.startsWith('ignorado ')) return false;
      let url;
      try { url = new URL(link); } catch (e) { return false; }
      if (/\/folders\//i.test(url.pathname)) return false;
      const chave = normalizarLinkDocumento(link);
      if (!chave || vistos.has(chave)) return false;
      vistos.add(chave);
      return true;
    });
  }

  function copiarProtocoloProjeto(id) {
    const projeto = projetosGlobais.find(item => item.id === id);
    if (projeto) copiarTexto(projeto.protocolo || projeto.protocoloInterno || '');
  }

  function copiarEnderecoProjeto(id) {
    const projeto = projetosGlobais.find(item => item.id === id);
    if (projeto) copiarTexto(formatarResumoEnderecoObj(projeto), 'Endereço copiado!');
  }

  function copiarResumoWhatsApp(id) {
    const p = projetosGlobais.find(x => x.id === id);
    if (!p) return;
    const endResumo = formatarResumoEnderecoObj(p);
    const linhas = [
      `*Arka Engenharia — ${obterTituloProjeto(p)}*`,
      p.protocoloInterno ? `Prot. Interno: ${p.protocoloInterno}` : '',
      p.responsavel ? `Responsável: ${p.responsavel}` : '',
      p.art ? `ART: ${p.art}` : '',
      `Município: ${p.orgao}${p.escopo ? ' | ' + p.escopo : ''}`,
      `Etapa: ${p.status}`,
      p.protocolo ? `Protocolo Prefeitura: ${p.protocolo}` : '',
      endResumo ? `Endereço: ${endResumo}` : '',
      p.prazo ? `Prazo: ${p.prazo}` : '',
      p.resumo ? `Atualização: ${p.resumo}` : ''
    ].filter(Boolean);
    copiarTexto(linhas.join('\n'), 'Resumo copiado para o WhatsApp!');
  }

  function prazoProximoOuVencido(prazoStr) {
    if (!prazoStr) return false;
    const partes = prazoStr.split('/');
    if (partes.length !== 3) return false;
    const d = new Date(parseInt(partes[2], 10), parseInt(partes[1], 10) - 1, parseInt(partes[0], 10));
    if (isNaN(d.getTime())) return false;
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);
    return ((d - hoje) / (1000 * 60 * 60 * 24)) <= 5;
  }

  function classeVisualStatus(status) {
    if (status === 'Com Pendências') return { card: 'st-pendencias', badge: 'b-pendencias' };
    if (status === 'Em Análise') return { card: 'st-analise', badge: 'b-analise' };
    if (status === 'Pronto p/ Protocolo') return { card: 'st-pronto', badge: 'b-pronto' };
    if (status === 'Aprovado / Concluído') return { card: 'st-concluido', badge: 'b-concluido' };
    return { card: 'st-elaboracao', badge: 'b-elaboracao' };
  }

  function iconeTipoEmpreendimento(tipo) {
    const texto = valorSeguro(tipo).toLowerCase();
    if (texto.includes('comercial') || texto.includes('multifamiliar')) {
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 21V5l8-2v18M12 9h8v12M8 7v1M8 11v1M8 15v1M16 13v1M16 17v1M2 21h20"/></svg>';
    }
    if (texto.includes('reforma')) {
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 7 3-3a4 4 0 0 1 0 6l-9 9a3 3 0 0 1-4-4l9-9M5 19l-2 2M14 4l6 6"/></svg>';
    }
    if (texto.includes('studio') || texto.includes('kitnet')) {
      return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 21V5l8-2 8 2v16M2 21h20M8 8h2M14 8h2M8 12h2M14 12h2M10 21v-5h4v5"/></svg>';
    }
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 10 9-7 9 7M5 9v12h14V9M9 21v-7h6v7"/></svg>';
  }

  function renderStepperProjeto(status) {
    const etapaAtual = ETAPAS.indexOf(status);
    const cores = ['#64748B', '#0369A1', '#F38909', '#DC2626', '#15803D'];
    const segmentos = ETAPAS.map((etapa, indice) => {
      const classe = indice < etapaAtual ? ' done' : (indice === etapaAtual ? ' current' : '');
      const cor = indice <= etapaAtual ? ` style="background:${cores[indice]}"` : '';
      return `<span class="stepper-segment${classe}"${cor} title="${escaparHtml(etapa)}"></span>`;
    }).join('');
    return `<div class="project-stepper" aria-label="Etapa atual: ${escaparHtml(status)}"><div class="stepper">${segmentos}</div><div class="stepper-caption">${escaparHtml(status || 'Etapa não definida')}</div></div>`;
  }

  function renderBarraStatus() {
    const total = projetosGlobais.length;
    const cores = ['#64748B', '#0369A1', '#F38909', '#DC2626', '#15803D'];
    const segmentos = ETAPAS.map((etapa, indice) => {
      const quantidade = projetosGlobais.filter(p => p.status === etapa).length;
      const largura = total ? (quantidade / total) * 100 : 0;
      return `<span class="status-bar-segment" style="width:${largura}%;background:${cores[indice]}" title="${escaparHtml(etapa)}: ${quantidade}" aria-label="${escaparHtml(etapa)}: ${quantidade}"></span>`;
    }).join('');
    document.getElementById('statusBar').innerHTML = segmentos;
  }

  function renderizar() {
    atualizarListaParceiros();
    const orgao = document.getElementById('filtroOrgao').value;
    const parceiro = document.getElementById('filtroParceiro').value;
    const busca = document.getElementById('campoBusca').value.toLowerCase().trim();

    document.getElementById('kpiAtivos').textContent = projetosGlobais.filter(p => p.status !== 'Aprovado / Concluído').length;
    document.getElementById('kpiElaboracao').textContent = projetosGlobais.filter(p => p.status === 'Em Elaboração' || p.status === 'Pronto p/ Protocolo').length;
    document.getElementById('kpiPendencias').textContent = projetosGlobais.filter(p => p.status === 'Com Pendências').length;
    document.getElementById('kpiAnalise').textContent = projetosGlobais.filter(p => p.status === 'Em Análise').length;
    document.getElementById('kpiConcluidos').textContent = projetosGlobais.filter(p => p.status === 'Aprovado / Concluído').length;
    renderBarraStatus();

    const lista = projetosGlobais.filter(p => {
      if (orgao !== 'Todos' && p.orgao !== orgao) return false;
      if (parceiro !== 'Todos' && normalizarIdentificador(p.parceiro) !== normalizarIdentificador(parceiro)) return false;
      if (abaAtual === 'Ativos' && p.status === 'Aprovado / Concluído') return false;
      if (abaAtual === 'Em Elaboração' && p.status !== 'Em Elaboração' && p.status !== 'Pronto p/ Protocolo') return false;
      if (abaAtual !== 'Ativos' && abaAtual !== 'Em Elaboração' && p.status !== abaAtual) return false;
      if (busca) {
        const endTxt = formatarResumoEnderecoObj(p);
        const alvo = `${p.codigoPasta} ${p.titulo} ${p.protocoloInterno} ${p.responsavel} ${p.contato} ${p.art} ${p.cliente} ${p.empreendimento} ${p.parceiro} ${p.protocolo} ${p.escopo} ${endTxt} ${p.resumo} ${p.orgao} ${p.status}`.toLowerCase();
        if (!alvo.includes(busca)) return false;
      }
      return true;
    });

    const container = document.getElementById('lista');
    const resumoContagem = document.getElementById('resumoContagem');
    resumoContagem.textContent = `${lista.length} ${lista.length === 1 ? 'projeto encontrado' : 'projetos encontrados'}`;
    container.className = modoVisualizacao === 'kanban' ? 'kanban-board' : 'cards-grid';

    if (!lista.length) {
      container.innerHTML = `<div class="vazio">Nenhum projeto encontrado para este filtro.</div>`;
      return;
    }

    const icoFolder = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
    const icoDoc = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M12 18v-6M9 15h6"/></svg>';
    const icoWhats = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11.5a8.5 8.5 0 0 1-12.6 7.4L3 20l1.2-4.1A8.5 8.5 0 1 1 20 11.5Z"/><path d="M8 8.5c.5 2.4 2.3 4.2 4.7 4.8l1.2-1.2 2 1c-.2 1.2-1.2 1.8-2.4 1.8-3.5-.3-6.7-3.4-6.8-6.6 0-1.2.7-2.1 1.8-2.3l1 2z"/></svg>';

    const renderCard = p => {
      const vis = classeVisualStatus(p.status);
      const optionsStatus = ETAPAS.map(st =>
        `<option value="${escaparHtml(st)}" ${st === p.status ? 'selected' : ''}>${escaparHtml(st)}</option>`
      ).join('');

      const protoRef = p.protocolo || p.protocoloInterno || '';
      const idArgumento = argumentoJsSeguro(p.id);
      const chipProto = protoRef
        ? `<button type="button" class="chip-proto" onclick="event.stopPropagation(); copiarProtocoloProjeto(${idArgumento})" title="Toque para copiar">${escaparHtml(protoRef)}</button>`
        : `<span class="chip-meta">Sem protocolo</span>`;

      const urgente = p.status !== 'Aprovado / Concluído' && prazoProximoOuVencido(p.prazo);
      const prazoHtml = p.prazo
        ? `<span class="${urgente ? 'chip-prazo-alerta' : 'chip-meta'}">Prazo ${escaparHtml(p.prazo)}</span>`
        : '';

      const dataSync = formatarDataSync(p);
      const tituloSync = p.pastaDrive
        ? (dataSync ? 'Sincronizado • ' + dataSync : 'Sincronizado')
        : 'Apenas local / Sem pasta no Drive';
      const tituloSyncEscapado = escaparHtml(tituloSync);
      const iconeSync = `<span class="sync-dot ${p.pastaDrive ? 'ok' : 'off'}" title="${tituloSyncEscapado}" aria-label="${tituloSyncEscapado}"></span>`;
      const botaoSyncProjeto = `<button class="btn-sync-projeto" type="button" title="Sincronizar este projeto" aria-label="Sincronizar este projeto" onclick="event.stopPropagation(); sincronizarProjetoEspecifico(${idArgumento}, this)"><svg class="ico-sync-btn" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.6 9A7 7 0 0 1 18 6l2 6M4 12l2 6a7 7 0 0 0 12.4-3"/></svg></button>`;
      const subLinha = [valorSeguro(p.orgao), valorSeguro(p.bairro), p.protocoloInterno ? 'Int. ' + valorSeguro(p.protocoloInterno) : ''].filter(Boolean).join(' • ');

      const btnPasta = p.pastaDrive
        ? `<a class="card-action-button" href="${escaparHref(p.pastaDrive)}" target="_blank" rel="noopener" onclick="event.stopPropagation()" title="Abrir pasta no Drive" aria-label="Abrir pasta no Drive">${icoFolder}</a>`
        : `<button type="button" class="card-action-button" onclick="event.stopPropagation(); abrirModalProjeto(${idArgumento})" title="Vincular pasta" aria-label="Vincular pasta">${icoFolder}</button>`;

      const whatsUrl = montarUrlWhatsApp(p.contato);
      const btnWhats = whatsUrl
        ? `<a class="card-action-button whats-btn" href="${escaparHref(whatsUrl)}" target="_blank" rel="noopener" onclick="event.stopPropagation()" title="Abrir WhatsApp" aria-label="Abrir WhatsApp">${icoWhats}</a>`
        : '';

      const qtdDocs = obterArquivosReaisProjeto(p).length;
      const hintDocs = qtdDocs > 0 ? `${qtdDocs} arquivo(s)` : 'Abrir ficha';

      return `
        <article class="card-proj ${vis.card}" onclick="abrirDetalheProjeto(${idArgumento})">
          <div class="proj-top">
            <div class="proj-heading">
              <span class="type-badge">${iconeTipoEmpreendimento(p.empreendimento)}</span>
              <div class="proj-heading-copy">
              <div class="proj-titulo">${escaparHtml(obterTituloProjeto(p))}${iconeSync}${botaoSyncProjeto}</div>
              <div class="proj-sub">${escaparHtml(subLinha)}</div>
              </div>
            </div>
            <select class="status-select ${vis.badge}" aria-label="Alterar etapa" onclick="event.stopPropagation()" onchange="mudarStatusRapido(${idArgumento}, this.value)">
              ${optionsStatus}
            </select>
          </div>
          ${renderStepperProjeto(p.status)}
          <div class="proj-info">
            ${chipProto}
            ${prazoHtml}
            ${p.parceiro ? `<span class="tag-parceiro">${escaparHtml(p.parceiro)}</span>` : ''}
          </div>
          ${p.resumo ? `<div class="proj-resumo">${escaparHtml(p.resumo)}</div>` : ''}
          <div class="card-foot">
            <div class="card-actions">
              ${btnPasta}
              <button type="button" class="card-action-button ia-btn" onclick="event.stopPropagation(); iniciarImportacaoIA(${idArgumento})" title="Importar documento com IA" aria-label="Importar documento com IA">${icoDoc}</button>
              ${btnWhats}
            </div>
            <span class="hint-abrir">${hintDocs}</span>
          </div>
        </article>`;
    };

    if (modoVisualizacao === 'cards') {
      container.innerHTML = lista.map(renderCard).join('');
      return;
    }

    container.innerHTML = ETAPAS.map(etapa => {
      const projetosEtapa = lista.filter(p => p.status === etapa);
      return `<section class="kanban-column">
        <div class="kanban-column-head">
          <h3 class="kanban-column-title">${escaparHtml(etapa)}</h3>
          <span class="kanban-column-count">${projetosEtapa.length}</span>
        </div>
        <div class="kanban-column-list">${projetosEtapa.map(renderCard).join('')}</div>
      </section>`;
    }).join('');
  }

 function alternarHistoricoCompleto(total) {
   const extra = document.getElementById('histExtraContainer');
   const botao = document.getElementById('btnToggleHist');
   if (!extra || !botao) return;

   const expandido = extra.style.display !== 'none';
   extra.style.display = expandido ? 'none' : 'block';
   botao.textContent = expandido
     ? `Ver todo o histórico (${total})`
     : 'Recolher histórico';
 }

  function classificarDocBadge(tipoDoc) {
    const tipo = valorSeguro(tipoDoc).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (/ens|viab/.test(tipo)) return { sigla: 'ENS', classe: 'ens' };
    if (/levant|ldo|topogr/.test(tipo)) return { sigla: 'LDO', classe: 'ldo' };
    if (/art|rrt/.test(tipo)) return { sigla: 'ART', classe: 'art' };
    if (/boleto|nf|nota fiscal/.test(tipo)) return { sigla: 'BOL', classe: 'bol' };
    if (/pag|comprovante|recibo/.test(tipo)) return { sigla: 'PG', classe: 'pg' };
    if (/memorial|mem/.test(tipo)) return { sigla: 'MEM', classe: 'mem' };
    return { sigla: 'DOC', classe: 'doc' };
  }

  function trocarAbaDetalhe(aba) {
    if (!['visao', 'documentos', 'historico'].includes(aba)) return;
    detalheAbaAtual = aba;
    document.querySelectorAll('.detail-tab').forEach(botao => {
      const ativo = botao.dataset.tab === aba;
      botao.classList.toggle('active', ativo);
      botao.setAttribute('aria-selected', ativo ? 'true' : 'false');
    });
    document.querySelectorAll('.detail-panel').forEach(painel => {
      painel.hidden = painel.dataset.panel !== aba;
    });
  }

  function filtrarDocsDetalhe(termo) {
    filtroDocsDetalheAtual = valorSeguro(termo);
    const busca = filtroDocsDetalheAtual.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    document.querySelectorAll('#detalheConteudo .doc-card[data-doc-search]').forEach(card => {
      const texto = card.dataset.docSearch || '';
      card.hidden = !texto.includes(busca);
    });
  }

  function copiarTextoRapido(texto, btn) {
    const valor = valorSeguro(texto);
    if (!valor) return;
    copiarTexto(valor, 'Copiado!');
    if (!btn) return;
    const tituloAnterior = btn.title;
    btn.title = 'Copiado';
    btn.classList.add('copied');
    window.setTimeout(() => {
      btn.title = tituloAnterior;
      btn.classList.remove('copied');
    }, 1400);
  }

  function abrirDetalheProjeto(id) {
    const p = projetosGlobais.find(x => x.id === id);
    if (!p) return;
    if (detalheProjetoIdAtual !== id) {
      detalheAbaAtual = 'visao';
      filtroDocsDetalheAtual = '';
    }
    detalheProjetoIdAtual = id;

    const idArgumento = argumentoJsSeguro(id);
    const titulo = obterTituloProjeto(p);
    const tituloEscapado = escaparHtml(titulo);
    const endResumo = formatarResumoEnderecoObj(p);
    const mapsUrl = endResumo ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(endResumo) : '';
    const whatsUrl = montarUrlWhatsApp(p.contato);
    const hist = (Array.isArray(p.historico) ? p.historico : []).slice().sort((a, b) => {
      const timestamp = valor => {
        const texto = valorSeguro(valor);
        const br = texto.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
        if (br) return new Date(Number(br[3]), Number(br[2]) - 1, Number(br[1]), Number(br[4] || 0), Number(br[5] || 0)).getTime();
        const parsed = Date.parse(texto);
        return isNaN(parsed) ? 0 : parsed;
      };
      return timestamp(b.dataHora) - timestamp(a.dataHora);
    });
    const arquivos = obterArquivosReaisProjeto(p);
    const docContrato = p.docContrato || (hist.find(h => h.link && /contrato/i.test(h.tipoDoc || '')) || {}).link || '';
    const docProcuracao = p.docProcuracao || (hist.find(h => h.link && /procura/i.test(h.tipoDoc || '')) || {}).link || '';
    const area = parseNumBR(p.areaTerreno);
    const toPct = parseNumBR(p.taxaOcupacao);
    const ca = parseNumBR(p.coefAproveitamento);
    const toMaxStr = (!isNaN(area) && !isNaN(toPct)) ? fmtNum(area * (toPct / 100)) : '-';
    const caMaxStr = (!isNaN(area) && !isNaN(ca)) ? fmtNum(area * ca) : '-';
    const areaTerrenoTexto = valorSeguro(p.areaTerreno).replace(/\s*m(?:²|2)\s*/gi, '').trim();
    const areaConstruidaTexto = valorSeguro(p.areaConstruida).replace(/\s*m(?:²|2)\s*/gi, '').trim();
    const taxaOcupacaoTexto = valorSeguro(p.taxaOcupacao).replace(/\s*%\s*/g, '').trim();
    const optionsStatus = ETAPAS.map(st =>
      `<option value="${escaparHtml(st)}" ${st === p.status ? 'selected' : ''}>${escaparHtml(st)}</option>`
    ).join('');
    const labelsEtapa = ['Elaboração', 'Pronto', 'Em Análise', 'Pendências', 'Concluído'];
    const etapaAtual = ETAPAS.indexOf(p.status);
    const coresEtapa = ['#64748B', '#0369A1', '#F38909', '#DC2626', '#15803D'];
    const stepper = ETAPAS.map((etapa, indice) => `
      <div class="detail-step ${indice <= etapaAtual ? 'complete' : ''}">
        <span class="detail-step-segment" style="${indice <= etapaAtual ? 'background:' + coresEtapa[indice] : ''}"></span>
        <span>${labelsEtapa[indice]}</span>
      </div>
    `).join('');
    const renderizarMovimentacao = h => {
      const badge = classificarDocBadge(h.tipoDoc);
      return `<article class="timeline-item badge-${badge.classe}">
        <span class="timeline-dot" aria-hidden="true"></span>
        <div class="timeline-copy">
          <div class="timeline-meta">${escaparHtml(h.dataHora || 'Data não informada')} <span class="timeline-type">${escaparHtml(h.tipoDoc || 'Atualização')}</span>${h.subpasta && h.subpasta !== '-' ? ` <span>• ${escaparHtml(h.subpasta)}</span>` : ''}</div>
          <div class="timeline-summary">${escaparHtml(h.resumo || 'Atualizado.')}${h.refFinanceiro ? ` [${escaparHtml(h.refFinanceiro)}]` : ''}</div>
        </div>
      </article>`;
    };
    const icoAbrirDoc = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3h7v7M10 14 21 3M19 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h6"/></svg>';
    const renderizarArquivo = a => {
      const badge = classificarDocBadge(a.tipoDoc);
      const busca = `${a.tipoDoc || ''} ${a.protocolo || ''} ${a.subpasta || ''} ${a.dataHora || ''}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      return `<article class="doc-card" data-doc-search="${escaparHtml(busca)}">
        <span class="doc-type-icon badge-${badge.classe}">${badge.sigla}</span>
        <div class="doc-card-copy">
          <strong>${escaparHtml(a.tipoDoc || 'Documento')}${a.protocolo ? ` • ${escaparHtml(a.protocolo)}` : ''}</strong>
          <span>${a.subpasta && a.subpasta !== '-' ? `<span class="doc-folder-tag">${escaparHtml(a.subpasta)}</span> ` : ''}${escaparHtml(a.dataHora || '')}</span>
        </div>
        <a class="doc-open" href="${escaparHref(a.link)}" target="_blank" rel="noopener" aria-label="Abrir ${escaparHtml(a.tipoDoc || 'documento')}" title="Abrir documento">${icoAbrirDoc}</a>
      </article>`;
    };
    const vencido = (() => {
      const partes = valorSeguro(p.prazo).split('/');
      if (partes.length !== 3) return false;
      const data = new Date(Number(partes[2]), Number(partes[1]) - 1, Number(partes[0]));
      if (isNaN(data.getTime())) return false;
      data.setHours(0, 0, 0, 0);
      const hoje = new Date();
      hoje.setHours(0, 0, 0, 0);
      return data < hoje;
    })();
    const responsavel = valorSeguro(p.contatoResponsavel || p.responsavel);
    const cliente = valorSeguro(p.cliente || p.contratante);
    const pessoa = p.tipoPessoa === 'PJ' ? `Pessoa Jurídica${p.razaoSocial ? ' • ' + escaparHtml(p.razaoSocial) : ''}${p.cnpj ? ' • CNPJ ' + escaparHtml(p.cnpj) : ''}` : `Pessoa Física${p.cpf ? ' • CPF ' + escaparHtml(p.cpf) : ''}`;
    const dadosPartes = [
      ['Cliente', cliente],
      ['Identificação', pessoa],
      ['Empreendimento', p.empreendimento],
      ['Parceiro', p.parceiro],
      ...(responsavel && normalizarIdentificador(responsavel) !== normalizarIdentificador(cliente) ? [['Responsável', responsavel]] : []),
      ['Contato', p.contato]
    ].filter(([, valor]) => valor).map(([rotulo, valor]) => `<div class="dl-item"><dt>${escaparHtml(rotulo)}</dt><dd>${escaparHtml(valor)}</dd></div>`).join('');
    const movimentosRecentes = hist.slice(0, 2).map(renderizarMovimentacao).join('');
    const movimentoHtml = hist.length
      ? `<div class="timeline">${movimentosRecentes}</div><button type="button" class="detail-inline-link" onclick="trocarAbaDetalhe('historico')">Ver histórico completo (${hist.length})</button>`
      : '<p class="detail-empty">Sem movimentações registradas.</p>';
    const arquivosHtml = arquivos.length
      ? arquivos.map(renderizarArquivo).join('')
      : '<p class="detail-empty">Nenhum documento anexado. Use “Doc IA” para importar documentos.</p>';
    const icoFolder = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
    const icoSync = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5M5.6 9A7 7 0 0 1 18 6l2 6M4 12l2 6a7 7 0 0 0 12.4-3"/></svg>';
    const enderecoImovel = [
      valorSeguro(p.lote) ? `Lote ${valorSeguro(p.lote)}` : '',
      valorSeguro(p.quadra) ? `Quadra ${valorSeguro(p.quadra)}` : '',
      valorSeguro(p.imobiliaria) ? `Inscrição ${valorSeguro(p.imobiliaria)}` : ''
    ].filter(Boolean).join(' • ');
    const chipsAreas = [
      areaTerrenoTexto ? `${areaTerrenoTexto} m² terreno` : '',
      areaConstruidaTexto ? `${areaConstruidaTexto} m² construída` : '',
      taxaOcupacaoTexto ? `TO ${taxaOcupacaoTexto}%` : '',
      p.coefAproveitamento ? `CA ${escaparHtml(p.coefAproveitamento)}` : '',
      toMaxStr !== '-' ? `TO máx. ${toMaxStr} m²` : '',
      caMaxStr !== '-' ? `CA máx. ${caMaxStr} m²` : ''
    ].filter(Boolean);
    const acoes = `
      ${p.pastaDrive ? `<a class="detail-action" href="${escaparHref(p.pastaDrive)}" target="_blank" rel="noopener">${icoFolder} Pasta Drive</a>` : ''}
      <button type="button" class="detail-action" onclick="sincronizarProjetoEspecifico(${idArgumento}, this)">${icoSync} Sincronizar</button>
      <button type="button" class="detail-action" onclick="iniciarImportacaoIA(${idArgumento})">+ Doc IA</button>
      <button type="button" class="detail-action" onclick="copiarResumoWhatsApp(${idArgumento})">Copiar WhatsApp</button>
      ${whatsUrl ? `<a class="detail-action" href="${escaparHref(whatsUrl)}" target="_blank" rel="noopener">Chamar no Whats</a>` : ''}
      ${mapsUrl ? `<a class="detail-action" href="${escaparHref(mapsUrl)}" target="_blank" rel="noopener">Google Maps</a>` : ''}`;

    document.getElementById('detalheConteudo').innerHTML = `
      <div class="detail-sticky">
        <header class="detail-header">
          <span class="detail-type-icon">${iconeTipoEmpreendimento(p.empreendimento)}</span>
          <div class="detail-heading">
           <div class="detail-title-row">
             <div class="detail-title" id="detalheTituloView" title="Clique para editar o título" onclick="ativarEdicaoTituloInline()">${tituloEscapado}</div>
             <div id="detalheTituloEditWrap" class="detail-title-edit" style="display:none">
               <input type="text" id="detalheTituloInput" value="${tituloEscapado}" aria-label="Título do projeto">
               <button type="button" class="detail-action" onclick="salvarTituloInline(${idArgumento})">Salvar</button>
               <button type="button" class="detail-action" onclick="cancelarEdicaoTituloInline()">Cancelar</button>
             </div>
           </div>
           <div class="detail-subtitle">${[valorSeguro(p.orgao), valorSeguro(p.escopo), valorSeguro(p.parceiro)].filter(Boolean).map(escaparHtml).join(' • ') || 'Projeto Arka'}</div>
          </div>
          <select class="detail-status ${classeVisualStatus(p.status).badge}" aria-label="Alterar etapa" onchange="mudarStatusRapido(${idArgumento}, this.value)">${optionsStatus}</select>
          <button type="button" class="detail-close" aria-label="Fechar" onclick="fecharModal('modalDetalhe')">×</button>
        </header>
        <div class="detail-stepper" aria-label="Etapa atual: ${escaparHtml(p.status || 'não definida')}">${stepper}</div>
        <div class="detail-actions" aria-label="Ações rápidas">${acoes}</div>
        <nav class="detail-tabs" role="tablist" aria-label="Detalhes do projeto">
          <button type="button" class="detail-tab" role="tab" data-tab="visao" onclick="trocarAbaDetalhe('visao')">Visão Geral</button>
          <button type="button" class="detail-tab" role="tab" data-tab="documentos" onclick="trocarAbaDetalhe('documentos')">Documentos (${arquivos.length})</button>
          <button type="button" class="detail-tab" role="tab" data-tab="historico" onclick="trocarAbaDetalhe('historico')">Histórico (${hist.length})</button>
        </nav>
      </div>
      <main class="detail-body">
        <section class="detail-panel" role="tabpanel" data-panel="visao">
          <div class="detail-mini-kpis">
           <div class="detail-mini-kpi"><small>Int. Arka</small><strong>${escaparHtml(p.protocoloInterno || '-')}</strong></div>
           <div class="detail-mini-kpi"><small>Prefeitura</small><strong>${escaparHtml(p.protocolo || 'Não informado')}</strong>${p.protocolo ? `<button type="button" class="detail-copy" onclick="copiarProtocoloProjeto(${idArgumento})" title="Copiar protocolo" aria-label="Copiar protocolo">⧉</button>` : ''}</div>
           <div class="detail-mini-kpi"><small>ART</small><strong>${escaparHtml(p.art || 'Não informada')}</strong>${p.art ? `<button type="button" class="detail-copy" data-copy-text="${escaparHtml(p.art)}" onclick="copiarTextoRapido(this.dataset.copyText, this)" title="Copiar ART" aria-label="Copiar ART">⧉</button>` : ''}</div>
           <div class="detail-mini-kpi ${vencido ? 'overdue' : ''}"><small>Prazo</small><strong>${escaparHtml(p.prazo || 'Não informado')}</strong></div>
          </div>
          <section class="detail-section">
           <h3>Resumo</h3>
           <div class="detail-summary">${escaparHtml(p.resumo || 'Nenhuma observação registrada.')}</div>
          </section>
          <section class="detail-section">
           <h3>Partes e Identificação</h3>
           <dl class="detail-dl">${dadosPartes || '<div class="dl-item"><dt>Dados</dt><dd>Não informados</dd></div>'}</dl>
          </section>
          <section class="detail-section">
           <h3>Imóvel e Parâmetros</h3>
           <div class="detail-address">
             <div><small>Endereço</small><strong>${escaparHtml(endResumo || 'Não informado')}</strong></div>
             <div class="detail-address-actions">
               ${endResumo ? `<button type="button" class="detail-action" onclick="copiarEnderecoProjeto(${idArgumento})">Copiar</button>` : ''}
               ${mapsUrl ? `<a class="detail-action" href="${escaparHref(mapsUrl)}" target="_blank" rel="noopener">Abrir Maps</a>` : ''}
             </div>
           </div>
           ${enderecoImovel ? `<p class="detail-property-id">${escaparHtml(enderecoImovel)}</p>` : ''}
           ${chipsAreas.length ? `<div class="detail-chips">${chipsAreas.map(chip => `<span>${chip}</span>`).join('')}</div>` : '<p class="detail-empty">Parâmetros do imóvel não informados.</p>'}
          </section>
          <section class="detail-section">
           <div class="detail-section-heading"><h3>Movimentações recentes</h3><button type="button" class="detail-inline-link" onclick="trocarAbaDetalhe('historico')">Ver todas</button></div>
           ${movimentoHtml}
          </section>
        </section>
        <section class="detail-panel" role="tabpanel" data-panel="documentos" hidden>
          <div class="detail-doc-models">
           <article class="detail-model-card">
             <h3>Contrato</h3><span>${p.tipoPessoa === 'PJ' ? 'Pessoa Jurídica (PJ)' : 'Pessoa Física (PF)'}</span>
             <div>${docContrato ? `<a class="detail-action" href="${escaparHref(docContrato)}" target="_blank" rel="noopener">Abrir Contrato</a>` : ''}<button type="button" class="detail-action" onclick="gerarDocumentoModeloDocs(${idArgumento}, 'Contrato')">Gerar Contrato</button></div>
           </article>
           <article class="detail-model-card">
             <h3>Procuração</h3><span>${p.tipoPessoa === 'PJ' ? 'Pessoa Jurídica (PJ)' : 'Pessoa Física (PF)'}</span>
             <div>${docProcuracao ? `<a class="detail-action" href="${escaparHref(docProcuracao)}" target="_blank" rel="noopener">Abrir Procuração</a>` : ''}<button type="button" class="detail-action" onclick="gerarDocumentoModeloDocs(${idArgumento}, 'Procuração')">Gerar Procuração</button></div>
           </article>
          </div>
          <div class="detail-doc-links">
           ${p.docProtocolo ? `<a class="detail-action" href="${escaparHref(p.docProtocolo)}" target="_blank" rel="noopener">Último Protocolo / Parecer</a>` : ''}
           ${p.docEntrega ? `<a class="detail-action" href="${escaparHref(p.docEntrega)}" target="_blank" rel="noopener">Prancha / ART Vigente</a>` : ''}
          </div>
          <label class="detail-doc-filter"><span>Filtrar documentos</span><input type="search" value="${escaparHtml(filtroDocsDetalheAtual)}" placeholder="Nome, tipo ou subpasta" oninput="filtrarDocsDetalhe(this.value)"></label>
          <div class="detail-doc-grid">${arquivosHtml}</div>
        </section>
        <section class="detail-panel" role="tabpanel" data-panel="historico" hidden>
          ${hist.length ? `<div class="timeline timeline-full">${hist.map(renderizarMovimentacao).join('')}</div>` : '<p class="detail-empty">Sem movimentações registradas.</p>'}
        </section>
      </main>
      <footer class="detail-footer">
        <button type="button" class="detail-action" onclick="fecharModal('modalDetalhe'); abrirModalProjeto(${idArgumento})">Editar Dados</button>
        <div class="detail-footer-right">
          <button type="button" class="detail-delete" onclick="fecharModal('modalDetalhe'); excluirProjeto(${idArgumento})">Excluir</button>
          <button type="button" class="detail-action" onclick="fecharModal('modalDetalhe')">Fechar</button>
        </div>
      </footer>
    `;

    document.getElementById('modalDetalhe').classList.add('open');
    trocarAbaDetalhe(detalheAbaAtual);
  }

  async function gerarDocumentoModeloDocs(id, tipoDocumento) {
    if (gerandoDocumento) return;
    const projeto = projetosGlobais.find(item => item.id === id);
    if (!projeto) return mostrarToast('Projeto não encontrado.');
    const tipoPessoa = projeto.tipoPessoa === 'PJ' ? 'PJ' : 'PF';
    gerandoDocumento = true;
    mostrarToast(`Gerando ${tipoDocumento.toLowerCase()}...`);
    try {
      const res = await postAPI({
        acao: 'gerarDocumentoModeloDocs',
        id,
        tipoDocumento,
        tipoPessoa,
        projeto
      });
      if (!res || !res.ok) throw new Error((res && res.erro) || 'A geração de documentos não está disponível no servidor.');
      const url = res.url || res.link || (res.documento && (res.documento.url || res.documento.link));
      if (!url) throw new Error('O servidor não retornou o link do documento.');
      const chave = tipoDocumento.toLowerCase().includes('procura') ? 'docProcuracao' : 'docContrato';
      projeto[chave] = url;
      projeto.updatedAt = new Date().toISOString();
      if (res.historico && Array.isArray(res.historico)) {
        projeto.historico = res.historico;
      } else {
        const historico = Array.isArray(projeto.historico) ? projeto.historico : [];
        const agora = new Date();
        const pad = valor => String(valor).padStart(2, '0');
        projeto.historico = [...historico, {
          tipoDoc: `${tipoDocumento} (${tipoPessoa})`,
          link: url,
          dataHora: `${pad(agora.getDate())}/${pad(agora.getMonth() + 1)}/${agora.getFullYear()} ${pad(agora.getHours())}:${pad(agora.getMinutes())}`,
          resumo: 'Documento gerado a partir do modelo.'
        }];
      }
      salvarCache();
      renderizar();
      abrirDetalheProjeto(id);
      mostrarToast(Array.isArray(res.camposFaltantes) && res.camposFaltantes.length
        ? `${tipoDocumento} gerado. Campos pendentes: ${res.camposFaltantes.join(', ')}`
        : `${tipoDocumento} gerado com sucesso!`);
    } catch (err) {
      mostrarToast('Erro ao gerar documento: ' + err.message);
    } finally {
      gerandoDocumento = false;
    }
  }

  function ativarEdicaoTituloInline() {
    document.getElementById('detalheTituloView').style.display = 'none';
    const wrap = document.getElementById('detalheTituloEditWrap');
    wrap.style.display = 'flex';
    const inp = document.getElementById('detalheTituloInput');
    inp.focus();
    inp.select();
  }

  function cancelarEdicaoTituloInline() {
    document.getElementById('detalheTituloEditWrap').style.display = 'none';
    document.getElementById('detalheTituloView').style.display = 'block';
  }

  async function salvarTituloInline(id) {
    const p = projetosGlobais.find(x => x.id === id);
    if (!p) return;
    const novoTitulo = document.getElementById('detalheTituloInput').value.trim();
    if (!novoTitulo) return mostrarToast('O título não pode ficar vazio.');

    const tituloAnterior = p.titulo;
    const tituloCardAnterior = p.tituloCard;
    const atualizadoAnterior = p.updatedAt;
    p.titulo = novoTitulo;
    p.tituloCard = novoTitulo;
    p.updatedAt = new Date().toISOString();
    salvarCache();
    renderizar();
    abrirDetalheProjeto(id);
    mostrarToast('Título atualizado!');

    try {
      const res = await postAPI({ acao: 'salvarProjeto', dados: { ...p, titulo: novoTitulo, tituloCard: novoTitulo, renomearPastaDrive: true } });
      if (!res.ok) throw new Error(res.erro);
      await carregar(true);
    } catch (err) {
      p.titulo = tituloAnterior;
      p.tituloCard = tituloCardAnterior;
      p.updatedAt = atualizadoAnterior;
      salvarCache();
      renderizar();
      if (document.getElementById('modalDetalhe').classList.contains('open')) abrirDetalheProjeto(id);
      mostrarToast('Erro ao salvar título: ' + err.message);
    }
  }

  function iniciarImportacaoIA(projetoId) {
    hintProjetoId = projetoId || '';
    document.getElementById('inputDocIA').click();
  }

  function processarArquivoIA(ev) {
    const file = ev.target.files[0];
    if (!file) return;
    ev.target.value = '';

    document.getElementById('iaOverlay').classList.add('open');
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const base64 = reader.result.split(',')[1];
        arquivoPendenteIA = {
          arquivoBase64: base64,
          arquivoNome: file.name,
          arquivoTipo: file.type || 'application/pdf'
        };

        const res = await postAPI({
          acao: 'analisarDocumentoIA',
          arquivoBase64: base64,
          arquivoNome: file.name,
          arquivoTipo: file.type || 'application/pdf',
          projetoIdHint: hintProjetoId
        });

        document.getElementById('iaOverlay').classList.remove('open');
        if (!res.ok) throw new Error(res.erro);

        abrirModalConferenciaIA(res.analise);
      } catch (err) {
        document.getElementById('iaOverlay').classList.remove('open');
        mostrarToast('Erro na IA: ' + err.message);
      }
    };
    reader.readAsDataURL(file);
  }

  function abrirModalConferenciaIA(a) {
    const sel = document.getElementById('iaProjetoSelect');
    sel.innerHTML = `<option value="">+ Criar Novo Projeto e Pasta no Drive</option>` +
      projetosGlobais.map(p => `<option value="${escaparHtml(p.id)}">${escaparHtml(obterTituloProjeto(p))} (${escaparHtml(p.codigoPasta || p.protocoloInterno || p.orgao)})</option>`).join('');

    const idMatch = a.projetoIdExistente || hintProjetoId || '';
    sel.value = projetosGlobais.some(p => p.id === idMatch) ? idMatch : '';

    const projMatch = projetosGlobais.find(p => p.id === sel.value);
    const orgaoIA = (a.orgao && a.orgao !== 'CBMSC') ? a.orgao : (projMatch ? projMatch.orgao : 'Florianópolis');
    atualizarListaParceiros();
    document.getElementById('iaCliente').value = valorSeguro(a.contratante || a.cliente || (projMatch && (projMatch.contratante || projMatch.cliente)));
    preencherEmpreendimento('ia', valorSeguro(a.tipoEmpreendimento || a.empreendimento || (projMatch && (projMatch.tipoEmpreendimento || projMatch.empreendimento))));
    document.getElementById('iaResponsavel').value = valorSeguro(a.contatoResponsavel || a.responsavel || (projMatch && (projMatch.contatoResponsavel || projMatch.responsavel)));
    const dadosPessoaIA = { ...(projMatch || {}) };
    ['tipoPessoa', 'cpf', 'razaoSocial', 'cnpj', 'representanteLegal', 'cpfRepresentante'].forEach(campo => {
      if (valorSeguro(a[campo])) dadosPessoaIA[campo] = a[campo];
    });
    preencherCamposPessoa('ia', dadosPessoaIA);
    document.getElementById('iaParceiro').value = a.parceiro || (projMatch ? projMatch.parceiro : '');
    document.getElementById('iaContato').value = a.contato || (projMatch ? projMatch.contato : '');
    document.getElementById('iaProtInterno').value = a.protocoloInterno || (projMatch ? projMatch.protocoloInterno : calcularProximoProtocoloLocal());
    document.getElementById('iaProtocolo').value = a.protocolo || '';
    document.getElementById('iaArt').value = a.art || (projMatch ? projMatch.art : '');
    document.getElementById('iaStatus').value = ETAPAS.includes(a.status) ? a.status : (projMatch ? projMatch.status : 'Em Elaboração');
    document.getElementById('iaOrgao').value = orgaoIA;
    popularEscopos('ia', a.escopo || (projMatch ? projMatch.escopo : ''));
    document.getElementById('iaPrazo').value = a.prazo || '';

    document.getElementById('iaEndereco').value = a.endereco || (projMatch ? projMatch.endereco : '');
    document.getElementById('iaNumero').value = a.numero || (projMatch ? projMatch.numero : '');
    document.getElementById('iaBairro').value = a.bairro || (projMatch ? projMatch.bairro : '');
    document.getElementById('iaCidade').value = a.cidade || (projMatch ? valorSeguro(projMatch.cidade) : '') || cidadePadraoPorOrgao(orgaoIA);
    document.getElementById('iaCep').value = a.cep || (projMatch ? projMatch.cep : '');
    document.getElementById('iaLote').value = a.lote || (projMatch ? projMatch.lote : '');
    document.getElementById('iaQuadra').value = a.quadra || (projMatch ? projMatch.quadra : '');
    document.getElementById('iaImobiliaria').value = a.imobiliaria || (projMatch ? projMatch.imobiliaria : '');

    document.getElementById('iaArea').value = a.areaTerreno || (projMatch ? projMatch.areaTerreno : '');
    document.getElementById('iaAreaConstruida').value = a.areaConstruida || (projMatch ? projMatch.areaConstruida : '');
    document.getElementById('iaTO').value = a.taxaOcupacao || (projMatch ? projMatch.taxaOcupacao : '');
    document.getElementById('iaCA').value = a.coefAproveitamento || (projMatch ? projMatch.coefAproveitamento : '');
    document.getElementById('iaResumo').value = a.resumo || (projMatch ? projMatch.resumo : '');
    document.getElementById('iaRefFin').value = a.refFinanceiro || '';

    atualizarResumoEndereco('ia');
    recalcularIndices('ia');

    const subSel = document.getElementById('iaSubpasta');
    subSel.value = Array.from(subSel.options).some(o => o.value === a.subpastaDestino)
      ? a.subpastaDestino
      : '01. Documentos Prefeitura';

    window._tipoDocumentoIA = a.tipoDocumento || 'Documento';
    document.getElementById('modalIA').classList.add('open');
  }

  function aoTrocarProjetoIA() {
    const id = document.getElementById('iaProjetoSelect').value;
    const p = projetosGlobais.find(x => x.id === id);
    if (p) {
      document.getElementById('iaCliente').value = valorSeguro(p.contratante || p.cliente);
      preencherEmpreendimento('ia', valorSeguro(p.tipoEmpreendimento || p.empreendimento));
      document.getElementById('iaResponsavel').value = valorSeguro(p.contatoResponsavel || p.responsavel);
      preencherCamposPessoa('ia', p);
      document.getElementById('iaParceiro').value = p.parceiro || '';
      document.getElementById('iaContato').value = valorSeguro(p.contato);
      document.getElementById('iaProtInterno').value = valorSeguro(p.protocoloInterno);
      document.getElementById('iaArt').value = valorSeguro(p.art);
      document.getElementById('iaStatus').value = ETAPAS.includes(p.status) ? p.status : 'Em Elaboração';
      document.getElementById('iaOrgao').value = valorSeguro(p.orgao) || 'Florianópolis';
      document.getElementById('iaPrazo').value = valorSeguro(p.prazo);
      document.getElementById('iaEndereco').value = valorSeguro(p.endereco);
      document.getElementById('iaNumero').value = valorSeguro(p.numero);
      document.getElementById('iaBairro').value = valorSeguro(p.bairro);
      document.getElementById('iaCidade').value = valorSeguro(p.cidade) || cidadePadraoPorOrgao(p.orgao);
      document.getElementById('iaCep').value = valorSeguro(p.cep);
      document.getElementById('iaLote').value = valorSeguro(p.lote);
      document.getElementById('iaQuadra').value = valorSeguro(p.quadra);
      document.getElementById('iaImobiliaria').value = valorSeguro(p.imobiliaria);
      document.getElementById('iaArea').value = valorSeguro(p.areaTerreno);
      document.getElementById('iaAreaConstruida').value = valorSeguro(p.areaConstruida);
      document.getElementById('iaTO').value = valorSeguro(p.taxaOcupacao);
      document.getElementById('iaCA').value = valorSeguro(p.coefAproveitamento);
      document.getElementById('iaResumo').value = valorSeguro(p.resumo);
      popularEscopos('ia', p.escopo || '');
      atualizarResumoEndereco('ia');
      recalcularIndices('ia');
    }
  }

  async function confirmarSalvamentoIA() {
    if (!arquivoPendenteIA) return;
    const btn = document.getElementById('btnConfirmarIA');
    btn.disabled = true;
    btn.textContent = 'Salvando no Drive...';

    const projId = document.getElementById('iaProjetoSelect').value;
    const projExist = projetosGlobais.find(p => p.id === projId);

    const dados = {
      projetoIdExistente: projId,
      frente: 'Projeto',
      codigoPasta: projExist ? projExist.codigoPasta : '',
      cliente: document.getElementById('iaCliente').value.trim(),
      contratante: document.getElementById('iaCliente').value.trim(),
      ...lerCamposPessoa('ia'),
      empreendimento: lerEmpreendimento('ia'),
      tipoEmpreendimento: lerEmpreendimento('ia'),
      parceiro: document.getElementById('iaParceiro').value.trim(),
      responsavel: document.getElementById('iaResponsavel').value.trim(),
      contatoResponsavel: document.getElementById('iaResponsavel').value.trim(),
      contato: document.getElementById('iaContato').value.trim(),
      protocoloInterno: document.getElementById('iaProtInterno').value.trim(),
      protocolo: document.getElementById('iaProtocolo').value.trim(),
      art: document.getElementById('iaArt').value.trim(),
      status: document.getElementById('iaStatus').value,
      orgao: document.getElementById('iaOrgao').value,
      escopo: lerEscopoForm('ia'),
      disciplinas: lerEscopoForm('ia'),
      updatedAt: new Date().toISOString(),
      prazo: document.getElementById('iaPrazo').value.trim(),
      endereco: document.getElementById('iaEndereco').value.trim(),
      numero: document.getElementById('iaNumero').value.trim(),
      bairro: document.getElementById('iaBairro').value.trim(),
      cidade: document.getElementById('iaCidade').value.trim(),
      cep: document.getElementById('iaCep').value.trim(),
      lote: document.getElementById('iaLote').value.trim(),
      quadra: document.getElementById('iaQuadra').value.trim(),
      imobiliaria: document.getElementById('iaImobiliaria').value.trim(),
      areaTerreno: document.getElementById('iaArea').value.trim(),
      areaConstruida: document.getElementById('iaAreaConstruida').value.trim(),
      taxaOcupacao: document.getElementById('iaTO').value.trim(),
      coefAproveitamento: document.getElementById('iaCA').value.trim(),
      resumo: document.getElementById('iaResumo').value.trim(),
      refFinanceiro: document.getElementById('iaRefFin').value.trim(),
      subpastaDestino: document.getElementById('iaSubpasta').value,
      tipoDocumento: window._tipoDocumentoIA || 'Documento',
      ...arquivoPendenteIA
    };
    const tituloExistente = projExist && valorSeguro(projExist.tituloCard || projExist.titulo);
    dados.titulo = tituloExistente || gerarTituloProjeto(dados);
    dados.tituloCard = tituloExistente || dados.titulo;

    try {
      const res = await postAPI({ acao: 'confirmarImportacaoIA', dados });
      if (!res.ok) throw new Error(res.erro);
      fecharModal('modalIA');
      arquivoPendenteIA = null;
      mostrarToast('Documento salvo no Drive e projeto atualizado!');
      await carregar(true);
    } catch (err) {
      mostrarToast('Erro ao salvar: ' + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Confirmar e Salvar';
    }
  }

  function abrirModalProjeto(id) {
    editandoId = id || '';
    const p = projetosGlobais.find(x => x.id === editandoId);
    document.getElementById('manualTitulo').textContent = p ? 'Editar Dados' : 'Novo Projeto';

    const codigoInput = document.getElementById('mCodigoPasta');
    if (p) {
      codigoInput.value = valorSeguro(p.codigoPasta);
      codigoInput.readOnly = true;
    } else {
      codigoInput.value = '';
      codigoInput.readOnly = false;
    }

    tituloManualAlterado = false;
    if (p) tituloManualAlterado = true;
    document.getElementById('mPastaDrive').value = valorSeguro(p && p.pastaDrive);
    document.getElementById('mCliente').value = valorSeguro(p && (p.contratante || p.cliente));
    preencherEmpreendimento('m', valorSeguro(p && (p.tipoEmpreendimento || p.empreendimento)));
    document.getElementById('mResponsavel').value = valorSeguro(p && (p.contatoResponsavel || p.responsavel));
    document.getElementById('mParceiro').value = valorSeguro(p && p.parceiro);
    preencherCamposPessoa('m', p || {});
    document.getElementById('mContato').value = valorSeguro(p && p.contato);
    atualizarLinkWhatsModal();

    document.getElementById('mProtInterno').value = p ? valorSeguro(p.protocoloInterno) : calcularProximoProtocoloLocal();
    document.getElementById('mProtocolo').value = valorSeguro(p && p.protocolo);
    document.getElementById('mArt').value = valorSeguro(p && p.art);
    document.getElementById('mStatus').value = valorSeguro(p && p.status) || 'Em Elaboração';
    const orgaoAtual = valorSeguro(p && p.orgao) || 'Florianópolis';
    document.getElementById('mOrgao').value = orgaoAtual;
    popularEscopos('m', valorSeguro(p && p.escopo));
    document.getElementById('mTitulo').value = p ? valorSeguro(obterTituloProjeto(p)) : '';
    atualizarTituloAutomatico('m');
    document.getElementById('mPrazo').value = valorSeguro(p && p.prazo);

    document.getElementById('mEndereco').value = valorSeguro(p && p.endereco);
    document.getElementById('mNumero').value = valorSeguro(p && p.numero);
    document.getElementById('mBairro').value = valorSeguro(p && p.bairro);
    document.getElementById('mCidade').value = valorSeguro(p && p.cidade) || cidadePadraoPorOrgao(orgaoAtual);
    document.getElementById('mCep').value = valorSeguro(p && p.cep);
    document.getElementById('mLote').value = valorSeguro(p && p.lote);
    document.getElementById('mQuadra').value = valorSeguro(p && p.quadra);
    document.getElementById('mImobiliaria').value = valorSeguro(p && p.imobiliaria);

    document.getElementById('mArea').value = valorSeguro(p && p.areaTerreno);
    document.getElementById('mAreaConstruida').value = valorSeguro(p && p.areaConstruida);
    document.getElementById('mTO').value = valorSeguro(p && p.taxaOcupacao);
    document.getElementById('mCA').value = valorSeguro(p && p.coefAproveitamento);
    document.getElementById('mResumo').value = valorSeguro(p && p.resumo);

    atualizarResumoEndereco('m');
    recalcularIndices('m');
    document.getElementById('modalManual').classList.add('open');
  }

  async function salvarManual() {
    if (salvandoManual) return;
    const cliente = valorSeguro(document.getElementById('mCliente').value).trim();
    if (!cliente) return mostrarToast('Informe o nome do cliente.');

    salvandoManual = true;
    const btn = document.getElementById('btnSalvarManual');
    const textoBotao = btn.textContent;
    const projetosAntes = projetosGlobais.slice();
    btn.disabled = true;
    btn.textContent = 'Salvando...';

    try {
      const exist = projetosGlobais.find(x => x.id === editandoId);
      const dados = {
        id: editandoId,
        categoria: 'Projeto',
        codigoPasta: document.getElementById('mCodigoPasta').value.trim(),
        pastaDrive: document.getElementById('mPastaDrive').value.trim(),
        titulo: document.getElementById('mTitulo').value.trim() || gerarTituloProjeto({
          protocoloInterno: document.getElementById('mProtInterno').value.trim(),
          tipoEmpreendimento: lerEmpreendimento('m'),
          contatoResponsavel: document.getElementById('mResponsavel').value.trim(),
          contratante: cliente
        }),
        tituloCard: document.getElementById('mTitulo').value.trim() || gerarTituloProjeto({
          protocoloInterno: document.getElementById('mProtInterno').value.trim(),
          tipoEmpreendimento: lerEmpreendimento('m'),
          contatoResponsavel: document.getElementById('mResponsavel').value.trim(),
          contratante: cliente
        }),
        cliente,
        contratante: cliente,
        ...lerCamposPessoa('m'),
        empreendimento: lerEmpreendimento('m'),
        tipoEmpreendimento: lerEmpreendimento('m'),
        parceiro: document.getElementById('mParceiro').value.trim(),
        responsavel: document.getElementById('mResponsavel').value.trim(),
        contatoResponsavel: document.getElementById('mResponsavel').value.trim(),
        contato: document.getElementById('mContato').value.trim(),
        protocoloInterno: document.getElementById('mProtInterno').value.trim(),
        protocolo: document.getElementById('mProtocolo').value.trim(),
        art: document.getElementById('mArt').value.trim(),
        status: document.getElementById('mStatus').value,
        orgao: document.getElementById('mOrgao').value,
        escopo: lerEscopoForm('m'),
        disciplinas: lerEscopoForm('m'),
        updatedAt: new Date().toISOString(),
        prazo: document.getElementById('mPrazo').value.trim(),
        endereco: document.getElementById('mEndereco').value.trim(),
        numero: document.getElementById('mNumero').value.trim(),
        bairro: document.getElementById('mBairro').value.trim(),
        cidade: document.getElementById('mCidade').value.trim(),
        cep: document.getElementById('mCep').value.trim(),
        lote: document.getElementById('mLote').value.trim(),
        quadra: document.getElementById('mQuadra').value.trim(),
        imobiliaria: document.getElementById('mImobiliaria').value.trim(),
        areaTerreno: document.getElementById('mArea').value.trim(),
        areaConstruida: document.getElementById('mAreaConstruida').value.trim(),
        taxaOcupacao: document.getElementById('mTO').value.trim(),
        coefAproveitamento: document.getElementById('mCA').value.trim(),
        resumo: document.getElementById('mResumo').value.trim(),
        docProtocolo: exist ? exist.docProtocolo : '',
        docEntrega: exist ? exist.docEntrega : '',
        docContrato: exist ? exist.docContrato : '',
        docProcuracao: exist ? exist.docProcuracao : ''
      };
	Object.keys(dados).forEach(campo => {
	  dados[campo] = valorSeguro(dados[campo]);
	});
	dados.renomearPastaDrive = !!(exist && dados.tituloCard.trim() !== obterTituloProjeto(exist).trim());

	const otimista = { ...(exist || {}), ...dados, id: editandoId || ('temp-' + Date.now()) };
      if (exist && Array.isArray(exist.historico)) otimista.historico = exist.historico;
      projetosGlobais = deduplicarProjetos([...projetosGlobais.filter(p => p.id !== editandoId), otimista]);
      salvarCache();
      renderizar();
      fecharModal('modalManual');
      mostrarToast('Salvando projeto...');

      const res = await postAPI({ acao: 'salvarProjeto', dados });
      if (!res.ok) throw new Error(res.erro || 'Falha ao salvar projeto.');
      await carregar(true);
      mostrarToast('Projeto salvo!');
    } catch (err) {
      projetosGlobais = deduplicarProjetos(projetosAntes);
      salvarCache();
      renderizar();
      mostrarToast('Erro: ' + err.message);
    } finally {
      salvandoManual = false;
      btn.disabled = false;
      btn.textContent = textoBotao;
    }
  }

  function mudarStatusRapido(id, novoStatus) {
    const p = projetosGlobais.find(x => x.id === id);
    if (!p || p.status === novoStatus) return;
    const antigo = p.status;
    p.status = novoStatus;
    salvarCache();
    renderizar();
    if (detalheProjetoIdAtual === id && document.getElementById('modalDetalhe').classList.contains('open')) {
      abrirDetalheProjeto(id);
    }
    mostrarToast('Etapa: ' + novoStatus);

    postAPI({ acao: 'alterarStatus', id, status: novoStatus }).then(res => {
      if (!res.ok) {
        p.status = antigo;
        renderizar();
        mostrarToast('Erro: ' + res.erro);
      } else {
        carregar(true);
      }
    });
  }

  function excluirProjeto(id) {
    const projeto = projetosGlobais.find(item => item.id === id);
    if (!projeto) return;
    projetoPendenteExclusaoId = id;
    document.getElementById('excluirNomeProjeto').textContent = obterTituloProjeto(projeto);
    document.getElementById('modalExcluir').classList.add('open');
  }

  async function confirmarExclusaoProjeto() {
    if (excluindoProjeto || !projetoPendenteExclusaoId) return;
    const id = projetoPendenteExclusaoId;
    const indice = projetosGlobais.findIndex(item => item.id === id);
    if (indice < 0) {
      fecharModal('modalExcluir');
      return;
    }

    const backup = projetosGlobais[indice];
    const btn = document.getElementById('btnConfirmarExclusao');
    excluindoProjeto = true;
    btn.disabled = true;
    btn.textContent = 'Excluindo...';
    projetosGlobais.splice(indice, 1);
    salvarCache();
    renderizar();

    try {
      const res = await postAPI({ acao: 'excluirProjeto', id });
      if (!res || !res.ok) throw new Error((res && res.erro) || 'Falha ao excluir projeto.');
      projetoPendenteExclusaoId = '';
      fecharModal('modalExcluir');
      mostrarToast('Projeto excluído.');
    } catch (err) {
      projetosGlobais.splice(Math.min(indice, projetosGlobais.length), 0, backup);
      salvarCache();
      renderizar();
      mostrarToast('Erro ao excluir: ' + err.message);
    } finally {
      excluindoProjeto = false;
      btn.disabled = false;
      btn.textContent = 'Sim, excluir projeto';
    }
  }

  function setSincronizandoUI(ativo, botaoAlvo = null) {
    const botaoPrincipal = document.getElementById('btnSincronizarDrive');
    const botao = botaoAlvo || botaoPrincipal;
    if (!botao) return;

    botao.disabled = ativo;
    const icone = botao.querySelector('.ico-sync-btn, .btn-sync-projeto svg');
    if (icone) icone.classList.toggle('girando', ativo);
    if (botao === botaoPrincipal) {
      if (botao.classList.contains('btn-icon-only')) {
        botao.title = ativo ? 'Sincronizando...' : 'Sincronizar Drive';
        botao.setAttribute('aria-label', ativo ? 'Sincronizando...' : 'Sincronizar Drive');
      } else {
        const textoBotao = Array.from(botao.childNodes).find(no => no.nodeType === Node.TEXT_NODE);
        if (textoBotao) textoBotao.nodeValue = ativo ? ' Sincronizando...' : ' Sincronizar Drive';
      }
    }
  }

  async function sincronizarProjetoEspecifico(id, btnEl = null) {
    const modalAberto = detalheProjetoIdAtual === id && document.getElementById('modalDetalhe').classList.contains('open');
    setSincronizandoUI(true, btnEl);
    try {
      const res = await postAPI({ acao: 'sincronizarPastasDrive', projetoId: id });
      if (!res || !res.ok) throw new Error((res && res.erro) || 'Falha ao sincronizar este projeto.');
      await carregar(true);
      if (modalAberto) abrirDetalheProjeto(id);
      const documentosLidos = Number(res.documentosLidos) || 0;
      const restantes = Number(res.restantes) || 0;
      const erros = Array.isArray(res.erros) ? res.erros.length : 0;
      const avisoFila = restantes > 0 ? ` • ${restantes} restante(s) na fila` : '';
      if (documentosLidos) {
        mostrarToast((erros ? `${documentosLidos} documento(s) lido(s); ${erros} erro(s).` : `${documentosLidos} documento(s) sincronizado(s).`) + avisoFila);
      } else if (erros) {
        mostrarToast(`Sincronização concluída com ${erros} erro(s).${avisoFila}`);
      } else {
        mostrarToast(`Projeto já sincronizado. Nenhum documento novo.${avisoFila}`);
      }
    } catch (err) {
      mostrarToast('Erro ao sincronizar projeto: ' + err.message);
    } finally {
      setSincronizandoUI(false, btnEl);
    }
  }

  async function sincronizarDrive() {
    setSincronizandoUI(true);
    mostrarToast('Sincronizando pastas de Projetos...');
    try {
      const res = await postAPI({ acao: 'sincronizarPastasDrive' });
      if (!res.ok) throw new Error(res.erro);
      await carregar(true);
      const pastasImportadas = Number(res.adicionados) || 0;
      const documentosLidos = Number(res.documentosLidos) || 0;
      const restantes = Number(res.restantes) || 0;
      const errosIA = Array.isArray(res.erros) ? res.erros.length : 0;
      const avisoFila = restantes > 0 ? ` • ${restantes} restante(s) na fila` : '';
      if (pastasImportadas || documentosLidos) {
        const resumo = `${pastasImportadas} pasta(s) importada(s), ${documentosLidos} documento(s) lido(s) pela IA.`;
        mostrarToast((errosIA ? `${resumo} ${errosIA} arquivo(s) com erro.` : resumo) + avisoFila);
      } else if (errosIA) {
        mostrarToast(`Sincronização concluída com ${errosIA} erro(s) na leitura de documentos.${avisoFila}`);
      } else {
        mostrarToast(`Todos os projetos já estão sincronizados!${avisoFila}`);
      }
    } catch (err) {
      mostrarToast('Erro: ' + err.message);
    } finally {
      setSincronizandoUI(false);
    }
  }

  function fecharModal(id) {
    document.getElementById(id).classList.remove('open');
    if (id === 'modalDetalhe') detalheProjetoIdAtual = '';
    if (id === 'modalExcluir' && !excluindoProjeto) projetoPendenteExclusaoId = '';
  }

  if (pinAtual) {
    const cached = lerCache();
    if (cached && cached.projetos && cached.projetos.length) {
      exibirAppAposPin(cached, false);
      carregar(true);
    } else {
      carregar();
    }
  } else {
    document.getElementById('pinScreen').style.display = 'flex';
    atualizarUIBiometria();
    document.getElementById('pinInput').focus();
  }

  document.addEventListener('click', fecharEscoposAoClicarFora);
