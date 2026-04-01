import logging
from typing import Dict, Any, Optional, List
from langchain_openai import ChatOpenAI
from langchain_core.messages import SystemMessage, HumanMessage
from langgraph.graph import StateGraph, START, END
from typing import TypedDict

from agents.tools.pii_sanitizer import PIISanitizer
from agents.rag.retriever import ClinicalKnowledgeRetriever
from core.config import settings

logger = logging.getLogger(__name__)


# ============================================================
# Estado do Grafo
# ============================================================
class ReportState(TypedDict):
    # Inputs
    transcription: str
    tenant_id: str
    patient_info: Dict[str, Any]

    # Intermediários
    sanitized_transcription: str
    pii_metrics: Dict[str, int]
    retrieved_knowledge: str
    key_terms: str

    # Outputs (One-to-Many)
    anamnesis_and_exam: Dict[str, Any]
    clinical_reasoning: str
    orders_and_referrals: Dict[str, Any]
    patient_orientations: str
    referral_letter: str
    differential_diagnoses: List[str]


# ============================================================
# Fábrica de Relatórios
# ============================================================
class ReportFactoryGraph:
    """
    Orquestrador LangGraph com fluxo One-to-Many:
    Transcrição → Sanitização PII → RAG → 5 saídas paralelas
    """

    def __init__(self):
        has_key = bool(settings.OPENAI_API_KEY)
        self.llm = ChatOpenAI(
            temperature=0.3,
            model="gpt-4o-mini",  # mais rápido/barato; trocar para gpt-4o em produção
            openai_api_key=settings.OPENAI_API_KEY or "dummy-key",
        ) if has_key else None
        self.retriever = ClinicalKnowledgeRetriever()
        self._use_mock = not has_key

    def _call_llm(self, system: str, user: str = "") -> str:
        """Wrapper seguro com fallback para mock."""
        if self._use_mock or self.llm is None:
            return f"[MOCK — configure OPENAI_API_KEY para resposta real]\n\nPrompt enviado:\n{system[:200]}..."
        try:
            messages = [SystemMessage(content=system)]
            if user:
                messages.append(HumanMessage(content=user))
            response = self.llm.invoke(messages)
            return response.content
        except Exception as e:
            logger.error(f"Erro LLM: {e}")
            return f"[ERRO LLM: {str(e)}]"

    # ---- Nó 1: Sanitização PII ----
    def pii_scrubber_node(self, state: ReportState) -> Dict:
        raw_text = state.get("transcription", "")
        sanitized, metrics = PIISanitizer.sanitize(raw_text)
        logger.info(f"[PII] Mascarados: {metrics}")
        return {"sanitized_transcription": sanitized, "pii_metrics": metrics}

    # ---- Nó 2: Extração de Termos-Chave ----
    def extract_terms_node(self, state: ReportState) -> Dict:
        text = state["sanitized_transcription"]
        system = (
            "Você é um assistente médico especializado. "
            "Extraia de 3 a 5 termos clínicos chaves (diagnósticos, sintomas ou condições) "
            "do texto abaixo, separados por vírgula. Responda APENAS com os termos, sem explicações.\n\n"
            f"Transcrição: {text}"
        )
        terms = self._call_llm(system) if not self._use_mock else "hipertensão, diabetes, cefaleia"
        return {"key_terms": terms}

    # ---- Nó 3: Busca RAG ----
    def retrieve_rag_node(self, state: ReportState) -> Dict:
        terms = state.get("key_terms", "")
        tenant_id = state.get("tenant_id")
        docs = self.retriever.retrieve_by_text(
            query=terms,
            tenant_id=tenant_id,
            top_k=4,
        )
        context = self.retriever.format_for_prompt(docs)
        return {"retrieved_knowledge": context}

    # ---- Nó 4A: Anamnese e Exame Físico ----
    def generate_anamnesis_node(self, state: ReportState) -> Dict:
        text = state["sanitized_transcription"]
        system = f"""Você é um médico especialista clínico. Com base na transcrição da consulta abaixo,
gere uma anamnese estruturada e concisa no formato JSON com os campos:
- queixa_principal
- historia_doenca_atual
- antecedentes_pessoais
- medicacoes_em_uso
- exame_fisico (achados relevantes)
- hipoteses_diagnosticas_iniciais

Responda APENAS com JSON válido, sem markdown.

TRANSCRIÇÃO:
{text}"""
        response = self._call_llm(system)

        # Tenta parsear JSON, senão retorna como texto
        import json
        try:
            parsed = json.loads(response)
        except Exception:
            parsed = {"resumo_livre": response}

        return {"anamnesis_and_exam": parsed}

    # ---- Nó 4B: Raciocínio Clínico + Condutas ----
    def generate_reasoning_node(self, state: ReportState) -> Dict:
        text = state["sanitized_transcription"]
        context = state.get("retrieved_knowledge", "")

        system = f"""Você é um médico clínico experiente. Com base nas diretrizes clínicas abaixo e na consulta transcrita,
forneça um raciocínio clínico detalhado incluindo:
1. Análise do caso
2. Diagnóstico mais provável e diferenciais
3. Condutas recomendadas baseadas em evidências
4. Monitoramento e seguimento

DIRETRIZES CLÍNICAS RECUPERADAS:
{context}

CONSULTA:
{text}"""
        response = self._call_llm(system)
        return {"clinical_reasoning": response}

    # ---- Nó 4C: Pedidos de Exame e Encaminhamentos ----
    def generate_orders_node(self, state: ReportState) -> Dict:
        text = state["sanitized_transcription"]
        system = f"""Você é um médico assistente. Com base na consulta abaixo, liste:
1. Exames laboratoriais solicitados (com justificativa breve)
2. Exames de imagem solicitados (com justificativa breve)
3. Encaminhamentos para especialistas mencionados

Responda em JSON com campos: exames_laboratoriais (array), exames_imagem (array), encaminhamentos (array).
Cada item deve ter: nome e justificativa.

Responda APENAS com JSON válido.

CONSULTA:
{text}"""
        response = self._call_llm(system)

        import json
        try:
            parsed = json.loads(response)
        except Exception:
            parsed = {"pedidos_livres": response}

        return {"orders_and_referrals": parsed}

    # ---- Nó 4D: Orientações ao Paciente ----
    def generate_orientations_node(self, state: ReportState) -> Dict:
        text = state["sanitized_transcription"]
        system = f"""Você é um médico cuidadoso e empático. Com base na consulta abaixo,
escreva uma carta de orientação para o paciente em linguagem simples e acolhedora.
Inclua: diagnóstico em linguagem acessível, cuidados em casa, medicamentos (se mencionados),
sinais de alerta para buscar emergência e data estimada de retorno.

CONSULTA:
{text}"""
        response = self._call_llm(system)
        return {"patient_orientations": response}

    # ---- Nó 4E: Carta de Encaminhamento ----
    def generate_referral_letter_node(self, state: ReportState) -> Dict:
        text = state["sanitized_transcription"]
        system = f"""Você é um médico redigindo uma carta de encaminhamento formal para outro especialista.
Com base na consulta abaixo, identifique se há menção a outro profissional e redija
uma carta profissional, objetiva e cordial incluindo: resumo do caso, hipótese diagnóstica,
exames realizados e motivo do encaminhamento. Se não houver encaminhamento mencionado, diga "N/A".

CONSULTA:
{text}"""
        response = self._call_llm(system)
        return {"referral_letter": response}

    # ============================================================
    # Construção do Grafo LangGraph
    # ============================================================
    def build_graph(self):
        builder = StateGraph(ReportState)

        # Nós sequenciais
        builder.add_node("PII_Sanitization", self.pii_scrubber_node)
        builder.add_node("Term_Extraction", self.extract_terms_node)
        builder.add_node("RAG_Search", self.retrieve_rag_node)

        # Nós paralelos (One-to-Many)
        builder.add_node("Anamnesis", self.generate_anamnesis_node)
        builder.add_node("Clinical_Reasoning", self.generate_reasoning_node)
        builder.add_node("Orders_Referrals", self.generate_orders_node)
        builder.add_node("Patient_Orientations", self.generate_orientations_node)
        builder.add_node("Referral_Letter", self.generate_referral_letter_node)

        # Fluxo sequencial
        builder.add_edge(START, "PII_Sanitization")
        builder.add_edge("PII_Sanitization", "Term_Extraction")
        builder.add_edge("Term_Extraction", "RAG_Search")

        # Fan-out paralelo a partir do RAG
        builder.add_edge("RAG_Search", "Anamnesis")
        builder.add_edge("RAG_Search", "Clinical_Reasoning")
        builder.add_edge("RAG_Search", "Orders_Referrals")
        builder.add_edge("RAG_Search", "Patient_Orientations")
        builder.add_edge("RAG_Search", "Referral_Letter")

        # Todos convergem para END
        builder.add_edge("Anamnesis", END)
        builder.add_edge("Clinical_Reasoning", END)
        builder.add_edge("Orders_Referrals", END)
        builder.add_edge("Patient_Orientations", END)
        builder.add_edge("Referral_Letter", END)

        return builder.compile()

    def process(self, transcription: str, tenant_id: str, patient_info: Dict = None) -> Dict:
        """Interface simplificada para processar uma transcrição."""
        graph = self.build_graph()
        initial_state = {
            "transcription": transcription,
            "tenant_id": tenant_id,
            "patient_info": patient_info or {},
            "sanitized_transcription": "",
            "pii_metrics": {},
            "retrieved_knowledge": "",
            "key_terms": "",
            "anamnesis_and_exam": {},
            "clinical_reasoning": "",
            "orders_and_referrals": {},
            "patient_orientations": "",
            "referral_letter": "",
            "differential_diagnoses": [],
        }
        return graph.invoke(initial_state)
