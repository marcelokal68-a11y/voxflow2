# 🏥 VoxFlow2 — Report Factory AI

> **SaaS Médico AI-Driven** — Transforma áudio de consultas em múltiplos relatórios clínicos estruturados, com RAG sobre Harrison, Merck, CID-10 e protocolos locais. Multi-tenant, LGPD-by-design.

[![Backend](https://img.shields.io/badge/backend-FastAPI-009688?logo=fastapi)](https://fastapi.tiangolo.com)
[![Frontend](https://img.shields.io/badge/frontend-Next.js-black?logo=next.js)](https://nextjs.org)
[![RAG](https://img.shields.io/badge/RAG-Pinecone-6366f1?logo=pinecone)](https://pinecone.io)
[![AI](https://img.shields.io/badge/AI-LangGraph-ff6b35)](https://langchain-ai.github.io/langgraph)
[![LGPD](https://img.shields.io/badge/compliance-LGPD-22c55e)](https://www.gov.br/cidadania/pt-br/acesso-a-informacao/lgpd)

---

## 🏗️ Arquitetura

```
consulta (áudio/texto)
       │
       ▼
 [Whisper STT]          ← OpenAI Whisper API
       │
       ▼
 [PII Sanitizer]        ← LGPD: remove CPF, telefone, e-mail...
       │
       ▼
 [Term Extractor]       ← LLM extrai termos clínicos chave
       │
       ▼
 [RAG — Pinecone]       ← Busca semântica: Harrison, Merck, CID-10
       │
    ┌──┴────────────────────────────────────────────┐
    │  Fan-out paralelo (LangGraph One-to-Many)      │
    ├──────────────────────────────────────────────┤
    ▼           ▼           ▼           ▼          ▼
[Anamnese] [Raciocínio] [Pedidos] [Carta pac.] [Encaminhamento]
```

## 📦 Stack Tecnológica

| Camada | Tecnologia |
|--------|-----------|
| Backend | FastAPI + Python 3.11 |
| Orquestração IA | LangGraph (grafo One-to-Many) |
| LLM | OpenAI GPT-4o-mini (configurável) |
| STT | OpenAI Whisper API |
| Vector DB | Pinecone serverless (integrated inference: multilingual-e5-large) |
| Frontend | Next.js 16 + Tailwind CSS + shadcn/ui |
| Banco de dados | PostgreSQL + SQLAlchemy async |
| Compliance | LGPD (PII Sanitizer por regex) |

---

## 🚀 Como Iniciar

### Pré-requisitos
- Python 3.11+
- Node.js 18+
- PostgreSQL (opcional — backend funciona sem para os relatórios)
- Chaves de API: OpenAI e Pinecone

### 1. Backend

```bash
cd backend

# Criar ambiente virtual
python -m venv venv
source venv/bin/activate  # Windows: venv\Scripts\activate

# Instalar dependências
pip install -r requirements.txt

# Configurar variáveis de ambiente
cp .env.example .env
# Edite .env e adicione OPENAI_API_KEY e PINECONE_API_KEY

# Iniciar servidor
uvicorn main:app --reload --port 8000
```

O backend estará disponível em: **http://localhost:8000**
- Documentação Swagger: http://localhost:8000/docs
- Documentação ReDoc: http://localhost:8000/redoc

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

O frontend estará disponível em: **http://localhost:3005**

---

## 🔗 Endpoints da API

| Método | Endpoint | Descrição |
|--------|----------|-----------|
| `GET` | `/health` | Health check |
| `POST` | `/webhook/medical-encounter` | Webhook principal (audio_url ou transcription) |
| `POST` | `/api/v1/report/from-text` | Gerar relatórios a partir de texto |
| `POST` | `/api/v1/transcribe` | Upload de áudio (Whisper) |
| `POST` | `/api/v1/rag/search` | Consultar base de conhecimento clínico |
| `POST` | `/api/v1/rag/protocol` | Adicionar protocolo local do tenant |
| `POST` | `/api/v1/sanitize` | Testar sanitização LGPD |

### Exemplo — Webhook
```bash
curl -X POST http://localhost:8000/webhook/medical-encounter \
  -H "Content-Type: application/json" \
  -d '{
    "transcription": "Paciente 52 anos, hipertenso...",
    "tenant_id": "hospital-abc",
    "patient_id": "PAC-001"
  }'
```

### Exemplo — Busca RAG
```bash
curl -X POST http://localhost:8000/api/v1/rag/search \
  -H "Content-Type: application/json" \
  -d '{"query": "tratamento hipertensão arterial", "top_k": 3}'
```

---

## 🧬 Base de Conhecimento Clínico (Pinecone)

O índice `clinical-knowledge` está pre-populado com:

| Fonte | Conteúdo |
|-------|----------|
| Harrison's Internal Medicine (21ª Ed.) | HAS, DM2, IC, Hipotireoidismo, DRGE, Asma, Pneumonia |
| Merck Manual | Anemia Ferropriva, Cefaleia/Migranea |
| CID-10 OMS | Referência de codificação diagnóstica |

Você pode adicionar protocolos locais do seu hospital via `/api/v1/rag/protocol`.

---

## 🔒 Conformidade LGPD

O módulo `PIISanitizer` detecta e mascara automaticamente:
- CPF (formatos com e sem pontuação)
- RG
- Telefones
- E-mails
- Datas de nascimento
- Cartões de crédito

**Nenhum dado sensível chega ao LLM sem passar pelo sanitizador.**

---

## 🏢 Multi-Tenancy

A arquitetura suporta hierarquia: **Holding > Unidade > Profissional**

- Cada tenant tem isolamento lógico no Pinecone (via `tenant_id` nos metadados)
- Documentos `global` são compartilhados por todos os tenants
- Protocolos `local` são visíveis apenas ao tenant que os inseriu

---

## 📱 Acompanhar de Outro Computador

1. **GitHub** (este repositório) — veja o código e histórico de commits
2. **Swagger UI** — acesse http://IP_DO_MAC:8000/docs na rede local
3. **Frontend** — acesse http://IP_DO_MAC:3005 na rede local

Para expor publicamente (temporário):
```bash
# Instale ngrok
npx ngrok http 8000  # exposição do backend
npx ngrok http 3005  # exposição do frontend
```

---

## 🗺️ Roadmap

- [ ] Migração real de banco de dados (Alembic)
- [ ] Autenticação JWT por tenant
- [ ] Dashboard de analytics por Holding/Unidade
- [ ] Integração N8N para automação de workflows
- [ ] App mobile (React Native)
- [ ] Enriquecimento da base RAG (Cecil, UpToDate, protocolos SBEM, SBC...)
- [ ] Export PDF dos relatórios
- [ ] Assinatura digital médica (CFM)

---

## 📄 Licença

Propriedade de Marcelo Kalichsztein. Todos os direitos reservados.
