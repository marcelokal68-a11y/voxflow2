import logging
from typing import List, Dict, Any, Optional
from pinecone import Pinecone
from core.config import settings

logger = logging.getLogger(__name__)


class ClinicalKnowledgeRetriever:
    """
    Busca conhecimento clínico no Pinecone com filtering por tenant.
    O índice 'clinical-knowledge' usa integrated inference (multilingual-e5-large),
    permitindo busca por texto diretamente, sem precisar gerar embeddings localmente.
    """

    def __init__(self):
        self.index_name = settings.PINECONE_INDEX_NAME
        self.namespace = settings.PINECONE_NAMESPACE
        self._index = None
        self._available = False
        # A key pode vir do .env ou diretamente da variável de ambiente do OS
        import os
        api_key = settings.PINECONE_API_KEY or os.environ.get("PINECONE_API_KEY", "")
        if api_key:
            try:
                self.pc = Pinecone(api_key=api_key)
                self._available = True
                logger.info("[RAG] Pinecone conectado com sucesso")
            except Exception as e:
                logger.warning(f"[RAG] Pinecone não disponível: {e}")
                self.pc = None
        else:
            logger.warning("[RAG] PINECONE_API_KEY não configurada — RAG em modo mock")
            self.pc = None

    @property
    def index(self):
        if not self._index:
            self._index = self.pc.Index(self.index_name)
        return self._index

    def retrieve_by_text(
        self,
        query: str,
        tenant_id: Optional[str] = None,
        top_k: int = 5,
        category: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """
        Busca semântica por texto usando integrated inference do Pinecone.
        Filtra por tenant_id e opcionalmente por categoria clínica.
        """
        if not self._available or not self.pc:
            logger.warning("[RAG] Pinecone não disponível — retornando contexto vazio")
            return []
        filter_dict: Dict = {}

        # Multi-tenancy: documentos globais + específicos do tenant
        if tenant_id:
            filter_dict["tenant_id"] = {"$in": ["global", tenant_id]}
        else:
            filter_dict["tenant_id"] = {"$eq": "global"}

        # Filtro opcional de categoria
        if category:
            filter_dict["category"] = {"$eq": category}

        try:
            results = self.index.search(
                namespace=self.namespace,
                query={
                    "inputs": {"text": query},
                    "top_k": top_k,
                    "filter": filter_dict,
                },
                fields=["content", "source", "chapter", "category", "icd10"],
            )

            hits = results.get("result", {}).get("hits", [])
            return [
                {
                    "content": h.get("fields", {}).get("content", ""),
                    "source": h.get("fields", {}).get("source", ""),
                    "chapter": h.get("fields", {}).get("chapter", ""),
                    "category": h.get("fields", {}).get("category", ""),
                    "icd10": h.get("fields", {}).get("icd10", ""),
                    "score": h.get("_score", 0),
                }
                for h in hits
            ]
        except Exception as e:
            logger.error(f"Erro na busca Pinecone: {e}")
            return []

    def format_for_prompt(self, docs: List[Dict[str, Any]]) -> str:
        """Formata os documentos recuperados como contexto para o prompt do LLM."""
        if not docs:
            return "Nenhuma diretriz clínica específica recuperada."

        formatted = []
        for i, doc in enumerate(docs, 1):
            formatted.append(
                f"[DIRETRIZ {i}] {doc.get('source', 'Fonte desconhecida')} — {doc.get('chapter', '')}\n"
                f"CID-10: {doc.get('icd10', 'N/A')} | Categoria: {doc.get('category', 'N/A')}\n"
                f"{doc.get('content', '')}"
            )
        return "\n\n---\n\n".join(formatted)

    def upsert_tenant_protocol(
        self,
        protocol_id: str,
        title: str,
        content: str,
        tenant_id: str,
        category: str = "protocolo-local",
        icd10: str = "Z00",
    ) -> bool:
        """
        Permite que um hospital/tenant insira seus próprios protocolos na base.
        """
        if not self._available or not self.pc:
            logger.error("[RAG] Pinecone não disponível — impossível inserir protocolo")
            return False
        try:
            self.index.upsert_records(
                namespace=self.namespace,
                records=[
                    {
                        "_id": f"{tenant_id}-{protocol_id}",
                        "content": content,
                        "source": f"Protocolo Local — {title}",
                        "chapter": title,
                        "category": category,
                        "icd10": icd10,
                        "tenant_id": tenant_id,
                    }
                ],
            )
            return True
        except Exception as e:
            logger.error(f"Erro ao inserir protocolo do tenant {tenant_id}: {e}")
            return False
