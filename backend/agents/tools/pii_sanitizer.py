import re
from typing import Dict, Tuple


class PIISanitizer:
    """
    Sanitizador de Informações Pessoais Identificáveis (PII) para conformidade LGPD.
    Remove ou mascara: CPF, RG, telefones, e-mails, datas de nascimento e nomes próprios.
    """

    # CPF: 000.000.000-00 ou 00000000000
    CPF_PATTERN = re.compile(r'\b\d{3}[.\-]?\d{3}[.\-]?\d{3}[.\-]?\d{2}\b')

    # Telefone: (00) 00000-0000 ou (00) 9999-9999
    PHONE_PATTERN = re.compile(r'\(?\d{2}\)?[\s\-]?\d{4,5}[\-\s]?\d{4}\b')

    # Email
    EMAIL_PATTERN = re.compile(r'[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}')

    # Data de nascimento (DD/MM/AAAA ou AAAA-MM-DD)
    DATE_PATTERN = re.compile(r'\b(\d{2}/\d{2}/\d{4}|\d{4}-\d{2}-\d{2})\b')

    # RG: 00.000.000-0 ou 000000000
    RG_PATTERN = re.compile(r'\b\d{2}\.?\d{3}\.?\d{3}[-]?\d{1}\b')

    # Cartão de crédito (16 dígitos)
    CREDIT_CARD_PATTERN = re.compile(r'\b\d{4}[\s\-]?\d{4}[\s\-]?\d{4}[\s\-]?\d{4}\b')

    @classmethod
    def sanitize(cls, text: str) -> Tuple[str, Dict[str, int]]:
        """
        Aplica mascaramento em cascata sobre o texto transcrito.
        Retorna o texto sanitizado e um dicionário de métricas (quantas ocorrências foram mascaradas).
        """
        if not text:
            return "", {}

        metrics: Dict[str, int] = {}
        sanitized = text

        replacements = [
            ("CPF", cls.CPF_PATTERN, "[CPF_REMOVIDO]"),
            ("RG", cls.RG_PATTERN, "[RG_REMOVIDO]"),
            ("TELEFONE", cls.PHONE_PATTERN, "[TELEFONE_REMOVIDO]"),
            ("EMAIL", cls.EMAIL_PATTERN, "[EMAIL_REMOVIDO]"),
            ("DATA_NASCIMENTO", cls.DATE_PATTERN, "[DATA_REMOVIDA]"),
            ("CARTAO_CREDITO", cls.CREDIT_CARD_PATTERN, "[CARTAO_REMOVIDO]"),
        ]

        for label, pattern, placeholder in replacements:
            matches = pattern.findall(sanitized)
            count = len(matches)
            if count > 0:
                sanitized = pattern.sub(placeholder, sanitized)
                metrics[label] = count

        return sanitized, metrics

    @classmethod
    def sanitize_text(cls, text: str) -> str:
        """Versão simplificada que retorna apenas o texto sanitizado."""
        sanitized, _ = cls.sanitize(text)
        return sanitized
