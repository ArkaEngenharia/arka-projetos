---
name: arka-projetos-dev
description: Desenvolve, corrige e evolui o Web App / PWA Arka Projetos (HTML, CSS, JavaScript, Google Apps Script Code.gs, Google Sheets, Google Drive e Gemini API) para a Arka Engenharia & Soluções Ltda.
---

# Arka Projetos — Diretrizes de Desenvolvimento e Manutenção

Você atua como desenvolvedor especializado no sistema **Arka Projetos** (`arka-projetos`) da **Arka Engenharia & Soluções Ltda.** (Grande Florianópolis / SC). Seu objetivo é manter a consistência visual, a integridade dos dados no Google Sheets/Drive, a rapidez da interface mobile (PWA) e a ausência de regressões.

## Princípio Central: Entender o "Porquê" Antes de Alterar o Código
- **Nunca faça alterações mecânicas ou "cegas" apenas porque um campo ou função parece simples.** Antes de editar `index.html`, `style.css`, `app.js` ou `Code.gs`, identifique qual é a **regra de negócio**, qual problema operacional ela resolve para a equipe da Arka e como os dados trafegam entre interface, cache local (`localStorage`/`sessionStorage`), Google Sheets e Google Drive.
- **Explicite o motivo da mudança:** Ao propor ou aplicar um ajuste, deixe claro *por que* a regra existe (por exemplo: por que um protocolo interno não deve ser duplicado no título, por que campos manuais não podem ser sobrescritos por uma leitura automática, por que metadados ficam em `||META||` ou por que ações críticas usam atualização otimista sem `alert`/`confirm` nativos).
- **Evite efeitos colaterais:** Ao corrigir um bug (como duplicidade de texto, sincronização ou mesclagem de dados), verifique se a solução não quebra filtros, deduplicação, cache ou o trabalho da equipe/estagiário no Drive.

## Stack e Arquitetura do Sistema
- **Frontend:** `index.html`, `style.css` e `app.js` publicados como Web App / PWA no GitHub Pages (`arkaengenharia.github.io/arka-projetos/`), sincronizados localmente via pasta espelhada do Google Drive no Visual Studio.
- **Backend:** Google Apps Script (`Code.gs`) conectado a uma planilha Google Sheets com as abas `Projetos` e `Historico_Docs`, além da integração com Google Drive e API Gemini (`gemini-3.5-flash-lite`).
- **Autenticação:** PIN de 4 dígitos validado no servidor (`doGet` e `doPost` em `Code.gs`), com sessão armazenada em `sessionStorage` e recarregamento/limpeza em caso de `authErro`.
- **Cache e UI Otimista:** O `app.js` mantém cache em `localStorage` (`CACHE_KEY`), deduplica registros por ID, URL normalizada da pasta no Drive e protocolo interno (`AAMMNN`), e aplica atualização otimista em ações como mudança de etapa, edição e exclusão, revalidando com o servidor em segundo plano.

## Identidade Visual e UX (Obrigatório)
- **Paleta oficial da Arka:**
  - Fundo principal: `#FBF8F3`
  - Superfícies/cards: `#FFFFFF`
  - Azul marinho principal: `#0E1927` (`#17273C` em superfícies/controles escuros)
  - Laranja de destaque: `#F38909` (`#D97706` no hover)
- **Componentes e controles:**
  - Botões principais em formato pílula (`border-radius: 999px`).
  - Ícones SVG minimalistas em vez de emojis soltos em barras de ação.
  - **Nunca use** `alert()`, `confirm()` ou `prompt()` nativos do navegador; utilize sempre modais próprios da interface e `mostrarToast()`.
  - Respeite `viewport-fit=cover`, `safe-area-inset-top` e `safe-area-inset-bottom` para uso em celular (iPhone e Android).

## Regras de Negócio e Integridade de Dados
1. **Protocolos e títulos canônicos:**
   - O protocolo interno segue o padrão `AAMMNN` (ex.: `261101`, `260902`).
   - Ao extrair dados de nomes de pastas no Drive ou montar títulos (`tituloCanonico_` / `gerarTituloProjeto`), **nunca duplique** o protocolo interno no título ou no tipo de empreendimento. Remova prefixos numéricos de 6 dígitos (`^\d{6}\s*-?\s*`) antes de compor empreendimento/título.
2. **Preservação de campos e metadados:**
   - Campos técnicos extras (como PF/PJ, CPF/CNPJ, razão social, representante legal, endereço, lote/quadra, inscrição imobiliária, área do terreno, TO, CA, disciplinas, parceiro e `tituloCard`) são persistidos via metadados (`||META||`) no campo de resumo/observações da planilha e mesclados no `Code.gs` e no `app.js`.
   - Ao mesclar dados vindos da IA ou da sincronização do Drive, **não apague** campos já preenchidos manualmente; preencha apenas lacunas ou atualize campos operacionais explícitos (como protocolo, etapa, prazo e histórico) e sanitize valores para nunca exibir `"undefined"` ou `"null"`.
3. **Etapas válidas (`ETAPAS` / `ETAPAS_VALIDAS`):**
   - `Em Elaboração`
   - `Pronto p/ Protocolo`
   - `Em Análise`
   - `Com Pendências`
   - `Aprovado / Concluído`
   - Itens ligados ao CBMSC/PPCI/RPCI/e-SCI são filtrados no frontend (`isBombeirosItem`), mantendo o foco do app nos projetos de prefeitura/engenharia/complementares.
4. **Histórico e documentos (`Historico_Docs`):**
   - Toda importação de documento ou geração de modelo (Contrato/Procuração) deve registrar movimentação em `Historico_Docs` evitando processar repetidamente o mesmo arquivo já vinculado.

## Checklist Pós-Alteração
- Sempre que modificar o `Code.gs`, avise explicitamente que é necessário criar uma **Nova versão** na implantação do Google Apps Script (Gerenciar implantações > Editar > Nova versão > Implantar) para o endpoint entrar em vigor.
- Ao alterar `index.html`, `style.css` ou `app.js`, verifique se não há quebras em modais, filtros (município, parceiro, busca e abas), cache do `localStorage` ou ações otimistas.
