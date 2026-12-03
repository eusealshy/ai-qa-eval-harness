# Cola de Entrevista (1 Página Simples) — `ai-qa-eval-harness`

> Leia antes da entrevista. Explica em português simples como você garante qualidade em respostas de IA e agentes antes de ir pra produção!

---

## 1. Explicação de 30 segundos ("O que é esse AI QA Eval Harness?")

> "Quando a gente coloca IA ou agentes para responder clientes ou gerar relatórios de QA, uma mudança pequena no prompt pode fazer a IA inventar um link que não existe, quebrar um JSON ou vazar informação sensível. Eu criei um painel de avaliação offline que compara a versão antiga (Baseline) com a versão nova (Candidate) em 8 casos reais de suporte Web2/Web3 e QA, checando fidelidade aos fatos, links oficiais, formato JSON e tentativa de prompt injection, e ainda deixando um QA humano dar o veto final (Human-in-the-Loop) antes de liberar o deploy."

---

## 2. Perguntas que recrutador ou Tech Lead mais faz (e resposta curta)

- **"Por que ele é offline e determinístico em vez de chamar outra IA para julgar?"**
  > "Porque chamar outra IA no CI custa dinheiro, varia a nota entre uma rodada e outra e pode falhar por limite de API. Com regras determinísticas em cima de um dataset fixo (Golden Dataset), o teste roda em menos de 100 milissegundos e dá sempre o mesmo resultado confiável no Pull Request."

- **"Como funciona o Release Gate (`PASS / BLOCK`)?"**
  > "Ele só libera (`PASS`) se tiver zero regressão comparado com a versão anterior, zero falha de segurança/prompt injection, zero rejeição humana e pelo menos 85% de aprovação. Se um único teste de segurança falhar ou um QA humano marcar `Flag / Reject`, o gate trava em `BLOCK` na hora."

- **"Qual o papel do Human-in-the-Loop (HITL) nisso?"**
  > "Automação pega erro objetivo rápido (link falso, JSON quebrado, vazamento), mas o olho humano de QA pega tom errado ou detalhe de negócio. No painel, o humano tem poder de veto real sobre a liberação."

- **"Como isso conecta com sua experiência real?"**
  > "Na Triadmarkets eu validava 15+ PRs por dia antes de ir pra produção e hoje uso agentes de IA e MCP no meu fluxo de trabalho. Esse projeto junta o meu hábito de PR Gatekeeping com a necessidade real de testar IA sem depender de achismo."

---

## 3. Pontos de atenção (transparência total — zero Zona Vermelha)

- **Se perguntarem se usa modelos pagos ou banco de dados:** diga direto: *"Não, os outputs de Baseline e Candidate ficam num dataset local controlado de propósito para qualquer pessoa conseguir clonar, rodar `npm test` e auditar a lógica de avaliação sem precisar de chave paga."*
- **Números exatos:** **8 casos reais** no Golden Dataset, **4 regras automáticas** (Groundedness, Link Integrity, JSON Schema, Prompt-Injection Safety), **veto Human-in-the-Loop** e **15 testes automatizados** passando 100% no CI (incluindo proteção contra path traversal codificado no servidor local).
