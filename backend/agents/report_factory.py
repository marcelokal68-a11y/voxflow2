import logging
import json
import asyncio
from typing import Dict, Any, Optional, List, TypedDict
from langchain_openai import ChatOpenAI
from langchain_core.messages import SystemMessage, HumanMessage
from langgraph.graph import StateGraph, START, END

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
    user_role: str

    # Intermediários
    sanitized_transcription: str
    pii_metrics: Dict[str, int]
    retrieved_knowledge: str
    key_terms: str
    templates: List[Dict[str, Any]]  # [{"name": "...", "prompt_template": "..."}]

    # Outputs
    generated_reports: Dict[str, Any]


# ============================================================
# Fábrica Dinâmica de Relatórios
# ============================================================
class ReportFactoryGraph:
    """
    Orquestrador LangGraph com fluxo dinâmico One-to-Many:
    Transcrição → Sanitização → RAG → Geração Paralela Dinâmica (via async gather)
    """

    def __init__(self):
        self.has_key = bool(settings.OPENAI_API_KEY)
        self.llm = ChatOpenAI(
            temperature=0.3,
            model="gpt-4o-mini",
            openai_api_key=settings.OPENAI_API_KEY or "dummy-key",
        ) if self.has_key else None
        self.retriever = ClinicalKnowledgeRetriever()
        self._use_mock = not self.has_key

    async def _acall_llm(self, system: str, user: str = "") -> str:
        """Wrapper async com fallback mock"""
        if self._use_mock or self.llm is None:
            await asyncio.sleep(1) # simulate latency
            return f"[MOCK — configure OPENAI_API_KEY]\nPrompt: {system[:150]}..."
        try:
            messages = [SystemMessage(content=system)]
            if user:
                messages.append(HumanMessage(content=user))
            response = await self.llm.ainvoke(messages)
            return response.content
        except Exception as e:
            logger.error(f"Erro LLM async: {e}")
            return f"[ERRO LLM: {str(e)}]"

    # ---- Nó 1: Sanitização PII ----
    def pii_scrubber_node(self, state: ReportState) -> Dict:
        raw_text = state.get("transcription", "")
        sanitized, metrics = PIISanitizer.sanitize(raw_text)
        logger.info(f"[PII] Mascarados: {metrics}")
        return {"sanitized_transcription": sanitized, "pii_metrics": metrics}

    # ---- Nó 2: Extração de Termos-Chave ----
    async def extract_terms_node(self, state: ReportState) -> Dict:
        text = state["sanitized_transcription"]
        system = (
            "Você é um assistente médico especializado. "
            "Extraia de 3 a 5 termos clínicos chaves (diagnósticos, sintomas ou condições) "
            "do texto abaixo, separados por vírgula. Responda APENAS com os termos.\n\n"
            f"Transcrição: {text}"
        )
        terms = await self._acall_llm(system) if not self._use_mock else "hipertensão, diabetes, cefaleia"
        return {"key_terms": terms}

    # ---- Nó 3: Busca RAG (Pode ser síncrono, Pinecone cliente padrão bloqueia, mas ok para proof) ----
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

    # ---- Nó 4: Geração Multi-Prompt Dinâmica ----
    async def generate_dynamic_reports_node(self, state: ReportState) -> Dict:
        text = state["sanitized_transcription"]
        context = state.get("retrieved_knowledge", "")
        templates = state.get("templates", [])

        if not templates:
            return {"generated_reports": {"Aviso": "Nenhum template encontrado para o cargo/profissão."}}

        async def _generate_one(tpl: Dict) -> tuple[str, str]:
            # Substitui as variáveis no prompt
            prompt = tpl["prompt_template"]
            prompt = prompt.replace("{transcription}", text)
            prompt = prompt.replace("{rag_context}", context)
            
            resp = await self._acall_llm(prompt)
            # Tentar parse JSON caso a saida solicitada seja JSON
            try:
                parsed = json.loads(resp)
                return tpl["name"], parsed
            except Exception:
                return tpl["name"], resp

        # Paraleliza as chamadas ao LLM para todos os templates do usuario
        tasks = [_generate_one(tpl) for tpl in templates]
        results = await asyncio.gather(*tasks, return_exceptions=True)

        reports = {}
        for idx, res in enumerate(results):
            if isinstance(res, Exception):
                logger.error(f"Erro em template {templates[idx]['name']}: {res}")
                reports[templates[idx]["name"]] = f"[ERRO]: {str(res)}"
            else:
                key, val = res
                reports[key] = val

        return {"generated_reports": reports}


    # ============================================================
    # Construção do Grafo LangGraph
    # ============================================================
    def build_graph(self):
        builder = StateGraph(ReportState)

        builder.add_node("PII_Sanitization", self.pii_scrubber_node)
        builder.add_node("Term_Extraction", self.extract_terms_node)
        builder.add_node("RAG_Search", self.retrieve_rag_node)
        builder.add_node("Dynamic_Generation", self.generate_dynamic_reports_node)

        builder.add_edge(START, "PII_Sanitization")
        builder.add_edge("PII_Sanitization", "Term_Extraction")
        builder.add_edge("Term_Extraction", "RAG_Search")
        builder.add_edge("RAG_Search", "Dynamic_Generation")
        builder.add_edge("Dynamic_Generation", END)

        return builder.compile()

    async def aprocess(self, transcription: str, tenant_id: str, user_role: str, templates: List[Dict], patient_info: Dict = None) -> Dict:
        """Interface async para processar transcrição dinamicamente."""
        graph = self.build_graph()
        initial_state = {
            "transcription": transcription,
            "tenant_id": tenant_id,
            "patient_info": patient_info or {},
            "user_role": user_role,
            "sanitized_transcription": "",
            "pii_metrics": {},
            "retrieved_knowledge": "",
            "key_terms": "",
            "templates": templates,
            "generated_reports": {},
        }
        # invoke ou ainvoke para modo async
        result = await graph.ainvoke(initial_state)
        return result
