"""
VoxFlow2 — Report Factory API
FastAPI backend com endpoints de webhook, transcrição, RAG e health check.
"""
import logging
import uuid
from contextlib import asynccontextmanager
from typing import Optional, List, Dict, Any

from fastapi import FastAPI, HTTPException, UploadFile, File, Form, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from core.config import settings
from agents.tools.transcriber import AudioTranscriber
from agents.tools.pii_sanitizer import PIISanitizer
from agents.report_factory import ReportFactoryGraph
from agents.rag.retriever import ClinicalKnowledgeRetriever

# =====================================================
# Logging
# =====================================================
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s — %(name)s — %(levelname)s — %(message)s"
)
logger = logging.getLogger("voxflow")


# =====================================================
# Lifespan (startup/shutdown)
# =====================================================
@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info(f"🚀 {settings.PROJECT_NAME} v{settings.VERSION} iniciado")
    logger.info(f"   Ambiente: {settings.ENVIRONMENT}")
    logger.info(f"   Pinecone Index: {settings.PINECONE_INDEX_NAME}")
    logger.info(f"   OpenAI: {'✓ configurado' if settings.OPENAI_API_KEY else '⚠ não configurado (modo mock)'}")
    yield
    logger.info("👋 Servidor encerrado")


# =====================================================
# App
# =====================================================
app = FastAPI(
    title=settings.PROJECT_NAME,
    description=(
        "API para orquestração clínica — transcrição de áudio, sanitização LGPD, "
        "busca RAG em base clínica (Harrison, Merck, CID-10) e geração de múltiplos relatórios."
    ),
    version=settings.VERSION,
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# =====================================================
# Schemas
# =====================================================
class MedicalEvent(BaseModel):
    audio_url: Optional[str] = None
    transcription: Optional[str] = None  # aceitar texto direto também
    tenant_id: str
    patient_id: Optional[str] = None
    user_id: Optional[str] = None
    metadata: Optional[Dict[str, Any]] = None


class RAGQueryRequest(BaseModel):
    query: str
    tenant_id: Optional[str] = None
    top_k: int = 5
    category: Optional[str] = None


class TenantProtocolRequest(BaseModel):
    title: str
    content: str
    tenant_id: str
    category: str = "protocolo-local"
    icd10: str = "Z00"


class SanitizeRequest(BaseModel):
    text: str


# =====================================================
# ENDPOINTS
# =====================================================

@app.get("/", tags=["root"])
async def root():
    return {
        "service": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "status": "online",
        "docs": "/docs",
    }


@app.get("/health", tags=["monitoring"])
async def health_check():
    """Verificação de saúde do serviço."""
    return {
        "status": "ok",
        "service": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "environment": settings.ENVIRONMENT,
        "openai_configured": bool(settings.OPENAI_API_KEY),
        "pinecone_configured": bool(settings.PINECONE_API_KEY),
    }


# -----------------------------------------------
# WEBHOOK principal
# -----------------------------------------------
@app.post("/webhook/medical-encounter", tags=["webhook"])
async def process_encounter(event: MedicalEvent):
    """
    Webhook principal — One-to-Many Report Factory.
    Aceita URL de áudio OU texto direto (transcription).
    Pode ser chamado pelo App, Frontend, N8N ou Lovable.
    """
    encounter_id = str(uuid.uuid4())
    logger.info(f"[WEBHOOK] Encontro iniciado: {encounter_id} | tenant: {event.tenant_id}")

    # Obter transcrição
    if event.transcription:
        transcription = event.transcription
    elif event.audio_url:
        transcription = AudioTranscriber.transcribe(event.audio_url)
    else:
        raise HTTPException(
            status_code=422,
            detail="Forneça 'audio_url' ou 'transcription' no payload."
        )

    # Processar com o grafo
    factory = ReportFactoryGraph()
    results = factory.process(
        transcription=transcription,
        tenant_id=event.tenant_id,
        patient_info={"id": event.patient_id},
    )

    logger.info(f"[WEBHOOK] Encontro processado: {encounter_id}")

    return {
        "encounter_id": encounter_id,
        "status": "success",
        "tenant_id": event.tenant_id,
        "pii_sanitization": results.get("pii_metrics", {}),
        "outputs": {
            "anamnese_exame_fisico": results.get("anamnesis_and_exam"),
            "raciocinio_clinico": results.get("clinical_reasoning"),
            "pedidos_e_encaminhamentos": results.get("orders_and_referrals"),
            "orientacoes_paciente": results.get("patient_orientations"),
            "carta_encaminhamento": results.get("referral_letter"),
        },
        "rag_used": bool(results.get("retrieved_knowledge")),
    }


# -----------------------------------------------
# Upload de áudio (Whisper)
# -----------------------------------------------
@app.post("/api/v1/transcribe", tags=["transcription"])
async def transcribe_audio(
    file: UploadFile = File(...),
    tenant_id: str = Form(...),
    generate_report: bool = Form(False),
):
    """
    Upload de arquivo de áudio para transcrição via Whisper.
    Opcionalmente gera relatórios completos após a transcrição.
    """
    allowed_types = ["audio/mpeg", "audio/mp4", "audio/wav", "audio/webm", "audio/ogg"]
    if file.content_type not in allowed_types:
        raise HTTPException(status_code=415, detail=f"Tipo de arquivo não suportado: {file.content_type}")

    file_bytes = await file.read()
    logger.info(f"[TRANSCRIBE] Arquivo recebido: {file.filename} ({len(file_bytes)} bytes)")

    transcription = await AudioTranscriber.transcribe_file(file_bytes, file.filename)

    result: Dict = {"transcription": transcription}

    if generate_report:
        factory = ReportFactoryGraph()
        reports = factory.process(transcription, tenant_id)
        result["reports"] = {
            "anamnese_exame_fisico": reports.get("anamnesis_and_exam"),
            "raciocinio_clinico": reports.get("clinical_reasoning"),
            "pedidos_e_encaminhamentos": reports.get("orders_and_referrals"),
            "orientacoes_paciente": reports.get("patient_orientations"),
            "carta_encaminhamento": reports.get("referral_letter"),
        }
        result["pii_metrics"] = reports.get("pii_metrics", {})

    return result


# -----------------------------------------------
# RAG — Consulta direta à base de conhecimento
# -----------------------------------------------
@app.post("/api/v1/rag/search", tags=["rag"])
async def search_clinical_knowledge(request: RAGQueryRequest):
    """
    Consulta a base de conhecimento clínico (Harrison, Merck, CID-10, protocolos locais).
    """
    retriever = ClinicalKnowledgeRetriever()
    docs = retriever.retrieve_by_text(
        query=request.query,
        tenant_id=request.tenant_id,
        top_k=request.top_k,
        category=request.category,
    )
    return {
        "query": request.query,
        "results_count": len(docs),
        "results": docs,
    }


@app.post("/api/v1/rag/protocol", tags=["rag"])
async def add_tenant_protocol(request: TenantProtocolRequest):
    """
    Adiciona um protocolo clínico próprio do tenant/hospital à base de conhecimento.
    """
    retriever = ClinicalKnowledgeRetriever()
    protocol_id = str(uuid.uuid4())[:8]
    success = retriever.upsert_tenant_protocol(
        protocol_id=protocol_id,
        title=request.title,
        content=request.content,
        tenant_id=request.tenant_id,
        category=request.category,
        icd10=request.icd10,
    )
    if not success:
        raise HTTPException(status_code=500, detail="Erro ao inserir protocolo.")
    return {
        "status": "success",
        "message": f"Protocolo '{request.title}' adicionado com sucesso.",
        "protocol_id": f"{request.tenant_id}-{protocol_id}",
    }


# -----------------------------------------------
# Sanitização LGPD
# -----------------------------------------------
@app.post("/api/v1/sanitize", tags=["lgpd"])
async def sanitize_text(request: SanitizeRequest):
    """
    Endpoint de teste de sanitização LGPD.
    Retorna texto com PII mascarada e métricas.
    """
    sanitized, metrics = PIISanitizer.sanitize(request.text)
    return {
        "original_length": len(request.text),
        "sanitized_text": sanitized,
        "pii_found": metrics,
        "total_pii_removed": sum(metrics.values()),
    }


# -----------------------------------------------
# Geração de relatório a partir de texto
# -----------------------------------------------
@app.post("/api/v1/report/from-text", tags=["reports"])
async def generate_report_from_text(event: MedicalEvent):
    """
    Gera todos os relatórios clínicos a partir de texto de transcrição.
    Alternativa ao webhook para uso direto pelo frontend.
    """
    if not event.transcription:
        raise HTTPException(status_code=422, detail="Campo 'transcription' é obrigatório.")

    factory = ReportFactoryGraph()
    results = factory.process(
        transcription=event.transcription,
        tenant_id=event.tenant_id,
        patient_info={"id": event.patient_id},
    )

    return {
        "encounter_id": str(uuid.uuid4()),
        "status": "success",
        "pii_sanitization": results.get("pii_metrics", {}),
        "sanitized_text": results.get("sanitized_transcription"),
        "key_terms": results.get("key_terms"),
        "rag_context_used": bool(results.get("retrieved_knowledge")),
        "reports": {
            "anamnese_exame_fisico": results.get("anamnesis_and_exam"),
            "raciocinio_clinico": results.get("clinical_reasoning"),
            "pedidos_e_encaminhamentos": results.get("orders_and_referrals"),
            "orientacoes_paciente": results.get("patient_orientations"),
            "carta_encaminhamento": results.get("referral_letter"),
        },
    }
